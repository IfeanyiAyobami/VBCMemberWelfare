"use client";
/*
 * v4.25 — Area Leader monthly report (board "Area Leader monthly report · phone"):
 * at least 2 cell visits a month (cell, date, remarks) and a report on every new member the
 * Coordinator placed in the area: joined a Home Cell, or not yet with the reason and what is being done.
 * Used by the Area Leader app (record) and the Home Cell Coordinator (read).
 */
import { useCallback, useEffect, useState } from "react";
import {
  AreaMember, AreaReport, AreaReportData, REASONS, countedVisits, isMonth, daysLeft, inCell, lastMonths, monthName, reasonLabel, toReport,
} from "@/lib/home-cell/area-report";
import "./area-month.css";

export function useAreaReport(month: string | null, areaId: string | null, revision = 0) {
  const [state, setState] = useState<{ key: string; value: AreaReportData | null; error: string }>({ key: "", value: null, error: "" });
  const [retry, setRetry] = useState(0);
  const key = month !== null ? `${month || "now"}:${areaId || ""}:${revision}:${retry}` : "";
  useEffect(() => {
    if (month === null) return;
    const ac = new AbortController();
    fetch(`/api/home-cell/area-report?${month ? "month=" + month : ""}${areaId ? "&area=" + areaId : ""}`, { cache: "no-store", signal: ac.signal })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw Error(String(d.message || "Area report unavailable. Try again."));
        if (!Array.isArray(d.areas) || !isMonth(d.month) || typeof d.today !== "string") throw Error("Area report unavailable. Try again.");
        const value: AreaReportData = {
          ...d,
          canEdit: Array.isArray(d.canEdit) ? d.canEdit : [],
          needed: Number(d.needed) || 2,
          areas: d.areas.map((a: AreaReport) => ({ ...a, cells: a.cells || [], visits: a.visits || [], members: a.members || [] })),
        };
        setState({ key, value, error: "" });
      })
      .catch((e) => {
        if (!ac.signal.aborted) setState({ key, value: null, error: e instanceof Error ? e.message : "Area report unavailable." });
      });
    return () => ac.abort();
  }, [key, month, areaId]);
  return { value: state.key === key ? state.value : null, error: state.key === key ? state.error : "", loading: !!key && state.key !== key, retry: () => setRetry((n) => n + 1) };
}

const fmt = (d: string, long = false) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: long ? "short" : undefined, day: "numeric", month: "short", timeZone: "UTC" });
const ini = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join("") || "?";
const tint = (i: number) => "t" + (i % 5);

