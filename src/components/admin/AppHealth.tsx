"use client";
import { useEffect, useState } from "react";
import ScreenTheme from "../ScreenTheme";
import "../reconciliation/links.css";
import "./admin.css";

type Row = {
  kind: string;
  message: string;
  page: string;
  version: string;
  browser: string;
  seen: number;
  days: number;
  first_at: string;
  last_at: string;
};
const KIND: Record<string, string> = {
  error: "Script error",
  unhandled: "Failed action",
  render: "Screen crashed",
  network: "Network",
};
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export default function AppHealth() {
  const [rows, setRows] = useState<Row[]>();
  const [days, setDays] = useState(14);
  const [err, setErr] = useState("");
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    setErr("");
    fetch("/api/client-error?days=" + days, { cache: "no-store" })
      .then(async (r) => {
        const b = await r.json().catch(() => ({}));
        if (!active) return;
        if (!r.ok) setErr(b.message || "App health is unavailable.");
        else setRows(b.errors || []);
      })
      .catch(() => active && setErr("Could not load app health. Check your connection."));
    return () => {
      active = false;
    };
  }, [days, revision]);
  const total = rows?.reduce((n, r) => n + r.seen, 0) || 0;
  const pages = new Set(rows?.map((r) => r.page)).size;
  return (
    <main className="rl rl-page ah">
      <div className="rl-stack">
        <div className="rl-head">
          <a href="/overview">← Church Office</a>
          <ScreenTheme />
        </div>
        <header>
          <small>CHURCH OFFICE</small>
          <h1>App health</h1>
          <p>
            Problems people met on their screens. No names, phone numbers or
            records are stored here. Check this weekly and send anything new to
            your developer.
          </p>
        </header>
        <div className="rl-actions" role="group" aria-label="Period">
          {[7, 14, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={days === d}
              onClick={() => setDays(d)}
            >
              Last {d} days
            </button>
          ))}
        </div>
        {err && (
          <p role="alert">
            {err}{" "}
            <button type="button" onClick={() => refresh((n) => n + 1)}>
              Try again
            </button>
          </p>
        )}
        {!rows && !err && <p role="status">Loading…</p>}
        {rows && (
          <>
            <div className="ah-stats">
              <div>
                <b>{total}</b>
                <span>times seen</span>
              </div>
              <div>
                <b>{rows.length}</b>
                <span>different problems</span>
              </div>
              <div>
                <b>{pages}</b>
                <span>screens affected</span>
              </div>
            </div>
            {rows.length === 0 ? (
              <p className="ah-empty">No problems reported in this period.</p>
            ) : (
              <ul className="ah-list">
                {rows.map((r, i) => (
                  <li key={i}>
                    <div className="ah-top">
                      <span className={"ah-kind ah-" + r.kind}>
                        {KIND[r.kind] || r.kind}
                      </span>
                      <span className="ah-seen">
                        {r.seen}× over {r.days} day{r.days === 1 ? "" : "s"}
                      </span>
                    </div>
                    <p className="ah-msg">{r.message}</p>
                    <p className="ah-meta">
                      {r.page} · v{r.version} · {r.browser || "Unknown browser"} ·
                      last {when(r.last_at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </main>
  );
}
