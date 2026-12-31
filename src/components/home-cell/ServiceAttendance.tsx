"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { SERVICE_KINDS, serviceLabel } from "@/lib/home-cell/services";
import { addDays, initials, longDate, todayIso } from "@/lib/home-cell/leader-week";

// v4.17 — Cell Leaders record their members at church services and outreach (migration 045).
// "Not recorded" is its own state; it is never counted as absent. Late is not used.
type Session = { id: string; kind: string; date: string; status: "held" | "cancelled"; note: string | null; version: number; marks: Record<string, "present" | "absent"> };
type Member = { id: string; name: string; current: boolean };
type Read = { access: string; today: string; dates: { kind: string; date: string }[]; sessions: Session[]; members: Member[] };
type Cell = { id: string; name: string };

export default function ServiceAttendance({ cells, Header, onBack, phone = false }: { cells: Cell[]; Header: (p: { sub: string; back?: string; onBack?: () => void }) => React.JSX.Element; onBack: () => void; phone?: boolean }) {
  const [cellId, setCellId] = useState(cells[0]?.id || "");
  const [kind, setKind] = useState<string>("sunday");
  const [date, setDate] = useState("");
  const [data, setData] = useState<Read | null>(null);
  const [marks, setMarks] = useState<Record<string, "present" | "absent" | null>>({});
  const [cancelled, setCancelled] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const today = todayIso();
  const load = useCallback(async () => {
    if (!cellId) return;
    setErr("");
    const r = await fetch(`/api/home-cell/services?cell=${cellId}&from=${addDays(today, -84)}&to=${today}`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setErr(d.message || "Service attendance unavailable.");
    setData(d);
  }, [cellId, today]);
  useEffect(() => { void load(); }, [load]);
  const dates = useMemo(() => (data?.dates || []).filter((x) => x.kind === kind).map((x) => x.date), [data, kind]);
  // Pick the latest date for the chosen service; keep the user's choice while it stays valid.
  useEffect(() => {
    if (dates.length && !dates.includes(date)) setDate(dates[0]);
    if (!dates.length) setDate("");
  }, [dates, date]);
  const session = data?.sessions.find((s) => s.kind === kind && s.date === date) || null;
  const sessionKey = session ? session.id + ":" + session.version : kind + ":" + date;
  useEffect(() => {
    setMarks(session ? { ...session.marks } : {});
    setCancelled(session?.status === "cancelled");
    setReason("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey]);
  const people = (data?.members || []).filter((m) => m.current || (session && session.marks[m.id]));
  const came = people.filter((p) => marks[p.id] === "present").length;
  const absent = people.filter((p) => marks[p.id] === "absent").length;
  const notRecorded = people.length - came - absent;
  const old = !!date && Date.parse(today) - Date.parse(date) > 56 * 86400000;
  const changed = people.some((p) => (marks[p.id] ?? null) !== (session?.marks[p.id] ?? null)) || cancelled !== (session?.status === "cancelled") || !session;
  async function save() {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const body: Record<string, unknown> = { cell_id: cellId, kind, date, version: session?.version ?? 0, status: cancelled ? "cancelled" : "held", reason, marks: {} };
      for (const p of people) if ((marks[p.id] ?? null) !== (session?.marks[p.id] ?? null)) (body.marks as Record<string, unknown>)[p.id] = marks[p.id] ?? null;
      const r = await fetch("/api/home-cell/services", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(d.message || "Not saved.");
      await load();
      setMsg(`${serviceLabel(kind)} on ${longDate(date)} saved.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Not saved.");
    } finally {
      setBusy(false);
    }
  }
  const cellName = cells.find((c) => c.id === cellId)?.name || "";
  if (phone) {
    const SHORT: Record<string, string> = { tuesday: "Tuesday midweek", thursday: "Thursday midweek" };
    const dayName = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
    return (
      <div className="hs">
        <div className="hs-chips" role="radiogroup" aria-label="Which service?">
          {SERVICE_KINDS.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>{SHORT[k] || l}</button>)}
        </div>
        <div className="hs-picker">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
          <label><span className="hs-sr">Date</span>
            <select value={date} onChange={(e) => setDate(e.target.value)} disabled={!dates.length}>
              {!dates.length && <option value="">No dates in the last 12 weeks</option>}
              {dates.map((d) => {
                const x = data?.sessions.find((y) => y.kind === kind && y.date === d);
                return <option key={d} value={d}>{dayName(d)}{cells.length < 2 ? " · " + cellName : ""}{x ? (x.status === "cancelled" ? " · cancelled" : " · recorded") : ""}</option>;
              })}
            </select>
          </label>
        </div>
        {cells.length > 1 && (
          <div className="hs-picker">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" /></svg>
            <label><span className="hs-sr">Home Cell</span><select value={cellId} onChange={(e) => setCellId(e.target.value)}>{cells.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          </div>
        )}
        {kind === "door_to_door" && !dates.length && <p className="hs-box amber">Set the door-to-door date for this month under Set dates. It appears here once set.</p>}
        <div aria-live="polite">{msg && <p className="hs-ok" role="status">{msg}</p>}</div>
        {err && <p className="hs-alert" role="alert">{err}</p>}
        {!data && !err && <p className="hs-muted">Loading…</p>}
        {date && data && (
          <>
            {!cancelled && (
              <div className="hs-counts">
                <span><b className="ok">{came}</b> came · <b className="bad">{absent}</b> absent · <b>{notRecorded}</b> not marked</span>
                <button type="button" onClick={() => setMarks(Object.fromEntries(people.map((p) => [p.id, "present"])))}>Everyone came</button>
              </div>
            )}
            {!cancelled && people.map((p, i) => (
              <section key={p.id} className="hs-card hs-mark">
                <div className="hs-who"><span className={"hs-av t" + (i % 5)}>{initials(p.name)}</span><span className="hs-tt"><b>{p.name}</b>{!p.current && <small>Moved cell</small>}</span></div>
                <div className="hs-two" role="radiogroup" aria-label={p.name}>
                  {([["present", "Came", "c"], ["absent", "Absent", "a"]] as const).map(([v, l, cls]) => (
                    <button key={v} type="button" role="radio" aria-checked={marks[p.id] === v} className={"hs-btn ghost hs-seg " + cls} onClick={() => setMarks((x) => ({ ...x, [p.id]: x[p.id] === v ? null : v }))}>{l}</button>
                  ))}
                </div>
              </section>
            ))}
            {!cancelled && !people.length && <p className="hs-muted">No members in this Home Cell yet.</p>}
            <label className="hs-check"><input type="checkbox" checked={cancelled} onChange={(e) => setCancelled(e.target.checked)} /><span>This service did not hold (cancelled). Kept, but never counted.</span></label>
            {old && (
              <label className="hs-label">Why are you changing an old record?<input className="hs-input" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></label>
            )}
            <button className="hs-btn primary block hs-glow" disabled={busy || !changed || (old && reason.trim().length < 5)} onClick={save}>
              {busy ? "Saving…" : session ? "Save changes" : "Save attendance"}
            </button>
          </>
        )}
      </div>
    );
  }
  return (
    <>
      <Header sub={cellName} back="Back" onBack={onBack} />
      <h1 className="lx-title">Church services</h1>
      <p className="lx-lead lx-muted">Who from your Home Cell came to church services and outreach. Separate from your Home Cell meeting.</p>
      {cells.length > 1 && (
        <label className="lx-field">
          <span>Home Cell</span>
          <select value={cellId} onChange={(e) => setCellId(e.target.value)}>
            {cells.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
      <label className="lx-field">
        <span>Which service?</span>
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          {SERVICE_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </label>
      <label className="lx-field">
        <span>Date</span>
        <select value={date} onChange={(e) => setDate(e.target.value)} disabled={!dates.length}>
          {!dates.length && <option value="">No dates in the last 12 weeks</option>}
          {dates.map((d) => {
            const s = data?.sessions.find((x) => x.kind === kind && x.date === d);
            return <option key={d} value={d}>{longDate(d)} · {s ? (s.status === "cancelled" ? "Cancelled" : "Recorded") : "Not recorded"}</option>;
          })}
        </select>
      </label>
      {kind === "door_to_door" && !dates.length && <p className="lx-notice">The Home Cell Coordinator sets the door-to-door date each month. It appears here once set.</p>}
      <div aria-live="polite">{msg && <p className="lx-notice lx-ok" role="status">{msg}</p>}</div>
      {err && <p className="lx-notice lx-warn" role="alert">{err}</p>}
      {!data && !err && <p className="lx-lead lx-muted">Loading…</p>}
      {date && data && (
        <>
          <label className="lx-check">
            <input type="checkbox" checked={cancelled} onChange={(e) => setCancelled(e.target.checked)} />
            <span>This service did not hold (cancelled). Kept, but never counted.</span>
          </label>
          {!cancelled && (
            <>
              <button className="lx-btn" onClick={() => setMarks(Object.fromEntries(people.map((p) => [p.id, "present"])))}>Everyone came</button>
              <p className="lx-count"><b>{came}</b> came · <b>{absent}</b> absent{notRecorded ? <> · <b>{notRecorded}</b> not recorded</> : null}</p>
              <div className="lx-card lx-list">
                {people.map((p) => (
                  <div className="lx-att" key={p.id}>
                    <span className="lx-av">{initials(p.name)}</span>
                    <b className="lx-an">{p.name}{!p.current && <small> · moved cell</small>}</b>
                    <div className="lx-seg" role="radiogroup" aria-label={p.name}>
                      {([["present", "Came", "c"], ["absent", "Absent", "a"]] as const).map(([v, l, cls]) => (
                        <button key={v} role="radio" aria-checked={marks[p.id] === v} className={marks[p.id] === v ? "on " + cls : ""}
                          onClick={() => setMarks((x) => ({ ...x, [p.id]: x[p.id] === v ? null : v }))}>{l}</button>
                      ))}
                    </div>
                  </div>
                ))}
                {!people.length && <p className="lx-lead lx-muted">No members in this Home Cell yet.</p>}
              </div>
              <p className="lx-lead lx-muted">Tap again to clear a mark back to “not recorded”.</p>
            </>
          )}
          {old && (
            <label className="lx-field">
              <span>Why are you changing an old record?</span>
              <input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
            </label>
          )}
          <div className="lx-stick">
            <button className="lx-btn lx-primary" disabled={busy || !changed || (old && reason.trim().length < 5)} onClick={save}>
              {busy ? "Saving…" : session ? "Save changes" : "Save"}
            </button>
          </div>
        </>
      )}
    </>
  );
}
