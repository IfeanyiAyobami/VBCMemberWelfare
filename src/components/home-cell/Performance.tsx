"use client";
/*
 * v4.26 — Home Cell performance and end-of-month awards (boards "Home Cell performance · phone",
 * desktop boards on the same page). One component for phones and PCs: the layout changes at 901px.
 * Read-only; numbers come from /api/home-cell/performance.
 */
import { useEffect, useState } from "react";
import { CATEGORIES, CATEGORY_LABEL, HOW_COUNTED, MIN_MEMBERS, announcement, pct, type Category } from "@/lib/home-cell/performance";
import { waShare } from "@/lib/home-cell/extras";
import "./performance.css";

type Row = { id: string; name: string; area: string; members: number; rank: number; value: number | null; label: string; detail: string };
type Award = { category: Category; title: string; rule: string; winners: { id: string; name: string; area: string; members: number; label: string; detail: string; rank: number }[] };
type Totals = { services: number | null; evangelism: number | null; cell: number | null; invited: number; members: number };
type Score = { value: number | null; came: number; possible: number; sessions: number; count?: number };
type Scorecard = {
  cell: { id: string; name: string; area: string; members: number; scores: Record<Category, Score>; split: Record<"sunday" | "tuesday" | "thursday", number | null> };
  ranks: Record<Category, number | null>;
  months: { month: string; value: number | null }[];
  weeks: string[];
  grid: { id: string; name: string; row: number[]; slipping: boolean }[];
  of: number;
};
export type PerfData = {
  period: Period; month: string; title: string; from: string; to: string; today: string;
  areas: { id: string; name: string }[]; area: string | null;
  totals: Totals; before: Totals; cells: number;
  rankings: Record<Category, { ranked: Row[]; notEnough: { id: string; name: string; area: string; why: string }[] }>;
  areaRanking: { id: string; name: string; value: number | null }[];
  awards: Award[];
  faithful: { id: string; name: string; cell: string; came: number; possible: number }[];
  scorecard: Scorecard | null;
};
type Period = "month" | "quarter" | "year";
type Leader = { name: string; phone: string } | null;

function usePerf(period: Period, month: string, area: string, cell: string | null, retry: number) {
  const key = [period, month, area, cell || "", retry].join("|");
  const [s, set] = useState<{ key: string; v: PerfData | null; e: string }>({ key: "", v: null, e: "" });
  useEffect(() => {
    const ac = new AbortController();
    const q = new URLSearchParams({ period });
    if (month) q.set("month", month);
    if (area) q.set("area", area);
    if (cell) q.set("cell", cell);
    fetch("/api/home-cell/performance?" + q, { cache: "no-store", signal: ac.signal })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw Error(String(d.message || "Cell performance is unavailable. Try again."));
        if (!d.rankings || !d.totals || !Array.isArray(d.awards) || typeof d.title !== "string") throw Error("Cell performance is unavailable. Try again.");
        set({ key, v: d as PerfData, e: "" });
      })
      .catch((e) => !ac.signal.aborted && set({ key, v: null, e: e instanceof Error ? e.message : "Cell performance is unavailable." }));
    return () => ac.abort();
  }, [key, period, month, area, cell]);
  return { v: s.key === key ? s.v : null, e: s.key === key ? s.e : "" };
}

