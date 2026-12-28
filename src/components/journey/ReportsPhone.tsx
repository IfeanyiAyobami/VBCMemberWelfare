"use client";
/* v4.22: Follow Through Reports on phones, built to the approved board design
 * (FTReports / FTReportsDark / FTReportsMore). Desktop keeps the full table view. */
import { useState } from "react";
import type { JourneyReport } from "@/lib/journey/model";
import "./reports-phone.css";

type Kind = "month" | "quarter" | "year" | "custom";
export type ReportControls = {
  kind: string;
  setKind: (k: string) => void;
  period: string;
  setPeriod: (v: string) => void;
  quarter: string;
  setQuarter: (v: string) => void;
  reportYear: string;
  setReportYear: (v: string) => void;
  from: string;
  setFrom: (v: string) => void;
  to: string;
  setTo: (v: string) => void;
  worker: string;
  setWorker: (v: string) => void;
  today: string;
  year: number;
  team: { id: string; name: string }[] | null;
  apply: () => void;
};

const ICON: Record<string, string> = {
  upload: "M12 16V4m0 0l-5 5m5-5l5 5M5 20h14",
  cal: "M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1z",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2",
  people: "M16 19v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1m13-8a3 3 0 100-6m5 14v-1a4 4 0 00-3-3.9M9.5 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7z",
  next: "M9 6l6 6-6 6",
  up: "M7 14l5-5 5 5",
  down: "M7 10l5 5 5-5",
  out: "M8 16L16 8M9 8h7v7",
};
const Ico = ({ n, s = 18 }: { n: string; s?: number }) => (
  <svg aria-hidden="true" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={n === "up" || n === "down" ? 2.4 : 1.8} strokeLinecap="round" strokeLinejoin="round">
    <path d={ICON[n]} />
  </svg>
);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const pct = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) : 0);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dshort = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z"));
const dlong = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z"));
function rangeText(from: string, to: string) {
  const a = dshort(from), b = dshort(to);
  return from.slice(5, 7) === to.slice(5, 7) && from.slice(0, 4) === to.slice(0, 4)
    ? `${Number(from.slice(8))}–${b}`
    : `${a} – ${b}`;
}

function Trend({ now, before, goodWhenUp = true, suffix = "" }: { now: number; before: number | null; goodWhenUp?: boolean; suffix?: string }) {
  if (before === null) return null;
  const d = now - before;
  if (!d) return <span className="rp-trend rp-flat">same</span>;
  const good = goodWhenUp ? d > 0 : d < 0;
  return (
    <span className={"rp-trend " + (good ? "rp-good" : "rp-bad")}>
      <Ico n={d > 0 ? "up" : "down"} s={13} />
      {(d > 0 ? "+" : "") + d + suffix}
    </span>
  );
}
const ini = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase() || "?";