function Ring({ done, of, label }: { done: number; of: number; label: string }) {
  const C = 2 * Math.PI * 30;
  const pct = of ? Math.min(1, done / of) : 0;
  return (
    <span className="am-ring" role="img" aria-label={label}>
      <svg width="64" height="64" viewBox="0 0 76 76" aria-hidden="true">
        <circle cx="38" cy="38" r="30" fill="none" stroke="rgba(255,255,255,.16)" strokeWidth="9" />
        {pct > 0 && <circle cx="38" cy="38" r="30" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(C * pct).toFixed(1)} ${C.toFixed(1)}`} transform="rotate(-90 38 38)" />}
      </svg>
      <b>{done}/{of}</b>
    </span>
  );
}

/** The navy "December report" card on the Area Leader's This week. */
export function AreaMonthCard({ area, data, userId, onOpen, onVisit }: { area: AreaReport; data: AreaReportData; userId: string; onOpen: () => void; onVisit: () => void }) {
  const v = countedVisits(area.visits);
  const n = area.members.length;
  const done = area.members.filter((m) => !!m.report).length;
  const left = Math.max(0, data.needed - v);
  return (
    <section className="am-card" aria-label={`${monthName(data.month, false)} report`}>
      <div className="am-card-top">
        <span>{monthName(data.month, false).toUpperCase()} REPORT · {area.name.toUpperCase()}</span>
        <em>Due {fmt(data.month + "-" + String(new Date(Date.UTC(+data.month.slice(0, 4), +data.month.slice(5, 7), 0)).getUTCDate()).padStart(2, "0"))}</em>
      </div>
      <div className="am-card-two">
        <button type="button" onClick={onOpen}>
          <Ring done={v} of={data.needed} label={`${v} of ${data.needed} cell visits`} />
          <b>Cell visits</b>
          <small className={left ? "warn" : ""}>{left ? `${left} more needed` : "Done for this month"}</small>
        </button>
        <button type="button" onClick={onOpen}>
          <Ring done={done} of={Math.max(n, 1)} label={`${done} of ${n} new members reported`} />
          <b>New members</b>
          <small>{n ? (n - done ? `${n - done} of ${n} still to report` : "All reported") : "None sent this month"}</small>
        </button>
      </div>
      <button type="button" className="am-card-go" onClick={onVisit}>
        <span aria-hidden="true">＋</span> Record a cell visit
      </button>
    </section>
  );
}

function VisitCard({ v, cellName }: { v: AreaReport["visits"][number]; cellName: string }) {
  return (
    <article className="am-item">
      <div className="am-row">
        <span className="am-av t1">{ini(cellName)}</span>
        <span className="am-tt"><b>{cellName}</b><small>{fmt(v.visited_on, true)}{v.own ? " · your own cell, doesn’t count" : ""}</small></span>
        <span className={"am-tag " + (v.own ? "grey" : "green")}>{v.own ? "OWN CELL" : "VISITED"}</span>
      </div>
      <p className="am-remark">{v.remarks}</p>
    </article>
  );
}

function MemberCard({ m, cellName, canEdit, onJoined, onNotYet, busy }: { m: AreaMember; cellName: string; canEdit: boolean; onJoined?: () => void; onNotYet?: () => void; busy?: boolean }) {
  const r = m.report;
  return (
    <article className="am-item">
      <div className="am-row">
        <span className="am-av t0">{ini(m.name)}</span>
        <span className="am-tt">
          <b>{m.name}</b>
          <small>{m.joined_on ? `Joined the church ${fmt(m.joined_on)}` : `Placed ${fmt(m.placed_on)}`}{m.carried ? " · from an earlier month" : ""}</small>
        </span>
        <span className={"am-tag " + (r?.status === "joined" ? "green" : r ? "amber" : "red")}>{r?.status === "joined" ? "IN A CELL" : r ? "NOT YET" : "TO REPORT"}</span>
      </div>
      {r?.status === "joined" ? (
        <p className="am-box ok"><b>Joined {cellName}</b> · came {m.came} time{m.came === 1 ? "" : "s"}</p>
      ) : r ? (
        <p className="am-box warn">
          <b>Not yet · {reasonLabel(r.reason)}</b>
          <br />
          Doing: {r.action}
          {r.check_on ? <><br />Check again {fmt(r.check_on, true)}</> : null}
        </p>
      ) : (
        <p className="am-muted">Sent to {cellName} on {fmt(m.placed_on)} · {m.came ? `came ${m.came} time${m.came === 1 ? "" : "s"}` : "hasn’t come to a meeting yet"}</p>
      )}
      {canEdit && (
        <div className="am-two">
          <button type="button" className="am-btn ok" disabled={busy || r?.status === "joined"} onClick={onJoined}>✓ Joined a cell</button>
          <button type="button" className="am-btn" disabled={busy} onClick={onNotYet}>{r?.status === "not_yet" ? "Update" : "Not yet"}</button>
        </div>
      )}
    </article>
  );
}

async function send(body: Record<string, unknown>) {
  const r = await fetch("/api/home-cell/area-report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(String(d.message || "Not saved. Try again."));
  return d;
}

type Mode = { kind: "month" } | { kind: "visit" } | { kind: "notyet"; queueId: string };
/** The Area Leader's "This month": visits, new members, and the two forms. */
export function AreaMonthScreen({
  areaId, userId, initialMonth, startWith, header, onDone,
}: {
  areaId: string;
  userId: string;
  initialMonth: string;
  startWith?: "visit";
  header: (title: string, back: string, onBack: () => void) => React.ReactNode;
  onDone: () => void;
}) {
  const [month, setMonth] = useState(initialMonth);
  const [rev, setRev] = useState(0);
  const [mode, setMode] = useState<Mode>(startWith === "visit" ? { kind: "visit" } : { kind: "month" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const rep = useAreaReport(month, areaId, rev);
  const area = rep.value?.areas[0];
  const canEdit = !!rep.value?.canEdit.includes(areaId);
  const cellName = useCallback((id: string) => area?.cells.find((c) => c.id === id)?.name || "Home Cell", [area]);
  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    setErr("");
    try {
      await fn();
      setNote(ok);
      setRev((n) => n + 1);
      setMode({ kind: "month" });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Not saved. Try again.");
    } finally {
      setBusy(false);
    }
  };
  if (!rep.value || !area)
    return (
      <>
        {header("This month", "This week", onDone)}
        {rep.error ? (
          <>
            <p className="am-alert" role="alert">{rep.error}</p>
            <button type="button" className="am-btn" onClick={rep.retry}>Try again</button>
          </>
        ) : rep.value && !area ? (
          <p className="am-muted">No area to report on.</p>
        ) : (
          <p className="am-muted" role="status">Loading your area report…</p>
        )}
      </>
    );
  const today = rep.value.today;
  if (mode.kind === "visit") return <VisitForm area={area} today={today} userId={userId} busy={busy} err={err} header={header} onBack={() => setMode({ kind: "month" })}
    onSave={(b) => run(async () => { await send({ action: "visit_add", ...b }); }, "Visit saved.")} />;
  if (mode.kind === "notyet") {
    const m = area.members.find((x) => x.queue_id === mode.queueId);
    if (m) return <NotYetForm m={m} cellName={cellName(m.cell_id)} today={today} busy={busy} err={err} header={header} onBack={() => setMode({ kind: "month" })}
      onSave={(b) => run(async () => { await send({ action: "member_report", queue_id: m.queue_id, status: "not_yet", ...b }); }, "Update saved. The Coordinator can see it.")} />;
  }
  const v = countedVisits(area.visits);
  const needed = rep.value.needed;
  const current = month === today.slice(0, 7);
  const left = daysLeft(today);
  return (
    <>
      {header("This month", "This week", onDone)}
      <div className="am-chips" role="group" aria-label="Choose a month">
        {lastMonths(today).map((x) => (
          <button key={x} type="button" aria-pressed={x === month} onClick={() => setMonth(x)}>{monthName(x, false)}</button>
        ))}
      </div>
      {note && <p className="am-ok" role="status">{note}</p>}
      {err && <p className="am-alert" role="alert">{err}</p>}
      <section className="am-sum">
        <div className="am-row">
          <span className="am-tt"><b className="big">{area.name} · {monthName(month)}</b><small>{current ? `Goes to the Coordinator at the end of the month · ${left} day${left === 1 ? "" : "s"} left` : "Earlier month"}</small></span>
          {(() => {
            const todo = Math.max(0, needed - v) + area.members.filter(toReport).length;
            return <span className={"am-tag " + (todo ? "amber" : "green")}>{todo ? `${todo} TO DO` : "DONE"}</span>;
          })()}
        </div>
        <div className="am-figs">
          <div><small>Cell visits</small><b>{v} <i>of {needed}</i></b></div>
          <div><small>New members</small><b>{area.members.length} <i>· {area.members.filter(inCell).length} in a cell</i></b></div>
        </div>
      </section>
      <div className="am-sec">
        <h2>Cell visits · {v} of {needed}</h2>
        {canEdit && current && <button type="button" className="am-pill" onClick={() => setMode({ kind: "visit" })}>Add visit</button>}
      </div>
      {area.visits.map((x) => <VisitCard key={x.id} v={x} cellName={cellName(x.cell_id)} />)}
      {canEdit && current && v < needed && (
        <button type="button" className="am-dashed" onClick={() => setMode({ kind: "visit" })}>
          ＋ Record your {v === 0 ? "first" : v === 1 ? "2nd" : "next"} visit
        </button>
      )}
      {!area.visits.length && !(canEdit && current) && <p className="am-muted">No visits recorded.</p>}
      <div className="am-sec"><h2>New members sent to your area · {area.members.length}</h2></div>
      <p className="am-hint">Everyone who joined the church and was placed in a cell in {area.name}. Say whether they&rsquo;ve joined their Home Cell.</p>
      {area.members.map((m) => (
        <MemberCard key={m.queue_id} m={m} cellName={cellName(m.cell_id)} canEdit={canEdit} busy={busy}
          onJoined={() => run(async () => { await send({ action: "member_report", queue_id: m.queue_id, status: "joined" }); }, `${m.name} is in a cell.`)}
          onNotYet={() => setMode({ kind: "notyet", queueId: m.queue_id })} />
      ))}
      {!area.members.length && <p className="am-muted am-box">No new members were placed in your area this month.</p>}
    </>
  );
}

function VisitForm({ area, today, userId, busy, err, header, onBack, onSave }: {
  area: AreaReport; today: string; userId: string; busy: boolean; err: string;
  header: (t: string, b: string, f: () => void) => React.ReactNode; onBack: () => void;
  onSave: (b: { cell_id: string; visited_on: string; remarks: string; request_id: string }) => void;
}) {
  const visited = new Set(area.visits.map((v) => v.cell_id));
  const cells = [...area.cells].sort((a, b) => Number(visited.has(a.id)) - Number(visited.has(b.id)) || a.name.localeCompare(b.name));
  const [cell, setCell] = useState(cells.find((c) => !visited.has(c.id))?.id || "");
  const yesterday = new Date(Date.parse(today + "T12:00:00Z") - 864e5).toISOString().slice(0, 10);
  const [dateMode, setDateMode] = useState<"today" | "yesterday" | "other">("today");
  const [other, setOther] = useState(today);
  const [remarks, setRemarks] = useState("");
  const [rid] = useState(() => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : ""));
  const date = dateMode === "today" ? today : dateMode === "yesterday" ? yesterday : other;
  const earliest = new Date(Date.parse(today + "T12:00:00Z") - 62 * 864e5).toISOString().slice(0, 10);
  const ok = !!cell && remarks.trim().length >= 3 && date <= today && date >= earliest;
  return (
    <>
      {header("Cell visit", "This month", onBack)}
      {err && <p className="am-alert" role="alert">{err}</p>}
      <fieldset className="am-fs">
        <legend>Which cell did you visit?</legend>
        {cells.map((c) => (
          <button key={c.id} type="button" className="am-opt" aria-pressed={cell === c.id} onClick={() => setCell(c.id)}>
            <span><b>{c.name}</b><small>{visited.has(c.id) ? "Visited this month" : "Not visited this month"}</small></span>
            {cell === c.id && <i aria-hidden="true">✓</i>}
          </button>
        ))}
      </fieldset>
      <fieldset className="am-fs">
        <legend>Date of the visit</legend>
        <div className="am-three">
          {([["today", "Today"], ["yesterday", "Yesterday"], ["other", "Other date"]] as const).map(([k, l]) => (
            <button key={k} type="button" className="am-opt sm" aria-pressed={dateMode === k} onClick={() => setDateMode(k)}>{l}</button>
          ))}
        </div>
        {dateMode === "other" && (
          <label className="am-field">
            Visit date
            <input type="date" value={other} min={earliest} max={today} onChange={(e) => setOther(e.target.value)} />
          </label>
        )}
      </fieldset>
      <label className="am-field">
        Remarks
        <small>How the meeting went, how many came, anything the Coordinator should know</small>
        <textarea rows={5} maxLength={2000} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      </label>
      <button type="button" className="am-primary" disabled={busy || !ok} onClick={() => onSave({ cell_id: cell, visited_on: date, remarks: remarks.trim(), request_id: rid })}>
        {busy ? "Saving…" : "Save visit"}
      </button>
      {!ok && <p className="am-hint">{!cell ? "Choose the cell." : remarks.trim().length < 3 ? "Write a few words about the visit." : "Choose a date in the last two months."}</p>}
      <p className="am-hint">You need at least 2 different cells each month. Visits to your own cell don&rsquo;t count.</p>
    </>
  );
}

function NotYetForm({ m, cellName, today, busy, err, header, onBack, onSave }: {
  m: AreaMember; cellName: string; today: string; busy: boolean; err: string;
  header: (t: string, b: string, f: () => void) => React.ReactNode; onBack: () => void;
  onSave: (b: { reason: string; action_text: string; check_on: string | null }) => void;
}) {
  const [reason, setReason] = useState(m.report?.reason || "");
  const [action, setAction] = useState(m.report?.action || "");
  const add = (d: number) => new Date(Date.parse(today + "T12:00:00Z") + d * 864e5).toISOString().slice(0, 10);
  const [when, setWhen] = useState<"1w" | "2w" | "pick">("1w");
  const [pick, setPick] = useState(add(7));
  const checkOn = when === "1w" ? add(7) : when === "2w" ? add(14) : pick;
  const ok = !!reason && action.trim().length >= 3;
  return (
    <>
      {header("Not in a cell yet", "This month", onBack)}
      {err && <p className="am-alert" role="alert">{err}</p>}
      <section className="am-item">
        <div className="am-row">
          <span className="am-av t0">{ini(m.name)}</span>
          <span className="am-tt"><b>{m.name}</b><small>Sent to {cellName}{m.phone ? " · " + m.phone : ""}</small></span>
          {m.phone && <a className="am-round" href={"tel:" + m.phone} aria-label={"Call " + m.name}>☎</a>}
        </div>
      </section>
      <fieldset className="am-fs">
        <legend>Why not yet?</legend>
        <div className="am-grid">
          {REASONS.map(([k, l]) => (
            <button key={k} type="button" className="am-opt sm" aria-pressed={reason === k} onClick={() => setReason(k)}>{l}</button>
          ))}
        </div>
      </fieldset>
      <label className="am-field">
        What are you doing about it?
        <textarea rows={3} maxLength={1000} value={action} onChange={(e) => setAction(e.target.value)} placeholder="For example: the Cell Leader will visit on Saturday" />
      </label>
      <fieldset className="am-fs">
        <legend>Check again on</legend>
        <div className="am-three">
          {([["1w", "Next week"], ["2w", "In 2 weeks"], ["pick", "Pick a date"]] as const).map(([k, l]) => (
            <button key={k} type="button" className="am-opt sm" aria-pressed={when === k} onClick={() => setWhen(k)}>{l}</button>
          ))}
        </div>
        {when === "pick" && (
          <label className="am-field">
            Date
            <input type="date" value={pick} min={add(1)} onChange={(e) => setPick(e.target.value)} />
          </label>
        )}
      </fieldset>
      <button type="button" className="am-primary" disabled={busy || !ok} onClick={() => onSave({ reason, action_text: action.trim(), check_on: checkOn })}>
        {busy ? "Saving…" : "Save update"}
      </button>
      <p className="am-hint">The Coordinator sees the reason and what you are doing.</p>
    </>
  );
}

/** Coordinator: every Area Leader's month at a glance, then one area in full. */
export function AreaReportsView({ leaderName, header }: { leaderName: (areaId: string) => { name: string; userId: string; phone: string } | null; header?: React.ReactNode }) {
  const [month, setMonth] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const rep = useAreaReport(month, null);
  const today = rep.value?.today || "";
  if (!rep.value) return <>{header}{rep.error ? <p className="am-alert" role="alert">{rep.error}</p> : <p className="am-muted" role="status">Loading area reports…</p>}</>;
  const d = rep.value;
  const counted = (a: AreaReport) => countedVisits(a.visits);
  if (open) {
    const a = d.areas.find((x) => x.id === open);
    if (a) {
      const l = leaderName(a.id);
      const v = counted(a);
      const cellName = (id: string) => a.cells.find((c) => c.id === id)?.name || "Home Cell";
      return (
        <div className="am-wrap">
          <button type="button" className="am-back" onClick={() => setOpen(null)}>‹ Area reports</button>
          <h2 className="am-h">{a.name}</h2>
          <p className="am-muted">{l?.name || "No Area Leader yet"} · {monthName(d.month)}</p>
          {l?.phone && <div className="am-two"><a className="am-btn" href={"tel:" + l.phone}>Call {l.name.split(" ")[0]}</a></div>}
          <div className="am-sec"><h2>Cell visits · {v} of {d.needed}</h2></div>
          {a.visits.map((x) => <VisitCard key={x.id} v={x} cellName={cellName(x.cell_id)} />)}
          {v < d.needed && <p className="am-box bad">{d.needed - v} more visit{d.needed - v === 1 ? "" : "s"} needed this month</p>}
          <div className="am-sec"><h2>New members · {a.members.filter(inCell).length} of {a.members.length} in a cell</h2></div>
          {a.members.map((m) => <MemberCard key={m.queue_id} m={m} cellName={cellName(m.cell_id)} canEdit={false} />)}
          {!a.members.length && <p className="am-muted">No new members placed in this area this month.</p>}
        </div>
      );
    }
  }
  const did = d.areas.filter((a) => counted(a) >= d.needed).length;
  const all = d.areas.flatMap((a) => a.members);
  return (
    <div className="am-wrap">
      {header}
      <div className="am-chips" role="group" aria-label="Choose a month">
        {lastMonths(today).map((x) => (
          <button key={x} type="button" aria-pressed={x === d.month} onClick={() => setMonth(x)}>{monthName(x, false)}</button>
        ))}
      </div>
      <section className="am-sum am-three-figs">
        <div><b className={did < d.areas.length ? "bad" : "ok"}>{did} of {d.areas.length}</b><small>Did {d.needed}+ visits</small></div>
        <div><b>{all.length}</b><small>New members</small></div>
        <div><b className="ok">{all.filter(inCell).length}</b><small>In a cell</small></div>
      </section>
      <p className="am-hint">Each Area Leader should visit at least {d.needed} cells a month and report on every new member placed in their area.</p>
      {d.areas.map((a, i) => {
        const l = leaderName(a.id);
        const v = counted(a);
        const nIn = a.members.filter(inCell).length;
        const nothing = !a.visits.length && a.members.every((m) => !m.report);
        return (
          <button key={a.id} type="button" className="am-item am-arow" onClick={() => setOpen(a.id)}>
            <span className="am-row">
              <span className={"am-av " + tint(i)}>{ini(l?.name || a.name)}</span>
              <span className="am-tt"><b>{l?.name || "No Area Leader yet"}</b><small>{a.name}</small></span>
              <span aria-hidden="true">›</span>
            </span>
            <span className="am-tags">
              <span className={"am-tag " + (v >= d.needed ? "green" : "red")}>{v}/{d.needed} VISITS</span>
              {a.members.length > 0 && <span className={"am-tag " + (nIn === a.members.length ? "green" : "amber")}>{nIn}/{a.members.length} IN A CELL</span>}
              {nothing && <span className="am-tag red">NO REPORT</span>}
            </span>
          </button>
        );
      })}
      {!d.areas.length && <p className="am-muted">No areas yet.</p>}
    </div>
  );
}
