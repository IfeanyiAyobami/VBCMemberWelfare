"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { buildReport, HOW_COUNTED, kindLabel, pct, REPORT_KIND_LABELS, type ReportData } from "@/lib/home-cell/attendance-report";
import { addDays, longDate, todayIso } from "@/lib/home-cell/leader-week";

// v4.17 — Coordinator attendance sheets, totals and Top Attendants (migration 046). Area Leaders see only their cells.
type Tab = "sheet" | "totals" | "service" | "top" | "how";
const KINDS = Object.keys(REPORT_KIND_LABELS);

export default function AttendanceReports({ areas, cells }: { areas: { id: string; name: string }[]; cells: { id: string; name: string; area_id: string }[] }) {
  const today = todayIso();
  const [f, setF] = useState({ from: addDays(today, -90), to: today, area: "", cell: "", member: "" });
  const [kinds, setKinds] = useState<string[]>(KINDS);
  const [data, setData] = useState<ReportData | null>(null);
  const [tab, setTab] = useState<Tab>("top");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const query = useMemo(() => {
    const q = new URLSearchParams({ from: f.from, to: f.to });
    if (f.area) q.set("area", f.area);
    if (f.cell) q.set("cell", f.cell);
    if (f.member) q.set("member", f.member);
    if (kinds.length < KINDS.length) q.set("kinds", kinds.join(","));
    return q.toString();
  }, [f, kinds]);
  const load = useCallback(async () => {
    if (!kinds.length) return setErr("Choose at least one service.");
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/home-cell/attendance-report?" + query, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(d.message || "Attendance sheets unavailable.");
      setData(d);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Attendance sheets unavailable.");
    } finally {
      setBusy(false);
    }
  }, [query, kinds.length]);
  useEffect(() => { void load(); }, [load]);
  const r = useMemo(() => (data ? buildReport(data) : null), [data]);
  const held = useMemo(() => (r ? [...r.held].sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind)) : []), [r]);
  const cellName = useMemo(() => new Map((data?.cells || []).map((c) => [c.id, c.name])), [data]);
  const cellOptions = cells.filter((c) => !f.area || c.area_id === f.area);
  const csvSheet = tab === "totals" ? "totals" : tab === "top" ? "top" : tab === "service" ? "service" : "matrix";
  return (
    <div className="ar">
      <form className="cx-card cx-pad ar-filters" onSubmit={(e) => { e.preventDefault(); void load(); }} aria-label="Attendance filters">
        <div className="ar-grid">
          <label className="cx-field">From<input className="cx-input" type="date" max={f.to} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
          <label className="cx-field">To<input className="cx-input" type="date" min={f.from} max={today} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
          <label className="cx-field">Area
            <select className="cx-input" value={f.area} onChange={(e) => setF({ ...f, area: e.target.value, cell: "" })}>
              <option value="">All areas</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <label className="cx-field">Home Cell
            <select className="cx-input" value={f.cell} onChange={(e) => setF({ ...f, cell: e.target.value })}>
              <option value="">All Home Cells</option>{cellOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="cx-field">Person
            <select className="cx-input" value={f.member} onChange={(e) => setF({ ...f, member: e.target.value })}>
              <option value="">Everyone</option>
              {(r?.persons || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        </div>
        <fieldset className="ar-kinds">
          <legend className="cx-field">Services</legend>
          {KINDS.map((k) => (
            <label key={k} className="ar-kind">
              <input type="checkbox" checked={kinds.includes(k)} onChange={(e) => setKinds(e.target.checked ? [...kinds, k] : kinds.filter((x) => x !== k))} />
              {kindLabel(k)}
            </label>
          ))}
        </fieldset>
        <div className="aq-actions">
          <button className="cx-btn navy" disabled={busy}>{busy ? "Loading…" : "Show"}</button>
          <a className="cx-btn" href={"/api/home-cell/attendance-report?" + query + "&format=xlsx"} download>Download Excel</a>
          <a className="cx-btn" href={"/api/home-cell/attendance-report?" + query + "&format=csv&sheet=" + csvSheet} download>Download CSV (this tab)</a>
          <button type="button" className="cx-btn" onClick={() => window.print()}>Print</button>
        </div>
      </form>
      {err && <p className="cx-alert" role="alert">{err}</p>}
      {r && data && (
        <>
          <p className="cx-note ar-print-head">
            {longDate(data.from)} to {longDate(data.to)} · {data.cells.length} Home Cell(s) · {r.held.length} sessions held ·{" "}
            {data.sessions.length - r.held.length} not held (not counted)
          </p>
          <div className="cx-tabs" role="tablist" aria-label="Report">
            {([["top", "Top attendants"], ["sheet", "Attendance sheet"], ["totals", "Session totals"], ["service", "By service"], ["how", "How it is counted"]] as [Tab, string][]).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
          {tab === "top" && (
            <section className="cx-card cx-pad">
              {!r.ranked.length && <p className="cx-empty">Not enough records yet to rank anyone.</p>}
              <ol className="ar-rank">
                {r.ranked.slice(0, 50).map((p) => (
                  <li key={p.id}>
                    <span className="ar-pos">{p.rank}</span>
                    <span className="ar-who"><strong>{p.name}</strong><small>{p.cells.join(", ")}</small>
                      <small>{Object.entries(p.byKind).map(([k, s]) => `${kindLabel(k)}: ${s.came}/${s.recorded}`).join(" · ")}</small></span>
                    <span className="ar-num"><strong>{p.came}</strong><small>came · {pct(p.rate)} · {p.recorded}/{p.eligible} recorded</small></span>
                  </li>
                ))}
              </ol>
              {!!r.notEnough.length && (
                <details className="ar-more"><summary>Not enough records to rank ({r.notEnough.length})</summary>
                  <ul>{r.notEnough.map((p) => <li key={p.id}>{p.name} — came {p.came}, recorded {p.recorded} of {p.eligible}</li>)}</ul>
                </details>
              )}
            </section>
          )}
          {tab === "sheet" && (
            <section className="cx-card cx-pad">
              {!held.length && <p className="cx-empty">No sessions held in this period.</p>}
              <div className="ar-scroll" role="region" aria-label="Attendance sheet" tabIndex={0}>
                <table className="ar-table">
                  <thead><tr><th scope="col">Name</th>{held.map((s) => <th key={s.id} scope="col"><span>{longDate(s.date)}</span><small>{kindLabel(s.kind)}{data.cells.length > 1 ? " · " + cellName.get(s.cell_id) : ""}</small></th>)}<th scope="col">Came</th><th scope="col">%</th></tr></thead>
                  <tbody>
                    {r.persons.filter((p) => p.eligible).map((p) => (
                      <tr key={p.id}>
                        <th scope="row">{p.name}</th>
                        {held.map((s) => {
                          const k = s.id + "|" + p.id;
                          if (!r.eligibleKeys.has(k)) return <td key={s.id} className="na" aria-label="Not in this cell then">·</td>;
                          const st = r.mark.get(k);
                          return <td key={s.id} className={st || "nr"}>{st === "present" ? "✓" : st === "absent" ? "✗" : "–"}<span className="cx-sr"> {st === "present" ? "came" : st === "absent" ? "absent" : "not recorded"}</span></td>;
                        })}
                        <td>{p.came}</td><td>{pct(p.rate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="cx-note">✓ came · ✗ absent · – not recorded · · not in this Home Cell then</p>
            </section>
          )}
          {tab === "totals" && (
            <section className="cx-card cx-pad">
              <div className="ar-scroll" role="region" aria-label="Session totals" tabIndex={0}>
                <table className="ar-table plain">
                  <thead><tr><th>Date</th><th>Service</th><th>Home Cell</th><th>Came</th><th>Absent</th><th>Not recorded</th></tr></thead>
                  <tbody>{[...r.sessions].sort((a, b) => b.session.date.localeCompare(a.session.date)).map((s) => (
                    <tr key={s.session.id} className={s.session.status === "held" ? "" : "nh"}>
                      <td>{longDate(s.session.date)}</td><td>{kindLabel(s.session.kind)}</td><td>{s.cell}</td>
                      {s.session.status === "held" ? <><td>{s.came}</td><td>{s.absent}</td><td>{s.notRecorded}</td></> : <td colSpan={3}>Not held — not counted</td>}
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </section>
          )}
          {tab === "service" && (
            <section className="cx-card cx-pad">
              <table className="ar-table plain">
                <thead><tr><th>Service</th><th>Held</th><th>Came</th><th>Absent</th><th>Not recorded</th></tr></thead>
                <tbody>{r.byKind.map((k) => <tr key={k.kind}><td>{kindLabel(k.kind)}</td><td>{k.held}{k.notHeld ? ` (+${k.notHeld} not held)` : ""}</td><td>{k.came}</td><td>{k.absent}</td><td>{k.notRecorded}</td></tr>)}</tbody>
              </table>
            </section>
          )}
          {tab === "how" && (
            <section className="cx-card cx-pad"><ul className="ar-how">{HOW_COUNTED.map((x) => <li key={x}>{x}</li>)}</ul></section>
          )}
        </>
      )}
    </div>
  );
}
