"use client";
import {LinkWorker} from "../reconciliation/WorkerLinks";
import ScreenTheme from "@/components/ScreenTheme";
import { useCallback, useEffect, useState } from "react";
import "./care-v417.css";

// v4.17 — care teams for the Follow Through Coordinator (migration 044).
// Team membership is a label for planning and assignment; it never grants extra access on its own.
type Worker = {
  id: string;
  name: string;
  role: string;
  teams: { team: "visitation" | "follow_through"; available: boolean; since: string }[];
  visitors: number;
  new_members: number;
  converts: number;
  overdue: number;
};
type Data = {
  workers: Worker[];
  unassigned: { visitors: number; new_members: number; converts: number };
  history: { name: string; team: string; added_at: string; ended_at: string | null; available: boolean; by: string | null }[];
};
const TEAM: Record<string, string> = { visitation: "Visitation", follow_through: "Follow Through" };
const day = (v: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" }).format(new Date(v));

export default function CareTeams() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [filter, setFilter] = useState<"all" | "visitation" | "follow_through" | "away">("all");
  const load = useCallback(async () => {
    const r = await fetch("/api/journey/teams", { cache: "no-store" });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) return setErr(x.message || "Teams unavailable.");
    setErr("");
    setD(x);
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function write(action: string, data: Record<string, unknown>, done: string) {
    setBusy(String(data.userId) + action + data.team);
    setErr("");
    setMsg("");
    try {
      const r = await fetch("/api/journey/teams", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, data }) });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(x.message || "Not saved.");
      await load();
      setMsg(done);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Not saved.");
    } finally {
      setBusy("");
    }
  }
  const shown = (d?.workers || []).filter((w) =>
    filter === "all" ? true : filter === "away" ? w.teams.some((t) => !t.available) : w.teams.some((t) => t.team === filter),
  );
  return (
    <main className="cv-app">
      <div className="cv-wrap">
        <div>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><a className="cv-back" href="/followups">← Follow Through</a><ScreenTheme /></div>
          <h1 className="cv-title">Care teams</h1>
          <p className="cv-sub">Visitation cares for visitors. Follow Through Friends care for new members (IHF) and, as counsellors, recent converts. One person can be on both teams.</p>
        </div>
        <div aria-live="polite">{msg && <p className="cv-ok">{msg}</p>}</div>
        {err && <p className="cv-alert" role="alert">{err}</p>}
        {d && (
          <section className="cv-card" aria-label="Nobody assigned yet">
            <h2>Waiting for someone to care for them</h2>
            <div className="cv-row">
              <a className="cv-btn" href="/today?view=visitors&filter=unassigned">Visitors: {d.unassigned.visitors}</a>
              <a className="cv-btn" href="/today?view=ihf&filter=unassigned">New members: {d.unassigned.new_members}</a>
              <a className="cv-btn" href="/today?view=converts&filter=unassigned">Recent converts: {d.unassigned.converts}</a>
            </div>
            <p className="cv-muted">Assign or reassign from each list. No reason is needed; every change is recorded with who did it and when.</p>
          </section>
        )}
        <div className="cv-tabs" role="tablist" aria-label="Show">
          {([["all", "Everyone"], ["visitation", "Visitation"], ["follow_through", "Follow Through"], ["away", "Away"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}>{l}</button>
          ))}
        </div>
        {!d && !err && <p className="cv-empty">Loading…</p>}
        <ul className="cv-list">
          {shown.map((w) => (
            <li key={w.id} className="cv-card">
              <div className="cv-row" style={{ justifyContent: "space-between" }}>
                <h3>{w.name}</h3>
                <LinkWorker scope="care" worker={w.id} onSaved={()=>void load()}/>
                {w.overdue > 0 && <span className="cv-chip overdue">{w.overdue} overdue</span>}
              </div>
              <p className="cv-muted">Caring for {w.visitors} visitor(s), {w.new_members} new member(s), {w.converts} recent convert(s).</p>
              {(["visitation", "follow_through"] as const).map((team) => {
                const t = w.teams.find((x) => x.team === team);
                return (
                  <div key={team} className="cv-row" style={{ justifyContent: "space-between" }}>
                    <span>
                      <strong>{TEAM[team]}</strong>{" "}
                      {t ? <span className={"cv-chip " + (t.available ? "ok" : "warn")}>{t.available ? "Available" : "Away"}</span> : <span className="cv-muted">Not on this team</span>}
                    </span>
                    <span className="cv-row">
                      {t ? (
                        <>
                          <button className="cv-btn" disabled={!!busy} onClick={() => write("availability", { userId: w.id, team, available: !t.available }, `${w.name} marked ${t.available ? "away" : "available"} for ${TEAM[team]}.`)}>
                            {t.available ? "Mark away" : "Mark available"}
                          </button>
                          <button className="cv-btn danger" disabled={!!busy} onClick={() => write("end", { userId: w.id, team }, `${w.name} removed from ${TEAM[team]}. Their history is kept.`)}>
                            Remove
                          </button>
                        </>
                      ) : (
                        <button className="cv-btn" disabled={!!busy} onClick={() => write("add", { userId: w.id, team }, `${w.name} added to ${TEAM[team]}.`)}>
                          Add to {TEAM[team]}
                        </button>
                      )}
                    </span>
                  </div>
                );
              })}
            </li>
          ))}
        </ul>
        <p className="cv-muted">New Friend or Visitation accounts are created in Follow Through → Friends &amp; accounts, then added to a team here.</p>
        {!!d?.history.length && (
          <section className="cv-card">
            <h2>Team changes</h2>
            <ul className="cv-history">
              {d.history.slice(0, 30).map((h, i) => (
                <li key={i}>
                  <strong>{h.name} · {TEAM[h.team]}</strong>
                  <small>{h.ended_at ? "Removed " + day(h.ended_at) : "Added " + day(h.added_at)}{h.by ? " by " + h.by : ""}{!h.ended_at && !h.available ? " · away" : ""}</small>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