export default function ReportsPhone({
  data,
  prev,
  loading,
  error,
  downloading,
  onDownload,
  onPerson,
  onPage,
  page,
  c,
  definitions,
}: {
  data: JourneyReport | null;
  prev: JourneyReport | null;
  loading: boolean;
  error: string;
  downloading: boolean;
  onDownload: () => void;
  onPerson: (id: string) => void;
  onPage: (n: number) => void;
  page: number;
  c: ReportControls;
  definitions: Record<string, string>;
}) {
  const [allFigures, setAllFigures] = useState(false);
  const [allFriends, setAllFriends] = useState(false);
  const s = data?.scoreboard || {};
  const p = prev?.scoreboard || null;
  const g = (k: string) => num(s[k]);
  const gp = (k: string) => (p ? num(p[k]) : null);
  const newV = g("new_visitors");
  const reached = pct(g("first_contact_within_48h"), newV);
  const reachedBefore = p ? pct(num(p.first_contact_within_48h), num(p.new_visitors)) : null;
  const conv = num(s.conversion_rate);
  const convBefore = p ? num(p.conversion_rate) : null;
  const title =
    c.kind === "month"
      ? `${MONTHS[Number(c.period.slice(5, 7)) - 1]} ${c.period.slice(0, 4)}`
      : c.kind === "quarter"
        ? `Quarter ${c.quarter} · ${c.reportYear}`
        : c.kind === "year"
          ? c.reportYear
          : data
            ? `${dshort(data.from)} – ${dlong(data.to)}`
            : "Custom period";
  const friendName = c.worker ? c.team?.find((t) => t.id === c.worker)?.name || "One Friend" : "All Friends";
  const funnel = [
    { label: "Contacted", n: Math.min(g("visitors_contacted"), newV), col: "#5B4CF0" },
    { label: "Interested", n: Math.min(g("interested_now"), newV), col: "#E08A00" },
    { label: "Joined", n: Math.min(g("visitor_cohort_joiners"), newV), col: "#18AC90" },
  ];
  const where = [
    { label: "Continuing care", n: g("continuing_care_now"), col: "#5B4CF0" },
    { label: "CFC enrolled", n: g("cfc_enrolled_now"), col: "#2F6FD6" },
    { label: "Home Cell", n: g("home_cell_assignment_now"), col: "#18AC90" },
    { label: "Ministry", n: g("ministry_involvement_now"), col: "#E08A00" },
    { label: "Awaiting a Friend", n: g("awaiting_assignment_now"), col: "#D7261E" },
  ];
  const whereTotal = where.reduce((a, b) => a + b.n, 0);
  const R = 62, C = 2 * Math.PI * R;
  let at = 0;
  const attention = [
    { lvl: "URGENT", cls: "u", area: "Overdue Follow Through", act: "Contact today", n: g("overdue_followups_now") },
    { lvl: "HIGH", cls: "h", area: "Awaiting a Friend", act: "Assign a Friend", n: g("awaiting_assignment_now") },
    { lvl: "MEDIUM", cls: "m", area: "Unknown first visit", act: "Check the guest card", n: g("unknown_first_visit") },
    { lvl: "LOW", cls: "l", area: "Unknown intake source", act: "Add the source", n: g("unknown_intake_source") },
  ];
  const tiles = [
    ["cfc_enrolments_in_period", "CFC enrolments in period"],
    ["certificate_awards_in_period", "Certificates awarded"],
    ["direct_joiners", "Direct joiners"],
    ["interested_now", "Interested in joining"],
    ["home_cell_members_by_period_end", "Home Cell members"],
    ["ministry_members_by_period_end", "Ministry members"],
  ];
  const friends = (data?.friend_summary || []).map((r) => ({
    name: String(r.friend ?? "Not assigned"),
    people: num(r.people),
    conv: num(r.conversations),
    over: num(r.overdue_now),
    joined: num(r.joined_by_period_end),
  }));
  const shownFriends = allFriends ? friends : friends.slice(0, 2);
  const seg: [Kind, string][] = [
    ["month", "Month"],
    ["quarter", "Quarter"],
    ["year", "Year"],
    ["custom", "Custom"],
  ];
  return (
    <div className="rp">
      <section className="rp-hero" aria-label="Report summary">
        <span className="rp-hero-sq a" aria-hidden="true" />
        <span className="rp-hero-sq b" aria-hidden="true" />
        <div className="rp-eyebrow">FOLLOW THROUGH REPORT</div>
        <div className="rp-hero-title">{title}</div>
        <div className="rp-hero-sub">
          {data ? rangeText(data.from, data.to) : "…"} · {friendName}
        </div>
        <div className="rp-hero-figs">
          <div>
            <small>New visitors</small>
            <b>{newV}</b>
            <Trend now={newV} before={gp("new_visitors")} />
          </div>
          <div>
            <small>Joined</small>
            <b>{g("official_joiners")}</b>
            <Trend now={g("official_joiners")} before={gp("official_joiners")} />
          </div>
          <div>
            <small>Overdue now</small>
            <b>{g("overdue_followups_now")}</b>
            {g("overdue_followups_now") > 0 ? <span className="rp-act">ACT TODAY</span> : <span className="rp-trend rp-good">CLEAR</span>}
          </div>
        </div>
        <button type="button" className="rp-download" disabled={!data || downloading || loading} onClick={onDownload}>
          <Ico n="upload" />
          {downloading ? "Preparing…" : "Download Excel"}
        </button>
      </section>

      <div className="rp-seg" role="group" aria-label="Report period">
        {seg.map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={c.kind === k}
            className={c.kind === k ? "on" : ""}
            onClick={() => c.setKind(k)}
          >
            {label}
          </button>
        ))}
      </div>
      <form
        className="rp-pills"
        onSubmit={(e) => {
          e.preventDefault();
          c.apply();
        }}
      >
        {c.kind === "month" && (
          <label className="rp-pill">
            <span className="rp-sr">Month</span>
            <input type="month" required max={c.today.slice(0, 7)} value={c.period} onChange={(e) => c.setPeriod(e.target.value)} />
            <Ico n="cal" />
          </label>
        )}
        {(c.kind === "quarter" || c.kind === "year") && (
          <label className="rp-pill">
            <span className="rp-sr">Year</span>
            <select value={c.reportYear} onChange={(e) => c.setReportYear(e.target.value)}>
              {Array.from({ length: 6 }, (_, i) => String(c.year - i)).map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
            <Ico n="down" />
          </label>
        )}
        {c.kind === "quarter" && (
          <label className="rp-pill">
            <span className="rp-sr">Quarter</span>
            <select value={c.quarter} onChange={(e) => c.setQuarter(e.target.value)}>
              {[1, 2, 3, 4].map((q) => (
                <option key={q} value={q}>
                  Quarter {q}
                </option>
              ))}
            </select>
            <Ico n="down" />
          </label>
        )}
        {c.kind === "custom" && (
          <>
            <label className="rp-pill">
              <span className="rp-sr">From</span>
              <input type="date" required max={c.to} value={c.from} onChange={(e) => c.setFrom(e.target.value)} />
              <Ico n="cal" />
            </label>
            <label className="rp-pill">
              <span className="rp-sr">To</span>
              <input type="date" required max={c.today} value={c.to} onChange={(e) => c.setTo(e.target.value)} />
              <Ico n="cal" />
            </label>
          </>
        )}
        {c.team && (
          <label className="rp-pill">
            <span className="rp-sr">Friend</span>
            <select value={c.worker} onChange={(e) => c.setWorker(e.target.value)}>
              <option value="">All Friends</option>
              {c.team.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <Ico n="down" />
          </label>
        )}
        {c.kind === "custom" && (
          <button type="submit" className="rp-apply" disabled={loading}>
            {loading ? "Loading…" : "Show"}
          </button>
        )}
      </form>
      {error && (
        <p className="rp-error" role="alert">
          {error}
        </p>
      )}

      {data && (
        <>
          <div className="rp-kpis">
            <div className="rp-card rp-kpi">
              <div className="rp-kpi-h">
                <span className="rp-ic v">
                  <Ico n="phone" />
                </span>
                <span>Reached within 48h</span>
              </div>
              <b>{reached}%</b>
              <div className="rp-kpi-f">
                <Trend now={reached} before={reachedBefore} suffix="%" />
                {reachedBefore !== null && <small>from last period</small>}
              </div>
            </div>
            <div className="rp-card rp-kpi">
              <div className="rp-kpi-h">
                <span className="rp-ic g">
                  <Ico n="people" />
                </span>
                <span>Visitor conversion</span>
              </div>
              <b>{conv}%</b>
              <div className="rp-kpi-f">
                <Trend now={conv} before={convBefore} suffix="%" />
                {convBefore !== null && <small>from last period</small>}
              </div>
            </div>
          </div>

          <section className="rp-card rp-pad">
            <div className="rp-card-h">
              <h2>New visitors this period</h2>
            </div>
            {newV ? (
              <>
                <div className="rp-funnel-cap">
                  {funnel.map((f) => (
                    <div key={f.label} style={{ flex: Math.max(pct(f.n, newV), 24) }}>
                      <b>{pct(f.n, newV)}%</b>
                      <small>{f.label}</small>
                      <span>
                        {f.n} of {newV}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="rp-funnel-bar" aria-hidden="true">
                  {funnel.some((f) => f.n > 0) ? (
                    funnel.map((f) =>
                      f.n > 0 ? <span key={f.label} style={{ flex: pct(f.n, newV), ["--c" as string]: f.col }} /> : null,
                    )
                  ) : (
                    <span className="rp-funnel-empty" />
                  )}
                </div>
                <p className="rp-note">
                  Visitor cohort conversion: <b>{conv}%</b>
                  {g("unknown_first_visit") ? ` · ${g("unknown_first_visit")} with unknown first visit` : ""}
                </p>
              </>
            ) : (
              <p className="rp-note">No new visitors in this period.</p>
            )}
          </section>

          <section className="rp-card rp-pad">
            <div className="rp-card-h">
              <h2>Where people are now</h2>
            </div>
            <div className="rp-donut-row">
              <span className="rp-donut">
                <svg width="160" height="160" viewBox="0 0 160 160" aria-hidden="true">
                  <circle cx="80" cy="80" r={R} fill="none" className="rp-ring" strokeWidth="16" />
                  {whereTotal > 0 &&
                    where.map((w) => {
                      const L = (C * w.n) / whereTotal;
                      const el = w.n ? (
                        <circle
                          key={w.label}
                          cx="80"
                          cy="80"
                          r={R}
                          fill="none"
                          stroke={w.col}
                          strokeWidth="16"
                          strokeDasharray={`${Math.max(L - 4, 1).toFixed(1)} ${C.toFixed(1)}`}
                          strokeDashoffset={(-at).toFixed(1)}
                          transform="rotate(-90 80 80)"
                        />
                      ) : null;
                      at += L;
                      return el;
                    })}
                </svg>
                <b>
                  Right
                  <br />
                  now
                </b>
              </span>
              <div className="rp-legend">
                {where.map((w) => (
                  <div key={w.label}>
                    <i style={{ background: w.col }} />
                    <span>{w.label}</span>
                    <b>{w.n}</b>
                  </div>
                ))}
              </div>
            </div>
            <p className="rp-note">One person can be counted in more than one group.</p>
          </section>

          <section className="rp-card rp-attn">
            <h2>Needs attention</h2>
            {attention.map((a) => (
              <div key={a.lvl} className="rp-prio">
                <span className={"rp-lvl " + a.cls}>{a.lvl}</span>
                <span>
                  <b>{a.area}</b>
                  <small>{a.act}</small>
                </span>
                <strong>{a.n}</strong>
              </div>
            ))}
          </section>

          <section className="rp-card rp-pad">
            <div className="rp-card-h">
              <h2>All report figures</h2>
              <small>{rangeText(data.from, data.to)}</small>
            </div>
            <div className="rp-tiles">
              {tiles.map(([k, label]) => (
                <button type="button" key={k} className="rp-tile" onClick={() => setAllFigures(true)}>
                  <span className="rp-tile-go" aria-hidden="true">
                    <Ico n="out" s={16} />
                  </span>
                  <b>{s[k] == null ? "—" : g(k)}</b>
                  <small>{label}</small>
                </button>
              ))}
            </div>
            {allFigures && (
              <dl className="rp-all">
                {Object.entries(s).map(([k, v]) => (
                  <div key={k}>
                    <dt>{definitions[k] || k.replaceAll("_", " ")}</dt>
                    <dd>{v == null ? "—" : k === "conversion_rate" ? v + "%" : v}</dd>
                  </div>
                ))}
              </dl>
            )}
            <button type="button" className="rp-link" onClick={() => setAllFigures(!allFigures)}>
              {allFigures ? "Hide the full list" : "Show every figure"}
            </button>
          </section>

          {friends.length > 0 && (
            <>
              <div className="rp-sechead">
                <h2>Friends analysis</h2>
                {friends.length > 2 && (
                  <button type="button" className="rp-seeall" onClick={() => setAllFriends(!allFriends)}>
                    {allFriends ? "Show fewer" : "See all"}
                    <Ico n="next" s={14} />
                  </button>
                )}
              </div>
              {shownFriends.map((f, i) => (
                <section className="rp-card rp-friend" key={f.name + i}>
                  <div className="rp-row">
                    <span className={"rp-av a" + (i % 5)}>{ini(f.name)}</span>
                    <span className="rp-grow">
                      <b>{f.name}</b>
                      <small>Follow Through Friend</small>
                    </span>
                    {f.over ? <span className="rp-tag red">OVERDUE {f.over}</span> : <span className="rp-tag green">ON TRACK</span>}
                  </div>
                  <div className="rp-grid3">
                    <div>
                      <small>People</small>
                      <b>{f.people}</b>
                    </div>
                    <div>
                      <small>Conversations</small>
                      <b>{f.conv}</b>
                    </div>
                    <div>
                      <small>Overdue</small>
                      <b className={f.over ? "red" : ""}>{f.over}</b>
                    </div>
                  </div>
                  <div className="rp-joined">
                    <small>Joined by period end</small>
                    <b>
                      {f.joined} of {f.people}
                    </b>
                  </div>
                  <span className="rp-track">
                    <span style={{ width: pct(f.joined, f.people) + "%" }} />
                  </span>
                </section>
              ))}
            </>
          )}

          <div className="rp-sechead">
            <h2>People in this period</h2>
            <small>
              {data.total} {data.total === 1 ? "person" : "people"}
            </small>
          </div>
          {data.rows.map((r, i) => {
            const joined = r.joined_by_period_end ? dlong(String(r.joined_by_period_end)) : r.legacy_member ? "Date unknown" : "Not yet";
            const archived = !!r.archived_at;
            return (
              <button
                type="button"
                className="rp-card rp-person"
                key={String(r.member_id) || i}
                disabled={archived}
                onClick={() => onPerson(String(r.member_id))}
              >
                <span className="rp-row">
                  <span className={"rp-av a" + (i % 5)}>{ini(String(r.name))}</span>
                  <b className="rp-grow">{String(r.name)}</b>
                  {archived ? (
                    <span className="rp-tag grey">ARCHIVED</span>
                  ) : r.joined_by_period_end || r.legacy_member ? (
                    <span className="rp-tag green">JOINED</span>
                  ) : (
                    <span className="rp-tag violet">IN CARE</span>
                  )}
                </span>
                <span className="rp-grid2">
                  <span>
                    <small>Came through</small>
                    <b>{String(r.registration_source || "Not recorded").replaceAll("_", " ").replace(/^./, (x) => x.toUpperCase())}</b>
                  </span>
                  <span>
                    <small>Joined</small>
                    <b>{joined}</b>
                  </span>
                </span>
              </button>
            );
          })}
          {!data.rows.length && <p className="rp-note">No accessible people match this period.</p>}
          {data.total > 30 && (
            <div className="rp-pager">
              <button type="button" disabled={!page || loading} onClick={() => onPage(page - 1)}>
                Previous
              </button>
              <span>
                {page * 30 + 1}–{Math.min((page + 1) * 30, data.total)} of {data.total}
              </span>
              <button type="button" disabled={(page + 1) * 30 >= data.total || loading} onClick={() => onPage(page + 1)}>
                Next
              </button>
            </div>
          )}
          <details className="rp-card rp-how">
            <summary>
              How these figures are calculated
              <Ico n="next" />
            </summary>
            {Object.entries(data.definitions).map(([k, v]) => (
              <p key={k}>{v}</p>
            ))}
          </details>
        </>
      )}
      {!data && loading && <p className="rp-note" role="status">Preparing the report…</p>}
    </div>
  );
}
