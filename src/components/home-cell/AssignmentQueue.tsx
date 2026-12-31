"use client";
import { useCallback, useEffect, useState } from "react";
import { noticeText, waLink, type Notice } from "@/lib/home-cell/notice-message";

// v4.17 — official joinings waiting for the Home Cell Coordinator to choose a cell (migration 043).
type Cell = { id: string; name: string; area: string; address?: string | null; landmark?: string | null };
type Item = {
  id: string;
  member_id: string;
  name: string;
  address: string | null;
  phone: string | null;
  contact_paused: boolean;
  joined_on: string | null;
  source: "official_joining" | "staff_added";
  status: "awaiting" | "assigned" | "kept_existing" | "transfer_requested" | "closed";
  version: number;
  note: string | null;
  friend: string | null;
  assigned_cell: string | null;
  decided_at: string | null;
  current_cells: { id: string; name: string; area: string }[];
  transfer_pending: boolean;
};
const STATUS: Record<Item["status"], string> = {
  awaiting: "Awaiting Home Cell assignment",
  assigned: "Placed",
  kept_existing: "Kept in existing cell",
  transfer_requested: "Move sent for review",
  closed: "Closed",
};
function day(d: string | null) {
  if (!d) return "Not recorded";
  const [y, m, dd] = d.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

const ini = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join("") || "?";
/** Cells whose name, area or landmark appear in the address come first (a hint, never automatic). */
function matches(address: string | null, cells: Cell[]) {
  const a = (address || "").toLowerCase();
  const words = (c: Cell) => [c.name, c.area, c.landmark || ""].join(" ").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3);
  return cells
    .map((c) => ({ c, score: a ? words(c).filter((w) => a.includes(w)).length : 0 }))
    .sort((x, y) => y.score - x.score || x.c.name.localeCompare(y.c.name));
}

