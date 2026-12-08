"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import "./cell-money.css";
import { longDate, todayIso } from "@/lib/home-cell/leader-week";

// v4.17 — cell running balance, remittances, expense approval and the ₦20,000 alert (migration 047).
type Balance = { opening: number; offerings: number; dues: number; expenses_approved: number; expenses_pending: number; remitted: number; remittances_pending: number; adjustments: number; balance: number };
type Entry = { id: string; kind: "opening" | "remittance" | "adjustment" | "reversal"; amount: number; direction: number; entry_date: string; status: string; method: string | null; reference: string | null; receiving_officer: string | null; note: string | null; reverses: string | null; created_at: string; decided_at: string | null; decision_note: string | null; reversed: boolean };
type Expense = { id: string; amount: number; description: string; date: string; state: string; review_note: string | null };
type Ledger = { access: string; threshold: number; can_confirm: boolean; can_approve_expenses: boolean; balance: Balance; entries: Entry[]; expenses: Expense[]; alerts: { id: string; opened_at: string; closed_at: string | null; max_balance: number; last_balance: number }[] };
type CellBal = { cell_id: string; name: string; area: string; balance: number; over: number | null; alert_since: string | null; pending_remittances: number; pending_expenses: number };
const naira = (n: number) => "₦" + Number(n || 0).toLocaleString("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const METHODS: [string, string][] = [["cash", "Cash"], ["bank_transfer", "Bank transfer"], ["pos", "POS"], ["other", "Other"]];
const KIND: Record<string, string> = { opening: "Opening balance", remittance: "Remittance", adjustment: "Adjustment", reversal: "Reversal" };
const STATE: Record<string, string> = { submitted: "Waiting for confirmation", confirmed: "Confirmed", rejected: "Not confirmed", active: "Recorded" };
const EXP: Record<string, string> = { pending: "Waiting for Area Leader", approved: "Approved", rejected: "Not approved", approved_before_ledger: "Approved (before ledger)" };

export function BalanceAlerts({ onOpen }: { onOpen: () => void }) {
  const [cells, setCells] = useState<CellBal[]>([]);
  useEffect(() => {
    void fetch("/api/home-cell/balances", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { cells: [] }))
      .then((d) => setCells((d.cells || []).filter((c: CellBal) => c.over != null)))
      .catch(() => setCells([]));
  }, []);
  if (!cells.length) return null;
  return (
    <button className="cm-alert cm-alert-row" onClick={onOpen}>
      <span className="cm-alert-ico" aria-hidden="true">₦</span>
      <span className="cm-alert-txt">
        <strong>{cells.length === 1 ? "1 Home Cell holds" : `${cells.length} Home Cells hold`} over ₦20,000</strong>
        <span>{cells.slice(0, 3).map((c) => `${c.name}: ${naira(c.balance)} · ${naira(c.over || 0)} over`).join(" · ")}</span>
      </span>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg>
    </button>
  );
}

