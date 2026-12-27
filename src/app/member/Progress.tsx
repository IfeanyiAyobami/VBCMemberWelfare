"use client";
import { useEffect, useState } from "react";
type Snapshot = {
  joined: string | null;
  waiting: boolean;
  lessons: number[];
  classes: { lesson: number; held_on: string; venue: string | null }[];
  completed: string | null;
  collected: string | null;
  ready: string | null;
  baptism: string | null;
  scheduled: string | null;
  baptism_collected: string | null;
  baptism_ready: string | null;
  attendance: { meeting_date: string; status: string }[];
  choices: Record<string, boolean | null>;
};
function date(s: string) {
  return new Date(s.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Lagos",
  });
}
function certificate(collected: string | null, ready: string | null) {
  return collected
    ? "Certificate collected " + date(collected)
    : ready
      ? "Certificate ready since " + date(ready)
      : "No certificate recorded yet.";
}
export default function Progress() {
  const [p, set] = useState<Snapshot | null>(null),
    [error, fail] = useState(false),
    [key, retry] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    fail(false);
    fetch("/api/member/progress", { cache: "no-store", signal: ac.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const d = await r.json();
        if (!ac.signal.aborted) set(d);
      })
      .catch(() => {
        if (!ac.signal.aborted) fail(true);
      });
    return () => ac.abort();
  }, [key]);
  return (
    <section className="mp-progress">
      <h2>My progress</h2>
      {error ? (
        <p>
          Progress unavailable.{" "}
          <button type="button" onClick={() => retry(key + 1)}>
            Try again
          </button>
        </p>
      ) : !p ? (
        <p role="status">Checking progress…</p>
      ) : (
        <>
          <p>
            {p.joined
              ? "Joined " + date(p.joined)
              : "Joining date not recorded"}
          </p>
          <details>
            <summary>
              CFC ·{" "}
              {p.completed
                ? "Completed"
                : p.lessons.length + " lessons attended"}
            </summary>
            {p.completed ? (
              <p>
                Completed {date(p.completed)}.{" "}
                {certificate(p.collected, p.ready)}
              </p>
            ) : (
              p.waiting && <p>On the waiting list</p>
            )}
            {!!p.lessons.length && (
              <p>Lessons attended: {p.lessons.join(", ")}</p>
            )}
            {p.classes.length ? (
              p.classes.map((c, i) => (
                <p key={i}>
                  Lesson {c.lesson} · {date(c.held_on)} {c.venue}
                </p>
              ))
            ) : (
              <p>No upcoming classes recorded.</p>
            )}
          </details>
          <details>
            <summary>Water baptism</summary>
            <p>
              {p.baptism
                ? "Baptised " +
                  date(p.baptism) +
                  ". " +
                  certificate(p.baptism_collected, p.baptism_ready)
                : p.scheduled
                  ? "Scheduled for " + date(p.scheduled)
                  : "No date recorded."}
            </p>
          </details>
          <details>
            <summary>Recent Home Cell attendance</summary>
            {p.attendance.length ? (
              p.attendance.map((a, i) => (
                <p key={i}>
                  {date(a.meeting_date)} · {a.status.replaceAll("_", " ")}
                </p>
              ))
            ) : (
              <p>No approved attendance yet.</p>
            )}
          </details>
          <details>
            <summary>Contact preferences</summary>
            {Object.entries(p.choices).map(([k, v]) => (
              <p key={k}>
                {k}: {v == null ? "Not recorded" : v ? "Yes" : "No"}
              </p>
            ))}
          </details>
        </>
      )}
    </section>
  );
}