export function AssignmentQueue({ onChanged, phone = false }: { onChanged?: () => void; phone?: boolean }) {
  const [tab, setTab] = useState<"open" | "done" | "tell">("open");
  const [items, setItems] = useState<Item[] | null>(null);
  const [cells, setCells] = useState<Cell[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState("");
  // Typed values survive refreshes and tab changes.
  const [pick, setPick] = useState<Record<string, string>>({});
  const [text, setText] = useState<Record<string, string>>({});
  const [why, setWhy] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [toSend, setToSend] = useState<number | null>(null);
  useEffect(() => {
    if (!phone) return;
    fetch("/api/home-cell/assignment-notices?status=to_send", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => setToSend(Array.isArray(d.items) ? d.items.length : 0))
      .catch(() => setToSend(null));
  }, [phone, tab]);

  const load = useCallback(async (which: "open" | "done" | "tell") => {
    setError("");
    if (which === "tell") return;
    try {
      const r = await fetch("/api/home-cell/assignment-queue?status=" + which, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(d.message || "New-member list unavailable. Try again.");
      setItems(Array.isArray(d.items) ? d.items : []);
      setCells(Array.isArray(d.cells) ? d.cells : []);
    } catch (e) {
      setItems([]);
      setError(e instanceof Error ? e.message : "New-member list unavailable.");
    }
  }, []);
  useEffect(() => {
    void load(tab);
  }, [tab, load]);

  async function decide(item: Item, decision: "assign" | "keep" | "address") {
    setBusy(item.id);
    setError("");
    setStatus("");
    try {
      const r = await fetch("/api/home-cell/assignment-queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          decision,
          version: item.version,
          cellId: decision === "assign" ? pick[item.id] || null : null,
          text: (decision === "address" ? text[item.id] : why[item.id])?.trim() || null,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(d.message || "Could not save. Nothing was changed.");
      const cell = cells.find((c) => c.id === pick[item.id]);
      setStatus(
        decision === "address"
          ? `Address saved for ${item.name}. Now choose their Home Cell.`
          : d.item?.status === "transfer_requested"
            ? `Move for ${item.name} sent for review in Transfers. They stay in their current cell until it is decided.`
            : d.item?.status === "kept_existing"
              ? `${item.name} stays in their current Home Cell.`
              : `${item.name} placed in ${cell?.name || "the chosen"} Home Cell. Call or WhatsApp the leaders below.`,
      );
      if (decision === "address") setText((t) => ({ ...t, [item.id]: "" }));
      else setWhy((t) => ({ ...t, [item.id]: "" }));
      await load(tab);
      if (decision === "assign" && d.item?.status === "assigned") setTab("tell");
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy("");
    }
  }

  const awaiting = items?.length ?? 0;
  if (phone) return (
    <div className="hs">
      <div className="hs-chips" role="tablist" aria-label="New members">
        <button role="tab" aria-selected={tab === "open"} onClick={() => setTab("open")}>To place{tab === "open" && items ? ` · ${awaiting}` : ""}</button>
        <button role="tab" aria-selected={tab === "tell"} onClick={() => setTab("tell")}>Tell the leaders{toSend ? ` · ${toSend}` : ""}</button>
        <button role="tab" aria-selected={tab === "done"} onClick={() => setTab("done")}>Done</button>
      </div>
      <p className="hs-hint"><Info />People who officially joined. Nobody is placed automatically.</p>
      <div aria-live="polite" className="aq-live">{status && <p className="hs-ok">{status}</p>}</div>
      {error && <p className="hs-alert" role="alert">{error}</p>}
      {tab === "tell" && <TellLeaders />}
      {tab !== "tell" && items === null && <p className="hs-muted">Loading…</p>}
      {tab !== "tell" && items && !items.length && !error && (
        <p className="hs-muted">{tab === "open" ? "Nobody is waiting for a Home Cell right now." : "No decisions yet."}</p>
      )}
      {tab !== "tell" && items?.map((it, i) => {
        const sub = `Joined ${day(it.joined_on).replace(/ \d{4}$/, "")} · ${it.source === "official_joining" ? "from Follow Through" : "added by staff"}`;
        const head = (tag: React.ReactNode) => (
          <div className="hs-who"><span className={"hs-av t" + (i % 5)}>{ini(it.name)}</span><span className="hs-tt"><b>{it.name}</b><small>{sub}</small></span>{tag}</div>
        );
        if (it.status !== "awaiting")
          return (
            <section key={it.id} className="hs-card">
              {head(<span className={"hs-tag " + (it.status === "assigned" ? "green" : "grey")}>{STATUS[it.status].toUpperCase()}</span>)}
              <p className="hs-small">{it.assigned_cell || "—"} · {day(it.decided_at)}{it.note ? " · " + it.note : ""}</p>
            </section>
          );
        if (!it.address)
          return (
            <section key={it.id} className="hs-card">
              <button type="button" className="hs-whobtn" aria-expanded={!!open[it.id]} onClick={() => setOpen((o) => ({ ...o, [it.id]: !o[it.id] }))}>
                {head(<span className="hs-tag red">ADDRESS NEEDED</span>)}
              </button>
              {open[it.id] && (
                <div className="hs-form">
                  <label className="hs-label" htmlFor={"aq-addr-" + it.id}>Where do they live?<small>Street, area and a landmark people know.</small></label>
                  <input id={"aq-addr-" + it.id} className="hs-input" value={text[it.id] || ""} maxLength={500} onChange={(e) => setText((t) => ({ ...t, [it.id]: e.target.value }))} />
                  <div className="hs-two">
                    {it.phone && <a className="hs-btn ghost" href={"tel:" + it.phone}>Call {it.name.split(" ")[0]}</a>}
                    <button className="hs-btn primary" disabled={busy === it.id || (text[it.id] || "").trim().length < 5} onClick={() => decide(it, "address")}>Save address</button>
                  </div>
                </div>
              )}
            </section>
          );
        const has = it.current_cells.length > 0;
        const ranked = matches(it.address, cells);
        const shown = ranked.slice(0, 2);
        const chosen = pick[it.id] ? cells.find((c) => c.id === pick[it.id]) : null;
        const other = chosen && !shown.some((x) => x.c.id === chosen.id);
        return (
          <section key={it.id} className="hs-card">
            {head(<span className="hs-tag amber">TO PLACE</span>)}
            <div className="hs-facts">
              <span><small>Lives at</small><b>{it.address}</b></span>
              <span><small>Phone</small><b>{it.phone ? <a href={"tel:" + it.phone}>{it.phone}</a> : it.contact_paused ? "Contact paused" : "Not recorded"}</b></span>
            </div>
            {has && <p className="hs-small">Already in {it.current_cells[0].name}. That cell is kept unless you send a move for review.</p>}
            <div className="hs-label">{has ? "Move to another Home Cell (optional)" : "Choose their Home Cell"}</div>
            <div className="hs-opts" role="radiogroup" aria-label={"Home Cell for " + it.name}>
              {shown.map(({ c, score }) => (
                <button key={c.id} type="button" role="radio" aria-checked={pick[it.id] === c.id} className="hs-opt" onClick={() => setPick((p) => ({ ...p, [it.id]: c.id }))}>
                  <span><b>{c.name}</b><small>{score ? "Matches the address · " : ""}{c.area}{c.landmark ? " · near " + c.landmark : ""}</small></span>
                </button>
              ))}
              <label className="hs-opt hs-optsel" data-on={other ? "1" : undefined}>
                <span><b>{other ? chosen!.name : "Another Home Cell"}</b><small>{other ? chosen!.area : "Choose from every cell"}</small></span>
                <select aria-label="Another Home Cell" value={other ? chosen!.id : ""} onChange={(e) => setPick((p) => ({ ...p, [it.id]: e.target.value }))}>
                  <option value="">Choose a Home Cell</option>
                  {cells.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.area}{c.landmark ? " · near " + c.landmark : ""}</option>)}
                </select>
              </label>
            </div>
            {has ? (
              <>
                <label className="hs-label" htmlFor={"aq-why-" + it.id}>Why move them?</label>
                <input id={"aq-why-" + it.id} className="hs-input" value={why[it.id] || ""} maxLength={2000} onChange={(e) => setWhy((t) => ({ ...t, [it.id]: e.target.value }))} />
                <div className="hs-two">
                  <button className="hs-btn ghost" disabled={busy === it.id} onClick={() => decide(it, "keep")}>Keep {it.current_cells[0].name}</button>
                  <button className="hs-btn primary" disabled={busy === it.id || !pick[it.id] || it.transfer_pending || (why[it.id] || "").trim().length < 5} onClick={() => decide(it, "assign")}>Send move for review</button>
                </div>
                {it.transfer_pending && <p className="hs-small">A move is already waiting for review in Transfers.</p>}
              </>
            ) : (
              <button className="hs-btn primary block" disabled={busy === it.id || !pick[it.id]} onClick={() => decide(it, "assign")}>
                {busy === it.id ? "Saving…" : chosen ? "Place in " + chosen.name : "Choose a Home Cell"}
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
  return (
    <div className="aq">
      <div className="cx-tabs" role="tablist" aria-label="New members">
        <button role="tab" aria-selected={tab === "open"} className={tab === "open" ? "on" : ""} onClick={() => setTab("open")}>
          To place{tab === "open" && items ? ` (${awaiting})` : ""}
        </button>
        <button role="tab" aria-selected={tab === "tell"} className={tab === "tell" ? "on" : ""} onClick={() => setTab("tell")}>
          Tell the leaders
        </button>
        <button role="tab" aria-selected={tab === "done"} className={tab === "done" ? "on" : ""} onClick={() => setTab("done")}>
          Already decided
        </button>
      </div>

      <p className="cx-note">
        People appear here when Follow Through confirms they have officially joined. Read where they live,
        then choose their Home Cell. Nobody is placed automatically.
      </p>
      <div aria-live="polite" className="aq-live">
        {status && <p className="cx-note aq-ok">{status}</p>}
      </div>
      {error && (
        <p className="cx-alert" role="alert">
          {error}
        </p>
      )}
      {tab === "tell" && <TellLeaders />}
      {tab !== "tell" && items === null && <p className="cx-empty">Loading…</p>}
      {tab !== "tell" && items && !items.length && !error && (
        <p className="cx-empty">
          {tab === "open" ? "Nobody is waiting for a Home Cell right now." : "No decisions yet."}
        </p>
      )}
      <ul className="aq-list" hidden={tab === "tell"}>
        {items?.map((it) => {
          const has = it.current_cells.length > 0;
          const fieldId = "aq-cell-" + it.id;
          return (
            <li key={it.id} className="cx-card cx-pad aq-item">
              <div className="aq-top">
                <strong className="aq-name">{it.name}</strong>
                <span className={"aq-chip " + it.status}>{STATUS[it.status]}</span>
              </div>
              <dl className="aq-facts">
                <div>
                  <dt>Lives at</dt>
                  <dd>{it.address || <span className="aq-warn">Address needed</span>}</dd>
                </div>
                <div>
                  <dt>Joined</dt>
                  <dd>
                    {day(it.joined_on)}
                    {it.source === "official_joining" ? " · from Follow Through" : " · added by staff"}
                  </dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{it.phone ? <a href={"tel:" + it.phone}>{it.phone}</a> : it.contact_paused ? "Contact paused" : "Not recorded"}</dd>
                </div>
                <div>
                  <dt>Follow Through Friend</dt>
                  <dd>{it.friend || "Not assigned yet"}</dd>
                </div>
                <div>
                  <dt>Home Cell now</dt>
                  <dd>{has ? it.current_cells.map((c) => `${c.name} (${c.area})`).join(", ") : "None"}</dd>
                </div>
                {it.status !== "awaiting" && (
                  <div>
                    <dt>Decision</dt>
                    <dd>
                      {it.assigned_cell || "—"} · {day(it.decided_at)}
                      {it.note ? " · " + it.note : ""}
                    </dd>
                  </div>
                )}
              </dl>
              {it.status === "awaiting" && !it.address && (
                <div className="aq-form">
                  <label className="cx-field" htmlFor={"aq-addr-" + it.id}>
                    Where do they live?
                    <i>Street, area and a landmark people know. Ask them or their Friend if unsure.</i>
                  </label>
                  <input
                    id={"aq-addr-" + it.id}
                    className="cx-input"
                    value={text[it.id] || ""}
                    maxLength={500}
                    onChange={(e) => setText((t) => ({ ...t, [it.id]: e.target.value }))}
                  />
                  <button className="cx-btn" disabled={busy === it.id || (text[it.id] || "").trim().length < 5} onClick={() => decide(it, "address")}>
                    Save address
                  </button>
                </div>
              )}
              {it.status === "awaiting" && (
                <div className="aq-form">
                  {has && (
                    <p className="cx-note">
                      Already in {it.current_cells[0].name}. That cell is kept unless you send a move for review.
                    </p>
                  )}
                  <label className="cx-field" htmlFor={fieldId}>
                    {has ? "Move to another Home Cell (optional)" : "Choose their Home Cell"}
                  </label>
                  <select
                    id={fieldId}
                    className="cx-input"
                    value={pick[it.id] || ""}
                    onChange={(e) => setPick((p) => ({ ...p, [it.id]: e.target.value }))}
                  >
                    <option value="">Choose a Home Cell</option>
                    {cells.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {c.area}
                        {c.landmark ? " · near " + c.landmark : ""}
                      </option>
                    ))}
                  </select>
                  {has && (
                    <>
                      <label className="cx-field" htmlFor={"aq-why-" + it.id}>
                        Why move them?
                      </label>
                      <input
                        id={"aq-why-" + it.id}
                        className="cx-input"
                        value={why[it.id] || ""}
                        maxLength={2000}
                        onChange={(e) => setWhy((t) => ({ ...t, [it.id]: e.target.value }))}
                      />
                    </>
                  )}
                  <div className="aq-actions">
                    {has ? (
                      <>
                        <button className="cx-btn navy" disabled={busy === it.id} onClick={() => decide(it, "keep")}>
                          Keep {it.current_cells[0].name}
                        </button>
                        <button
                          className="cx-btn"
                          disabled={busy === it.id || !pick[it.id] || it.transfer_pending || (why[it.id] || "").trim().length < 5}
                          onClick={() => decide(it, "assign")}
                        >
                          Send move for review
                        </button>
                      </>
                    ) : (
                      <button className="cx-btn navy" disabled={busy === it.id || !pick[it.id]} onClick={() => decide(it, "assign")}>
                        {busy === it.id ? "Saving…" : "Place in this Home Cell"}
                      </button>
                    )}
                  </div>
                  {it.transfer_pending && <p className="cx-note">A move is already waiting for review in Transfers.</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const Info = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.5" /></svg>
);
type NoticeRow = Notice & { id: string; status: string; still_leader: boolean; created_at: string; decided_at: string | null; skip_reason: string | null };
/** Manual WhatsApp: opens WhatsApp with the message ready; the Coordinator sends it and then marks it sent. */
export function TellLeaders() {
  const [which, setWhich] = useState<"to_send" | "done">("to_send");
  const [rows, setRows] = useState<NoticeRow[] | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [why, setWhy] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    const r = await fetch("/api/home-cell/assignment-notices?status=" + which, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setErr(d.message || "Messages unavailable.");
    setErr("");
    setRows(d.items || []);
  }, [which]);
  useEffect(() => { void load(); }, [load]);
  async function mark(n: NoticeRow, status: "sent_manually" | "skipped") {
    setBusy(n.id);
    setErr("");
    try {
      const r = await fetch("/api/home-cell/assignment-notices", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: n.id, status, reason: why[n.id] || "" }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(d.message || "Not saved.");
      await load();
      setMsg(status === "sent_manually" ? `Marked as sent to ${n.recipient}.` : "Marked as not sent.");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Not saved.");
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="aq">
      <p className="cx-note">
        WhatsApp opens on this phone with the message ready. You press send in WhatsApp, then come back and tap
        “I sent it”. The app does not send anything by itself.
      </p>
      <div className="aq-actions" role="group" aria-label="Which messages">
        <button className={"cx-btn sm" + (which === "to_send" ? " navy" : "")} aria-pressed={which === "to_send"} onClick={() => setWhich("to_send")}>To send</button>
        <button className={"cx-btn sm" + (which === "done" ? " navy" : "")} aria-pressed={which === "done"} onClick={() => setWhich("done")}>Sent or skipped</button>
      </div>
      <div aria-live="polite">{msg && <p className="cx-note aq-ok">{msg}</p>}</div>
      {err && <p className="cx-alert" role="alert">{err}</p>}
      {rows === null && <p className="cx-empty">Loading…</p>}
      {rows && !rows.length && <p className="cx-empty">{which === "to_send" ? "No messages waiting." : "Nothing yet."}</p>}
      <ul className="aq-list">
        {rows?.map((n) => {
          const text = noticeText(n);
          const link = n.still_leader ? waLink(n.recipient_phone, text) : null;
          return (
            <li key={n.id} className="cx-card cx-pad aq-item">
              <div className="aq-top">
                <strong className="aq-name">{n.recipient} · {n.role === "cell_leader" ? "Cell Leader" : "Area Leader"}</strong>
                <span className={"aq-chip " + (n.status === "sent_manually" ? "assigned" : n.status === "skipped" ? "" : "awaiting")}>
                  {n.status === "sent_manually" ? "Sent by hand" : n.status === "skipped" ? "Not sent" : n.still_leader ? "To send" : "No longer a leader"}
                </span>
              </div>
              <p className="cx-muted" style={{ margin: 0 }}>About {n.member} · {n.cell}</p>
              <pre className="aq-msg">{text}</pre>
              {n.status === "to_send" && (
                <div className="aq-form">
                  <div className="aq-actions">
                    {n.still_leader && n.recipient_phone && <a className="cx-btn" href={"tel:"+n.recipient_phone}>Call leader</a>}
                    {link ? (
                      <a className="cx-btn wa" href={link} target="_blank" rel="noopener noreferrer">Open WhatsApp (you send it)</a>
                    ) : (
                      <span className="cx-note">{n.still_leader ? "No WhatsApp number saved for this leader." : "They no longer lead this cell or area, so this can’t be sent from here."}</span>
                    )}
                    <button className="cx-btn navy" disabled={busy === n.id || !link} onClick={() => mark(n, "sent_manually")}>I sent it</button>
                  </div>
                  <label className="cx-field" htmlFor={"why-" + n.id}>Not sending it? Say why</label>
                  <input id={"why-" + n.id} className="cx-input" maxLength={300} value={why[n.id] || ""} onChange={(e) => setWhy({ ...why, [n.id]: e.target.value })} />
                  <div className="aq-actions">
                    <button className="cx-btn" disabled={busy === n.id || (why[n.id] || "").trim().length < 3} onClick={() => mark(n, "skipped")}>Don’t send</button>
                  </div>
                </div>
              )}
              {n.skip_reason && <p className="cx-muted" style={{ margin: 0 }}>Reason: {n.skip_reason}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* v4.18: the first two people waiting, for the Coordinator's phone overview (approved design). */
export function PlacingPreview({ onOpen }: { onOpen: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/home-cell/assignment-queue?status=open", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => {
        if (live) setItems(Array.isArray(d.items) ? d.items.filter((x: Item) => x.status === "awaiting") : []);
      })
      .catch(() => live && setItems([]));
    return () => {
      live = false;
    };
  }, []);
  if (!items || !items.length) return null;
  const tints = ["t1", "t2", "t3", "t4"];
  return (
    <>
      <div className="cx-msec">
        <h2>New members to place</h2>
        <button className="cx-mlink" onClick={onOpen}>
          See all ({items.length})
        </button>
      </div>
      <div className="cx-mlist">
        {items.slice(0, 2).map((it, i) => (
          <div className="cx-mrow" key={it.id}>
            <span className={"cx-mav " + tints[i % 4]} aria-hidden="true">
              {it.name
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((x) => x[0]!.toUpperCase())
                .join("")}
            </span>
            <span className="cx-mtext">
              <b>{it.name}</b>
              {it.address ? <small>{it.address}</small> : <em>Address needed</em>}
            </span>
            <button className={"cx-mbtn" + (it.address ? "" : " soft")} onClick={onOpen}>
              {it.address ? "Place" : "Add address"}
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
