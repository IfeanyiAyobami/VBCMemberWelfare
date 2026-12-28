"use client";
import { useEffect, useState } from "react";
import "./first-contact.css";

type Late = { member_id: string; name: string; hours_late: number; friend?: string; unassigned?: boolean };
type Alerts = { hours: number; mine: Late[]; team: Late[] | null };

const late = (h: number) => (h < 24 ? `${Math.max(1, h)}h late` : `${Math.floor(h / 24)}d late`);

/** v4.22: "First contact is late" — for the Friend, then the Coordinator. */
export default function FirstContactAlerts({
  mode,
  onOpen,
}: {
  mode: "friend" | "coordinator";
  onOpen: (memberId: string) => void;
}) {
  const [a, setA] = useState<Alerts>();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/journey/alerts", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && d && Array.isArray(d.mine) && setA(d))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (!a) return null;
  const list = mode === "coordinator" && a.team ? a.team : a.mine;
  if (!list.length) return null;
  const shown = open ? list : list.slice(0, 3);
  const title =
    mode === "coordinator"
      ? `${list.length} visitor${list.length === 1 ? "" : "s"} still waiting for a first call`
      : `${list.length} first call${list.length === 1 ? "" : "s"} late`;
  return (
    <section className="fca" aria-labelledby="fca-h" role="region">
      <div className="fca-head">
        <span className="fca-dot" aria-hidden="true" />
        <div>
          <h2 id="fca-h">{title}</h2>
          <p>
            {mode === "coordinator"
              ? `Not contacted ${a.hours} hours after registering, and a day past their Friend's deadline or without a Friend.`
              : `These visitors haven't heard from you within ${a.hours} hours. Please call or message them today.`}
          </p>
        </div>
      </div>
      <ul>
        {shown.map((p) => (
          <li key={p.member_id}>
            <button type="button" onClick={() => onOpen(p.member_id)}>
              <b>{p.name}</b>
              <span>
                {mode === "coordinator"
                  ? p.unassigned
                    ? "No Friend yet"
                    : `Friend: ${p.friend || "—"}`
                  : "No conversation recorded"}
              </span>
              <em>{late(p.hours_late)}</em>
            </button>
          </li>
        ))}
      </ul>
      {list.length > 3 && (
        <button type="button" className="fca-more" onClick={() => setOpen(!open)}>
          {open ? "Show fewer" : `Show all ${list.length}`}
        </button>
      )}
    </section>
  );
}
