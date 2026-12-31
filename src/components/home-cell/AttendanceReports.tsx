"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { buildReport, HOW_COUNTED, kindLabel, pct, REPORT_KIND_LABELS, type ReportData } from "@/lib/home-cell/attendance-report";
import { addDays, longDate, todayIso } from "@/lib/home-cell/leader-week";

// v4.17 — Coordinator attendance sheets, totals and Top Attendants (migration 046). Area Leaders see only their cells.
type Tab = "sheet" | "totals" | "service" | "top" | "how";
const KINDS = Object.keys(REPORT_KIND_LABELS);

export default function AttendanceReports({ areas, cells, phone = false }: { areas: { id: string; name: string }[]; cells: { id: string; name: string; area_id: string }[]; phone?: boolean }) {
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
  const rep = r;
  const tabBody = (r: NonNullable<typeof rep>, data: ReportData) => (
    <>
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
  );
  const [panel, setPanel] = useState<"" | "dates" | "kinds">("");
  const [lowFirst, setLowFirst] = useState(true);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { if (phone) setSlot(document.getElementById("hs-bar-slot")); }, [phone]);
  if (phone) {
    const short = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    const people = (r?.persons || []).filter((p) => p.recorded > 0);
    const came = people.reduce((t, p) => t + p.came, 0), rec = people.reduce((t, p) => t + p.recorded, 0);
    const sorted = [...people].sort((a, b) => (lowFirst ? 1 : -1) * ((a.rate ?? 0) - (b.rate ?? 0)) || a.name.localeCompare(b.name));
    const ini = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join("");
    const excel = "/api/home-cell/attendance-report?" + query + "&format=xlsx";
    return (
      <div className="hs">
        {slot && createPortal(<a className="op-round" href={excel} download aria-label="Download Excel"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 15V4M7 9l5-5 5 5M5 20h14" /></svg></a>, slot)}
        <div className="hs-filters" role="group" aria-label="Attendance filters">
          <button type="button" aria-expanded={panel === "dates"} onClick={() => setPanel(panel === "dates" ? "" : "dates")}>{short(f.from)} – {short(f.to)}<Chev /></button>
          <label><span className="hs-sr">Area</span><select value={f.area} onChange={(e) => setF({ ...f, area: e.target.value, cell: "" })}><option value="">All areas</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select><Chev /></label>
          <label><span className="hs-sr">Home Cell</span><select value={f.cell} onChange={(e) => setF({ ...f, cell: e.target.value })}><option value="">All cells</option>{cellOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select><Chev /></label>
          <button type="button" aria-expanded={panel === "kinds"} onClick={() => setPanel(panel === "kinds" ? "" : "kinds")}>{kinds.length === KINDS.length ? "All services" : `${kinds.length} service${kinds.length === 1 ? "" : "s"}`}<Chev /></button>
        </div>
        {panel === "dates" && (
          <section className="hs-card hs-form">
            <label className="hs-label">From<input className="hs-input" type="date" max={f.to} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
            <label className="hs-label">To<input className="hs-input" type="date" min={f.from} max={today} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
          </section>
        )}
        {panel === "kinds" && (
          <section className="hs-card hs-checks">
            {KINDS.map((k) => (
              <label key={k}><input type="checkbox" checked={kinds.includes(k)} onChange={(e) => setKinds(e.target.checked ? [...kinds, k] : kinds.filter((x) => x !== k))} />{kindLabel(k)}</label>
            ))}
          </section>
        )}
        {err && <p className="hs-alert" role="alert">{err}</p>}
        {busy && !r && <p className="hs-muted" role="status">Loading…</p>}
        {r && (
          <>
            <section className="hs-card hs-three">
              <div><b>{rec ? Math.round((100 * came) / rec) + "%" : "—"}</b><small>Average</small></div>
              <div><b>{r.held.length}</b><small>Meetings</small></div>
              <div><b>{people.length}</b><small>People</small></div>
            </section>
            <div className="hs-sec"><h2>{lowFirst ? "Lowest first" : "Highest first"}</h2><button type="button" className="hs-pill" onClick={() => setLowFirst(!lowFirst)}>Sort<Chev right /></button></div>
            {!sorted.length && <p className="hs-muted">No attendance recorded in this period.</p>}
            {sorted.map((p, i) => {
              const v = Math.round((p.rate ?? 0) * 100);
              return (
                <div key={p.id} className="hs-row">
                  <span className={"hs-av t" + (i % 5)}>{ini(p.name)}</span>
                  <span className="hs-tt"><b>{p.name}</b><small>{p.cells.join(", ")}</small></span>
                  <span className="hs-pct"><b>{v}%</b><span className="hs-mbar"><i className={v >= 75 ? "hi" : v >= 50 ? "mid" : "lo"} style={{ width: v + "%" }} /></span></span>
                </div>
              );
            })}
            <details className="hs-card hs-more">
              <summary>Full sheet, session totals and how it is counted</summary>
              <div className="hs-chips" role="tablist" aria-label="Report">
                {([["sheet", "Attendance sheet"], ["totals", "Session totals"], ["service", "By service"], ["top", "Top attendants"], ["how", "How it is counted"]] as [Tab, string][]).map(([k, l]) => (
                  <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>
                ))}
              </div>
              {data && tabBody(r, data)}
              <p className="hs-small"><a href={excel} download>Download Excel</a> · <a href={"/api/home-cell/attendance-report?" + query + "&format=csv&sheet=" + csvSheet} download>CSV (this tab)</a></p>
            </details>
          </>
        )}
      </div>
    );
  }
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
          {r && data && tabBody(r, data)}
        </>
      )}
    </div>
  );
}

function Chev({ right }: { right?: boolean }) {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={right ? "M9 6l6 6-6 6" : "M6 9l6 6 6-6"} /></svg>;
}