const I = {
  church: <path d="M12 3v4M10 5h4M6 21V11l6-4 6 4v10M10 21v-4a2 2 0 0 1 4 0v4M3 21h18" />,
  door: <><path d="M6 21V4h12v17M3 21h18M14 12v.5" /><path d="M9 8l3 2-3 2" /></>,
  home: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  invite: <><circle cx="9" cy="8" r="3.5" /><path d="M3 20a6 6 0 0 1 12 0M18 8v6M15 11h6" /></>,
  people: <><circle cx="9" cy="8" r="3.5" /><path d="M3 20a6 6 0 0 1 12 0M16 4a3.5 3.5 0 0 1 0 7M21 20a6 6 0 0 0-4-5.6" /></>,
  task: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M9 8h6M9 12h6M9 16h4" /></>,
  trophy: <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M10 17h4v3h-4z" />,
  wa: <path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z" />,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />,
  down: <path d="M4 14v6h16v-6M12 4v11M7 10l5 5 5-5" />,
  print: <path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z" />,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></>,
  back: <path d="M15 5l-7 7 7 7" />,
};
const Ico = ({ n, s = 20 }: { n: keyof typeof I; s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[n]}</svg>
);
const CAT_ICON: Record<Category, keyof typeof I> = { services: "church", evangelism: "door", cell: "home", invited: "invite", members: "people", ontime: "task" };
const CAT_TONE: Record<Category, string> = { services: "t-violet", evangelism: "t-amber", cell: "t-green", invited: "t-pink", members: "t-blue", ontime: "t-violet" };
const PERCENT: Category[] = ["services", "evangelism", "cell", "ontime"];
const ini = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join("") || "?";
const short = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const mon = (m: string) => new Date(m + "-15T12:00:00Z").toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
const monthsBack = (today: string, n = 6) =>
  Array.from({ length: n }, (_, i) => {
    const t = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - i, 1));
    return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
  });

function Medal({ n, big }: { n: number; big?: boolean }) {
  return <span className={"pf-medal" + (n <= 3 ? " m" + n : "") + (big ? " big" : "")} aria-label={"Position " + n}>{n}</span>;
}
function Bar({ v }: { v: number | null }) {
  const p = Math.round((v ?? 0) * 100);
  return <span className="pf-bar" aria-hidden="true"><i className={p >= 70 ? "hi" : p >= 50 ? "mid" : "lo"} style={{ width: p + "%" }} /></span>;
}
function Trend({ now, before, points }: { now: number | null; before: number | null; points?: boolean }) {
  if (now === null || before === null) return null;
  const d = points ? Math.round(now * 100) - Math.round(before * 100) : Math.round(now - before);
  if (!d) return <span className="pf-trend flat">same</span>;
  return <span className={"pf-trend " + (d > 0 ? "up" : "down")}>{d > 0 ? "↑" : "↓"} {Math.abs(d)}{points ? "%" : ""}</span>;
}
function Seg({ value, set }: { value: Period; set: (p: Period) => void }) {
  return (
    <div className="pf-seg" role="group" aria-label="Period">
      {(["month", "quarter", "year"] as Period[]).map((p) => (
        <button key={p} type="button" aria-pressed={value === p} onClick={() => set(p)}>{p[0].toUpperCase() + p.slice(1)}</button>
      ))}
    </div>
  );
}