export default function CellMoney({ cells, coordinator }: { cells: { id: string; name: string }[]; coordinator: boolean }) {
  const [list, setList] = useState<{ threshold: number; cells: CellBal[] } | null>(null);
  const [cellId, setCellId] = useState(coordinator ? "" : cells[0]?.id || "");
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!coordinator && cells.length <= 1) return;
    void fetch("/api/home-cell/balances", { cache: "no-store" }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setErr(d.message || "Balances unavailable.");
      else setList(d);
    });
  }, [coordinator, cells.length, cellId]);
  if (cellId) return <CellLedger cellId={cellId} name={cells.find((c) => c.id === cellId)?.name || list?.cells.find((c) => c.cell_id === cellId)?.name || ""} onBack={coordinator || cells.length > 1 ? () => setCellId("") : undefined} />;
  return (
    <div className="cm">
      {err && <p className="cm-err" role="alert">{err}</p>}
      {!list && !err && <p className="cm-muted">Loading…</p>}
      {list && (
        <>
          <p className="cm-muted">Balance = opening balance + offerings + dues − approved expenses − confirmed remittances ± adjustments. Cells above {naira(list.threshold)} are listed first.</p>
          <ul className="cm-list">
            {list.cells.map((c) => (
              <li key={c.cell_id}>
                <button className={"cm-row" + (c.over != null ? " over" : "")} onClick={() => setCellId(c.cell_id)}>
                  <span><strong>{c.name}</strong><small>{c.area}</small></span>
                  <span className="cm-amt">
                    <strong>{naira(c.balance)}</strong>
                    <small>
                      {c.over != null ? `${naira(c.over)} over ₦20,000` : "Under ₦20,000"}
                      {c.pending_remittances ? ` · ${c.pending_remittances} remittance(s) to confirm` : ""}
                      {c.pending_expenses ? ` · ${c.pending_expenses} expense(s) to approve` : ""}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function CellLedger({ cellId, name, onBack }: { cellId: string; name: string; onBack?: () => void }) {
  const [d, setD] = useState<Ledger | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [rm, setRm] = useState({ amount: "", date: todayIso(), method: "", reference: "", receiving_officer: "", note: "" });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [co, setCo] = useState({ kind: "adjustment", amount: "", direction: "out", note: "" });
  const reqRef = useRef<{ key: string; id: string } | null>(null);
  const load = useCallback(async () => {
    const r = await fetch("/api/home-cell/ledger?cell=" + cellId, { cache: "no-store" });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) return setErr(x.message || "Unavailable.");
    setErr("");
    setD(x);
  }, [cellId]);
  useEffect(() => { void load(); }, [load]);
  // The same unsent form keeps one request key, so a retry after a dropped connection is never saved twice.
  const requestId = (key: string) => {
    if (!reqRef.current || reqRef.current.key !== key) reqRef.current = { key, id: crypto.randomUUID() };
    return reqRef.current.id;
  };
  async function send(body: Record<string, unknown>, done: string) {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const r = await fetch("/api/home-cell/ledger", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(x.message || "Not saved.");
      reqRef.current = null;
      await load();
      setMsg(done);
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Not saved.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  const b = d?.balance;
  const pendingRem = d?.entries.filter((e) => e.kind === "remittance" && e.status === "submitted") || [];
  const pendingExp = d?.expenses.filter((e) => e.state === "pending") || [];
  const coord = !!d?.can_confirm;
  const amountOk = (v: string) => /^\d{1,12}(\.\d{1,2})?$/.test(v) && Number(v) > 0;
  return (
    <div className="cm">
      {onBack && <button className="cm-back" onClick={onBack}>← All Home Cells</button>}
      <h2 className="cm-h">{name}</h2>
      <div aria-live="polite">{msg && <p className="cm-ok">{msg}</p>}</div>
      {err && <p className="cm-err" role="alert">{err}</p>}
      {!d && !err && <p className="cm-muted">Loading…</p>}
      {d && b && (
        <>
          <section className={"cm-card cm-bal" + (b.balance > d.threshold ? " over" : "")}>
            <span>Money the cell is holding</span>
            <strong>{naira(b.balance)}</strong>
            {b.balance > d.threshold && <p className="cm-warn">Above {naira(d.threshold)} by {naira(b.balance - d.threshold)}. Please arrange a remittance.</p>}
            <dl className="cm-facts">
              <div><dt>Opening balance</dt><dd>{naira(b.opening)}</dd></div>
              <div><dt>Offerings</dt><dd>{naira(b.offerings)}</dd></div>
              <div><dt>Dues</dt><dd>{naira(b.dues)}</dd></div>
              <div><dt>Approved expenses</dt><dd>− {naira(b.expenses_approved)}</dd></div>
              <div><dt>Confirmed remittances</dt><dd>− {naira(b.remitted)}</dd></div>
              {!!b.adjustments && <div><dt>Adjustments</dt><dd>{b.adjustments > 0 ? "+ " : "− "}{naira(Math.abs(b.adjustments))}</dd></div>}
              {!!b.expenses_pending && <div><dt>Expenses waiting for approval</dt><dd>{naira(b.expenses_pending)} (not taken off yet)</dd></div>}
              {!!b.remittances_pending && <div><dt>Remittances waiting for confirmation</dt><dd>{naira(b.remittances_pending)} (not taken off yet)</dd></div>}
            </dl>
          </section>

          {pendingRem.length > 0 && (
            <section className="cm-card">
              <h3>Remittances waiting for confirmation</h3>
              {pendingRem.map((e) => (
                <div key={e.id} className="cm-item">
                  <p><strong>{naira(e.amount)}</strong> · {longDate(e.entry_date)} · {METHODS.find(([k]) => k === e.method)?.[1]}{e.reference ? " · Ref " + e.reference : ""}<br /><small>Received by {e.receiving_officer}{e.note ? " · " + e.note : ""}</small></p>
                  {coord ? (
                    <>
                      <label className="cm-field">Note (needed if not received)<input value={notes[e.id] || ""} maxLength={500} onChange={(x) => setNotes({ ...notes, [e.id]: x.target.value })} /></label>
                      <div className="cm-actions">
                        <button className="cm-btn primary" disabled={busy} onClick={() => send({ action: "remittance_confirm", id: e.id, note: notes[e.id] || "" }, `Remittance of ${naira(e.amount)} confirmed.`)}>Money received — confirm</button>
                        <button className="cm-btn" disabled={busy || (notes[e.id] || "").trim().length < 5} onClick={() => send({ action: "remittance_reject", id: e.id, note: notes[e.id] }, "Marked as not received.")}>Not received</button>
                      </div>
                    </>
                  ) : <p className="cm-muted">The Home Cell Coordinator confirms when the money is received.</p>}
                </div>
              ))}
            </section>
          )}

          {pendingExp.length > 0 && (
            <section className="cm-card">
              <h3>Expenses waiting for approval</h3>
              {pendingExp.map((e) => (
                <div key={e.id} className="cm-item">
                  <p><strong>{naira(e.amount)}</strong> · {longDate(e.date)}<br /><small>{e.description}</small></p>
                  {d.can_approve_expenses ? (
                    <>
                      <label className="cm-field">Note (needed to refuse)<input value={notes[e.id] || ""} maxLength={500} onChange={(x) => setNotes({ ...notes, [e.id]: x.target.value })} /></label>
                      <div className="cm-actions">
                        <button className="cm-btn primary" disabled={busy} onClick={() => send({ action: "expense_approve", id: e.id, note: notes[e.id] || "" }, "Expense approved.")}>Approve</button>
                        <button className="cm-btn" disabled={busy || (notes[e.id] || "").trim().length < 5} onClick={() => send({ action: "expense_reject", id: e.id, note: notes[e.id] }, "Expense not approved.")}>Don&rsquo;t approve</button>
                      </div>
                    </>
                  ) : <p className="cm-muted">Waiting for the Area Leader.</p>}
                </div>
              ))}
            </section>
          )}

          <form className="cm-card" aria-label="Record a remittance" onSubmit={async (e) => {
            e.preventDefault();
            if (await send({ action: "remittance_submit", cell_id: cellId, request_id: requestId(JSON.stringify(rm)), ...rm }, `Remittance of ${naira(Number(rm.amount))} sent for confirmation.`))
              setRm({ amount: "", date: todayIso(), method: "", reference: "", receiving_officer: "", note: "" });
          }}>
            <h3>Record a remittance</h3>
            <p className="cm-muted">Money handed to the church. It comes off the balance when the Coordinator confirms it was received. Don&rsquo;t also record it as an expense.</p>
            <div className="cm-grid">
              <label className="cm-field">Amount (₦)<input inputMode="decimal" value={rm.amount} onChange={(e) => setRm({ ...rm, amount: e.target.value.replace(/[^\d.]/g, "") })} aria-invalid={!!rm.amount && !amountOk(rm.amount)} /></label>
              <label className="cm-field">Date handed over<input type="date" max={todayIso()} value={rm.date} onChange={(e) => setRm({ ...rm, date: e.target.value })} /></label>
              <label className="cm-field">How<select value={rm.method} onChange={(e) => setRm({ ...rm, method: e.target.value })}><option value="">Choose</option>{METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label className="cm-field">Received by<input value={rm.receiving_officer} maxLength={120} onChange={(e) => setRm({ ...rm, receiving_officer: e.target.value })} /></label>
              <label className="cm-field">Reference (optional)<input value={rm.reference} maxLength={120} onChange={(e) => setRm({ ...rm, reference: e.target.value })} /></label>
              <label className="cm-field">Note (optional)<input value={rm.note} maxLength={1000} onChange={(e) => setRm({ ...rm, note: e.target.value })} /></label>
            </div>
            <button className="cm-btn primary" disabled={busy || !amountOk(rm.amount) || !rm.method || rm.receiving_officer.trim().length < 2}>Send for confirmation</button>
          </form>

          {coord && (
            <form className="cm-card" aria-label="Coordinator corrections" onSubmit={async (e) => {
              e.preventDefault();
              if (await send({ action: co.kind, cell_id: cellId, amount: co.amount, direction: co.direction, note: co.note, request_id: requestId(JSON.stringify(co)) }, co.kind === "opening" ? "Opening balance saved." : "Adjustment saved."))
                setCo({ kind: "adjustment", amount: "", direction: "out", note: "" });
            }}>
              <h3>Opening balance or correction</h3>
              <div className="cm-grid">
                <label className="cm-field">What<select value={co.kind} onChange={(e) => setCo({ ...co, kind: e.target.value })}><option value="opening">Opening balance (money held before this system)</option><option value="adjustment">Adjustment (correction)</option></select></label>
                {co.kind === "adjustment" && <label className="cm-field">Direction<select value={co.direction} onChange={(e) => setCo({ ...co, direction: e.target.value })}><option value="out">Take off the balance</option><option value="in">Add to the balance</option></select></label>}
                <label className="cm-field">Amount (₦)<input inputMode="decimal" value={co.amount} onChange={(e) => setCo({ ...co, amount: e.target.value.replace(/[^\d.]/g, "") })} /></label>
                <label className="cm-field">Reason<input value={co.note} maxLength={1000} onChange={(e) => setCo({ ...co, note: e.target.value })} /></label>
              </div>
              <button className="cm-btn" disabled={busy || !amountOk(co.amount) || co.note.trim().length < 5}>Save</button>
            </form>
          )}

          <section className="cm-card">
            <h3>History</h3>
            {!d.entries.length && <p className="cm-muted">No remittances or corrections yet.</p>}
            <ul className="cm-hist">
              {d.entries.map((e) => (
                <li key={e.id}>
                  <span><strong>{KIND[e.kind]} · {naira(e.amount)}</strong><small>{longDate(e.entry_date)} · {STATE[e.status] || e.status}{e.reversed ? " · reversed" : ""}{e.note ? " · " + e.note : ""}{e.decision_note ? " · " + e.decision_note : ""}</small></span>
                  {coord && !e.reversed && e.kind !== "reversal" && (e.status === "confirmed" || e.status === "active") && (
                    <button className="cm-btn sm" disabled={busy || (notes["r" + e.id] || "").trim().length < 5} onClick={() => send({ action: "reverse", id: e.id, note: notes["r" + e.id] }, "Reversed. The original entry is kept.")}>Reverse</button>
                  )}
                  {coord && !e.reversed && e.kind !== "reversal" && (e.status === "confirmed" || e.status === "active") && (
                    <input className="cm-mini" aria-label={"Reason to reverse " + KIND[e.kind]} placeholder="Reason to reverse" value={notes["r" + e.id] || ""} maxLength={500} onChange={(x) => setNotes({ ...notes, ["r" + e.id]: x.target.value })} />
                  )}
                </li>
              ))}
            </ul>
            {d.expenses.some((e) => e.state !== "pending") && (
              <details className="cm-more"><summary>Expenses</summary>
                <ul className="cm-hist">{d.expenses.filter((e) => e.state !== "pending").map((e) => <li key={e.id}><span><strong>{naira(e.amount)} · {e.description}</strong><small>{longDate(e.date)} · {EXP[e.state] || e.state}{e.review_note ? " · " + e.review_note : ""}</small></span></li>)}</ul>
              </details>
            )}
            {!!d.alerts.length && (
              <details className="cm-more"><summary>₦20,000 alerts ({d.alerts.length})</summary>
                <ul className="cm-hist">{d.alerts.map((a) => <li key={a.id}><span><strong>{a.closed_at ? "Closed" : "Open"} · highest {naira(a.max_balance)}</strong><small>From {longDate(a.opened_at.slice(0, 10))}{a.closed_at ? " to " + longDate(a.closed_at.slice(0, 10)) : ""}</small></span></li>)}</ul>
              </details>
            )}
          </section>
        </>
      )}
    </div>
  );
}
