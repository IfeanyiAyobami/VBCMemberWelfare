"use client";
import { useState, useEffect } from "react";
type Item = { id: string; cell: string; person?: string; name: string };
type Placement = Item & { role: string; acked?: string };
type Route = { report: string; meeting: string; cell: string; label?: string };
type Inbox = { notices: Item[]; checks: Item[]; enabled: boolean };
export default function LeaderInbox({
  user,
  coordinator = false,
  area = false,
}: {
  user: string;
  coordinator?: boolean;
  area?: boolean;
}) {
  const [placements, H] = useState<Placement[]>([]);
  const [list, S] = useState<Inbox>(),
    [routes, R] = useState<Route[]>([]),
    [busy, B] = useState(false),
    [msg, M] = useState(""),
    [rev, V] = useState(0);
  async function post<T>(op: string, it?: Item, outcome?: string): Promise<T> {
    const r = await fetch("/api/home-cell/inbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        op,
        viewer: user,
        id: it?.id,
        person: it?.person,
        outcome,
      }),
      cache: "no-store",
    });
    if (!r.ok) throw Error();
    return r.json();
  }
  useEffect(() => {
    let live = true;
    S(undefined);
    R([]);
    H([]);
    if (!user) return;
    const fail = () => {
      if (live) M("Unable to check updates.");
    };
    if (coordinator)
      post<Placement[]>("handoffs")
        .then((data) => {
          if (live && Array.isArray(data)) H(data);
        })
        .catch(fail);
    if (!coordinator)
      post<Inbox>("list")
        .then((data) => {
          if (live && data?.checks) S(data);
        })
        .catch(fail);
    if (coordinator || area)
      post<Route[]>("routes")
        .then((data) => {
          if (live && Array.isArray(data)) R(data);
        })
        .catch(fail);
    return () => {
      live = false;
    };
  }, [user, area, coordinator, rev]);
  async function confirm(i: Item, outcome?: string) {
    B(true);
    try {
      await post(outcome ? "check" : "ack", i, outcome);
      M("Saved.");
      V((v) => v + 1);
    } catch {
      M("Save not confirmed. Refresh to check.");
    } finally {
      B(false);
    }
  }
  const n =
    (list?.checks.length || 0) +
    (list?.notices.length || 0) +
    routes.length +
    placements.length;
  if (!n && !msg) return null;
  return (
    <details
      className={coordinator ? "cx-card" : "lx-card"}
      style={{ padding: 16, overflowWrap: "anywhere" }}
    >
      <summary style={{ minHeight: 48, cursor: "pointer", fontWeight: 600 }}>
        {coordinator ? "Report review & placements" : "My handoffs"} · {n}
      </summary>
      {msg && (
        <p role="status">
          {msg}{" "}
          <button
            style={{ minHeight: 48 }}
            type="button"
            onClick={() => {
              M("");
              V((v) => v + 1);
            }}
          >
            Refresh
          </button>
        </p>
      )}
      {routes.map((r) => (
        <p key={r.report}>
          {r.cell} · {r.meeting} →{" "}
          {r.label || "Ask the church office for an independent reviewer"}
        </p>
      ))}
      {placements.length > 0 && (
        <details>
          <summary>Recent placements · up to 50</summary>
          {placements.map((x) => (
            <p key={x.id}>
              {x.name} · {x.cell} · {x.role.replaceAll("_", " ")} ·{" "}
              {x.acked
                ? "Acknowledged " + x.acked.slice(0, 10)
                : "Awaiting response"}
            </p>
          ))}
        </details>
      )}
      {list?.notices.map((i) => (
        <div key={i.id}>
          <p>
            New placement · {i.cell} · {i.name}
          </p>
          {list.enabled && (
            <button
              className="lx-btn"
              disabled={busy}
              onClick={() => confirm(i)}
            >
              Acknowledge placement
            </button>
          )}
        </div>
      ))}
      {list?.checks.map((i) => (
        <div key={i.id + i.person}>
          <p>
            {i.name} · {i.cell} · absent at two meetings. Check contact
            permission first. Refer any doubts to the office.
          </p>
          {list.enabled &&
            ["Reached", "Referred to office", "Already checked"].map((v) => (
              <button
                className="lx-btn"
                key={v}
                disabled={busy}
                onClick={() => confirm(i, v)}
              >
                {v}
              </button>
            ))}
        </div>
      ))}
    </details>
  );
}