export default function Performance({ leaderOf }: { leaderOf: (cellId: string) => Leader }) {
  const [period, setPeriod] = useState<Period>("month");
  // From the 1st to the 3rd the awards are for the month just ended.
  const [month, setMonth] = useState(() => {
    const t = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    if (Number(t.slice(8, 10)) > 3) return "";
    const p = new Date(Date.UTC(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 2, 1));
    return `${p.getUTCFullYear()}-${String(p.getUTCMonth() + 1).padStart(2, "0")}`;
  });
  const [area, setArea] = useState("");
  const [cat, setCat] = useState<Category>("services");
  const [view, setView] = useState<"overview" | "ranking" | "cell" | "awards">("overview");
  const [cell, setCell] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const r = usePerf(period, month, area, view === "cell" ? cell : null, retry);
  const top = () => window.scrollTo?.({ top: 0 });
  const open = (v: typeof view, c: string | null = null) => { setView(v); setCell(c); top(); };
  if (!r.v)
    return r.e ? (
      <div className="pf"><p className="pf-alert" role="alert">{r.e}</p><button type="button" className="pf-btn" onClick={() => setRetry((n) => n + 1)}>Try again</button></div>
    ) : <div className="pf"><p className="pf-muted" role="status">Working out cell performance…</p></div>;
  const d = r.v;
  const filters = (
    <div className="pf-filters">
      <Seg value={period} set={setPeriod} />
      <div className="pf-picks">
        <label className="pf-pick"><span className="sr">Month</span>
          <select value={month || d.month} onChange={(e) => setMonth(e.target.value)}>
            {monthsBack(d.today, 12).map((m) => <option key={m} value={m}>{period === "year" ? "To " : period === "quarter" ? "3 months to " : ""}{new Date(m + "-15T12:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</option>)}
          </select>
        </label>
        {d.areas.length > 1 && (
          <label className="pf-pick"><span className="sr">Area</span>
            <select value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="">All areas</option>
              {d.areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        )}
      </div>
    </div>
  );
  if (view === "cell" && d.scorecard) return <CellView d={d} s={d.scorecard} leader={leaderOf(d.scorecard.cell.id)} back={() => open("overview")} period={<Seg value={period} set={setPeriod} />} />;
  if (view === "awards") return <AwardsView d={d} back={() => open("overview")} filters={filters} />;
  const rk = d.rankings[cat];
  const ranking = (limit?: number) => (
    <>
      <div className="pf-chips" role="group" aria-label="What to rank by">
        {CATEGORIES.map((g) => <button key={g} type="button" aria-pressed={cat === g} onClick={() => setCat(g)}>{CATEGORY_LABEL[g]}</button>)}
      </div>
      {!rk.ranked.length && <p className="pf-muted">No cell has enough records for this yet.</p>}
      <div className="pf-table" role="table" aria-label={"Ranking by " + CATEGORY_LABEL[cat]}>
        <div className="pf-th" role="row"><span role="columnheader">No</span><span role="columnheader">Cell</span><span role="columnheader" className="pf-area">Area</span><span role="columnheader">{PERCENT.includes(cat) ? "%" : "Count"}</span><span role="columnheader" className="pf-came">{PERCENT.includes(cat) ? "Came" : ""}</span><span className="pf-barcol" /></div>
        {rk.ranked.map((x, i) => (
          <button key={x.id} type="button" role="row" className={"pf-tr" + (limit && i >= limit ? " pf-more" : "")} onClick={() => open("cell", x.id)}>
            <Medal n={x.rank} />
            <span className="pf-cell"><b>{x.name}</b><small>{x.area} · {x.members} members</small></span>
            <span className="pf-area">{x.area} · {x.members} members</span>
            <b className="pf-val">{x.label}</b>
            <span className="pf-came">{x.detail}</span>
            <span className="pf-barcol">{PERCENT.includes(cat) ? <Bar v={x.value} /> : null}</span>
          </button>
        ))}
      </div>
      {rk.notEnough.length > 0 && (
        <details className="pf-not">
          <summary><b>Not enough records · {rk.notEnough.length}</b></summary>
          <p>A cell needs at least {MIN_MEMBERS} members and 2 meetings or services recorded to be ranked.</p>
          <ul>{rk.notEnough.map((x) => <li key={x.id}><b>{x.name}</b> <span>{x.area} · {x.why}</span></li>)}</ul>
        </details>
      )}
    </>
  );
  if (view === "ranking")
    return (
      <div className="pf">
        <button type="button" className="pf-back" onClick={() => open("overview")}><Ico n="back" s={18} />Performance</button>
        {filters}
        <p className="pf-hint">{d.title} · ranked by % of members who came. If two cells tie, the bigger cell ranks higher.</p>
        <section className="pf-card">{ranking()}</section>
        <How />
      </div>
    );
  const t = d.totals, b = d.before;
  const first = d.awards.filter((a) => a.winners.length).slice(0, 2);
  return (
    <div className="pf">
      {filters}
      <p className="pf-sub">{d.title} · {d.cells} cells{d.areas.length > 1 && !area ? ` in ${d.areas.length} areas` : ""}</p>
      <div className="pf-tiles">
        <Tile icon="church" tone="t-violet" big={pct(t.services)} label="At church services · Sun, Tue, Thu" trend={<Trend now={t.services} before={b.services} points />} />
        <Tile icon="door" tone="t-amber" big={pct(t.evangelism)} label="At door-to-door evangelism" trend={<Trend now={t.evangelism} before={b.evangelism} points />} />
        <Tile icon="home" tone="t-green" big={pct(t.cell)} label="At Home Cell meetings" trend={<Trend now={t.cell} before={b.cell} points />} />
        <Tile icon="invite" tone="t-pink" big={String(t.invited)} label={`People invited · ${t.members} new member${t.members === 1 ? "" : "s"}`} trend={<Trend now={t.invited} before={b.invited} />} />
      </div>
      <p className="pf-hint">% of members who came. Arrows compare with the {d.period === "month" ? "month" : d.period === "quarter" ? "3 months" : "year"} before.</p>
      <div className="pf-main">
        <section className="pf-card pf-rank">
          <div className="pf-head"><h2>Ranking · {d.title}</h2>
            <a className="pf-btn ghost" href={`/api/home-cell/attendance-report?from=${d.from}&to=${d.to}&format=xlsx${area ? "&area=" + area : ""}`}><Ico n="down" s={18} />Download Excel</a>
          </div>
          {ranking(5)}
          <button type="button" className="pf-btn primary pf-phone" onClick={() => open("ranking")}>Full ranking</button>
        </section>
        <aside className="pf-side">
          <section className="pf-award">
            <span className="pf-award-ic"><Ico n="trophy" s={26} /></span>
            <small>{d.title.toUpperCase()} AWARDS</small>
            <h2>{first.length ? "The winners are ready" : "No winners yet"}</h2>
            <p>{first.length ? `${d.awards.filter((a) => a.winners.length).length + (d.faithful.length ? 1 : 0)} awards · check them, then share for the announcement` : "Winners appear once cells record attendance and reports."}</p>
            {first.map((a) => (
              <div key={a.category} className="pf-award-row"><Medal n={1} /><span><b>{a.winners[0].name}</b><small>{CATEGORY_LABEL[a.category]} · {a.winners[0].label}</small></span></div>
            ))}
            <button type="button" className="pf-award-go" onClick={() => open("awards")}><Ico n="trophy" s={18} />See all winners &amp; share</button>
          </section>
          {d.areaRanking.length > 1 && (
            <section className="pf-card">
              <h2 className="pf-h">Areas · church services</h2>
              {d.areaRanking.map((a) => <div key={a.id} className="pf-arow"><span><b>{a.name}</b><b>{pct(a.value)}</b></span><Bar v={a.value} /></div>)}
            </section>
          )}
        </aside>
      </div>
      <How />
    </div>
  );
}
function Tile({ icon, tone, big, label, trend }: { icon: keyof typeof I; tone: string; big: string; label: string; trend: React.ReactNode }) {
  return (
    <div className="pf-tile">
      <span className="pf-tile-top"><span className={"pf-ic " + tone}><Ico n={icon} s={19} /></span>{trend}</span>
      <b>{big}</b><small>{label}</small>
    </div>
  );
}
function How() {
  return (
    <details className="pf-how"><summary>How it is counted</summary><ul>{HOW_COUNTED.map((x) => <li key={x}>{x}</li>)}</ul></details>
  );
}

function Ring({ v }: { v: number | null }) {
  const C = 2 * Math.PI * 54, p = Math.max(0, Math.min(1, v ?? 0));
  return (
    <span className="pf-ring" role="img" aria-label={pct(v) + " of members at church services"}>
      <svg width="120" height="120" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" className="trk" strokeWidth="12" fill="none" />{p > 0 && <circle cx="60" cy="60" r="54" stroke="#5B4CF0" strokeWidth="12" fill="none" strokeLinecap="round" strokeDasharray={`${(C * p).toFixed(1)} ${C.toFixed(1)}`} transform="rotate(-90 60 60)" />}</svg>
      <span><b>{pct(v)}</b><small>at church</small></span>
    </span>
  );
}
function Chart({ months }: { months: { month: string; value: number | null }[] }) {
  const vals = months.map((m) => m.value).filter((x): x is number => x !== null);
  if (vals.length < 2) return <p className="pf-muted">Not enough months recorded for a trend yet.</p>;
  const X = (i: number) => 24 + i * 58, Y = (v: number) => 130 - v * 110;
  const pts = months.map((m, i) => (m.value === null ? null : [X(i), Y(m.value)] as const)).filter(Boolean) as (readonly [number, number])[];
  const line = "M" + pts.map((p) => p[0].toFixed(0) + "," + p[1].toFixed(0)).join(" L");
  const last = months[months.length - 1];
  return (
    <svg className="pf-chart" viewBox="0 0 340 160" role="img" aria-label={"Church services: " + months.map((m) => mon(m.month) + " " + pct(m.value)).join(", ")}>
      {[0.25, 0.5, 0.75, 1].map((g) => <g key={g}><line x1="18" x2="336" y1={Y(g)} y2={Y(g)} className="grid" /><text x="0" y={Y(g) + 4} className="ax">{g * 100}</text></g>)}
      <path d={line + ` L${pts[pts.length - 1][0]},130 L${pts[0][0]},130 Z`} className="area" />
      <path d={line} className="ln" />
      {last.value !== null && <><circle cx={X(5)} cy={Y(last.value)} r="6" className="dot" /><text x={X(5)} y={Y(last.value) - 12} textAnchor="end" className="tip">{pct(last.value)}</text></>}
      {months.map((m, i) => <text key={m.month} x={X(i)} y="152" textAnchor="middle" className={"ax" + (i === 5 ? " on" : "")}>{mon(m.month)}</text>)}
    </svg>
  );
}
function CellView({ d, s, leader, back, period }: { d: PerfData; s: Scorecard; leader: Leader; back: () => void; period: React.ReactNode }) {
  const c = s.cell;
  const slip = s.grid.filter((g) => g.slipping);
  const nm = (x: string) => x.split(" ")[0];
  const msg = slip.length
    ? `Hello ${leader ? nm(leader.name) : ""}, ${slip.map((x) => nm(x.name)).join(" and ")} ${slip.length === 1 ? "hasn't" : "haven't"} been at Sunday service for 3 weeks or more. Please check on them this week. Thank you.`
    : "";
  const sc = (g: Category) => c.scores[g];
  const rows: { g: Category; label: string; v: string; sub: string }[] = [
    { g: "cell", label: "Home Cell meetings", v: pct(sc("cell").value), sub: `${sc("cell").came} of ${sc("cell").possible} possible` },
    { g: "evangelism", label: "Door-to-door evangelism", v: pct(sc("evangelism").value), sub: `${sc("evangelism").came} of ${sc("evangelism").possible} possible` },
    { g: "invited", label: "People invited", v: String(sc("invited").count || 0), sub: `${sc("members").count || 0} new member${sc("members").count === 1 ? "" : "s"} placed` },
    { g: "ontime", label: "Reports on time", v: `${sc("ontime").came} of ${sc("ontime").possible}`, sub: "Sent by the Monday after the meeting" },
  ];
  const pcts = (["services", "evangelism", "cell"] as Category[]).filter((g) => sc(g).value !== null);
  const sorted = pcts.sort((a, b) => (sc(b).value ?? 0) - (sc(a).value ?? 0));
  const differ = sorted.length > 1 && (sc(sorted[0]).value ?? 0) - (sc(sorted[sorted.length - 1]).value ?? 0) >= 0.05;
  const best = differ ? sorted[0] : null;
  const worst = differ ? sorted[sorted.length - 1] : null;
  return (
    <div className="pf">
      <div className="pf-bar-top"><button type="button" className="pf-back" onClick={back}><Ico n="back" s={18} />Ranking</button>{period}</div>
      <section className="pf-hero">
        <span className="pf-hero-av">{ini(c.name)}</span>
        <div className="pf-hero-t">
          <h2>{c.name}</h2>
          <p>{leader?.name ? leader.name + " · " : ""}{c.area} · {c.members} members · {d.title}</p>
          <div className="pf-ranks">
            {(["services", "cell", "invited", "evangelism"] as Category[]).map((g) => s.ranks[g] ? <span key={g} className={s.ranks[g] === 1 ? "gold" : ""}>#{s.ranks[g]} {CATEGORY_LABEL[g].toUpperCase()}</span> : null)}
          </div>
        </div>
        {leader?.phone && (
          <div className="pf-hero-act">
            <a href={"tel:" + leader.phone} aria-label={"Call " + leader.name}><Ico n="phone" s={18} /><span>Call {nm(leader.name)}</span></a>
            <a className="wa" href={waShare("", leader.phone)} target="_blank" rel="noreferrer" aria-label={"WhatsApp " + leader.name}><Ico n="wa" s={18} /><span>WhatsApp</span></a>
          </div>
        )}
      </section>
      <div className="pf-three">
        <div className="pf-col">
          <section className="pf-card">
            <div className="pf-ringrow"><Ring v={sc("services").value} />
              <div className="pf-split">{(["sunday", "tuesday", "thursday"] as const).map((k) => <div key={k}><span><span>{k[0].toUpperCase() + k.slice(1)}</span><b>{pct(c.split[k])}</b></span><Bar v={c.split[k]} /></div>)}</div>
            </div>
            <p className="pf-muted">{sc("services").came} of {sc("services").possible} possible visits</p>
          </section>
          <section className="pf-card"><h2 className="pf-h">Church services · 6 months</h2><Chart months={s.months} /></section>
        </div>
        <section className="pf-card">
          <h2 className="pf-h">At a glance</h2>
          {rows.map((x) => (
            <div key={x.g} className="pf-glance">
              <span className={"pf-ic " + CAT_TONE[x.g]}><Ico n={CAT_ICON[x.g]} s={18} /></span>
              <span className="pf-glance-t"><span><b>{x.label}</b><b>{x.v}</b></span>
                <span><small>{s.ranks[x.g] ? `#${s.ranks[x.g]} of ${s.of}` : "Not ranked"} · {x.sub}</small>{x.g === best && <em className="ok">STRONGEST</em>}{x.g === worst && <em className="warn">NEEDS WORK</em>}</span>
              </span>
            </div>
          ))}
        </section>
        <section className="pf-card">
          <div className="pf-head"><h2 className="pf-h">Who came · last {s.weeks.length} Sundays</h2>{slip.length > 0 && <em className="pf-tag warn">{slip.length} SLIPPING</em>}</div>
          {!s.weeks.length ? <p className="pf-muted">No Sunday services recorded yet.</p> : (
            <div className="pf-grid" style={{ ["--n" as string]: s.weeks.length }}>
              <span />{s.weeks.map((w) => <span key={w} className="wk">{short(w)}</span>)}
              {s.grid.map((g) => (
                <div key={g.id} className="pf-grow" style={{ display: "contents" }}>
                  <span className={"nm" + (g.slipping ? " slip" : "")}>{g.name}</span>
                  {g.row.map((x, i) => <i key={i} className={x ? "on" : ""} aria-label={`${g.name}, ${short(s.weeks[i])}: ${x ? "came" : "not marked as came"}`} />)}
                </div>
              ))}
            </div>
          )}
          <p className="pf-legend"><span><i className="on" />Came</span><span><i />Missed or not marked</span></p>
          {slip.length > 0 && leader?.phone && (
            <a className="pf-btn wa" href={waShare(msg, leader.phone)} target="_blank" rel="noreferrer"><Ico n="wa" s={18} />Tell {nm(leader.name)} about {slip.map((x) => nm(x.name)).join(" and ")}</a>
          )}
        </section>
      </div>
    </div>
  );
}
function AwardsView({ d, back, filters }: { d: PerfData; back: () => void; filters: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const text = announcement(d.title, d.awards.map((a) => ({ title: a.title, winners: a.winners })), d.faithful.slice(0, 6).map((p) => p.name));
  const shown = d.faithful.slice(0, 6);
  return (
    <div className="pf pf-print">
      <button type="button" className="pf-back pf-noprint" onClick={back}><Ico n="back" s={18} />Performance</button>
      <div className="pf-noprint">{filters}</div>
      <h2 className="pf-print-title">Home Cell Awards · {d.title}</h2>
      <p className="pf-hint pf-noprint">Worked out from attendance and reports. Check them before the announcement. A cell needs {MIN_MEMBERS}+ members and 2+ meetings recorded to win.</p>
      <div className="pf-awmain">
        <div className="pf-col">
          <div className="pf-awgrid">
            {d.awards.map((a) => (
              <section key={a.category} className="pf-card pf-aw">
                <div className="pf-aw-h"><span className={"pf-ic " + CAT_TONE[a.category]}><Ico n={CAT_ICON[a.category]} s={20} /></span><span><b>{a.title}</b><small>{a.rule}</small></span></div>
                {!a.winners.length && <p className="pf-muted">No cell qualifies yet.</p>}
                {a.winners.map((w, i) => i === 0 ? (
                  <div key={w.id} className="pf-win"><Medal n={w.rank} big /><span><b>{w.name}</b><small>{w.area} · {w.members} members</small></span><b className="v">{w.label}</b></div>
                ) : (
                  <div key={w.id} className="pf-ru"><Medal n={w.rank} /><span><b>{w.name}</b><small>{w.area} · {w.members} members</small></span><b>{w.label}</b></div>
                ))}
              </section>
            ))}
          </div>
          <section className="pf-card">
            <div className="pf-aw-h"><span className="pf-ic t-blue"><Ico n="people" s={20} /></span><span><b>Most faithful members</b><small>Came to every cell meeting and service</small></span>{d.faithful.length > 0 && <em className="pf-tag ok">{d.faithful.length} {d.faithful.length === 1 ? "PERSON" : "PEOPLE"}</em>}</div>
            {!d.faithful.length && <p className="pf-muted">Nobody has a full record yet (at least 4 sessions).</p>}
            <div className="pf-people">{shown.map((p) => <div key={p.id}><span className="pf-av">{ini(p.name)}</span><span><b>{p.name}</b><small>{p.cell} · {p.came} of {p.possible}</small></span></div>)}</div>
            {d.faithful.length > shown.length && <p className="pf-muted">And {d.faithful.length - shown.length} more.</p>}
          </section>
        </div>
        <section className="pf-card pf-share pf-noprint">
          <h2 className="pf-h">The announcement</h2>
          <div className="pf-bubble-wrap"><div className="pf-bubble">{text.replace(/\*/g, "")}</div></div>
          <a className="pf-btn wa" href={waShare(text)} target="_blank" rel="noreferrer"><Ico n="wa" s={18} />Share on WhatsApp</a>
          <button type="button" className="pf-btn ghost" onClick={() => window.print()}><Ico n="print" s={18} />Print or save as PDF</button>
          <button type="button" className="pf-btn ghost" onClick={() => { void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => setCopied(false)); }}><Ico n="copy" s={18} />{copied ? "Copied" : "Copy the text"}</button>
        </section>
      </div>
    </div>
  );
}
