"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type Programme = {
  id: string;
  title: string;
  venue: string;
  image?: string | null;
  start_time: string;
  recurrence: string;
  weekday: number | null;
  event_date: string | null;
};
type Saved = { items: Programme[]; canEdit: boolean };
const lagos = "Africa/Lagos";
const dateFmt = new Intl.DateTimeFormat("en-CA", { timeZone: lagos });
const timeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: lagos,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const full = new Intl.DateTimeFormat("en-GB", {
  timeZone: lagos,
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});
const range = new Intl.DateTimeFormat("en-GB", {
  timeZone: lagos,
  day: "numeric",
  month: "short",
  year: "numeric",
});
const atNoon = (day: string) => new Date(day + "T12:00:00Z");
const shift = (date: Date, n: number) =>
  new Date(date.getTime() + n * 86400000);
function nextDates(items: Programme[], today: string, clock: string) {
  const base = atNoon(today);
  return items
    .flatMap((p) => {
      const time = p.start_time?.slice(0, 5) || "";
      let day = p.event_date;
      if (p.recurrence === "weekly") {
        if (
          p.weekday === null ||
          !Number.isInteger(p.weekday) ||
          p.weekday < 0 ||
          p.weekday > 6
        )
          return [];
        let diff = (p.weekday - base.getUTCDay() + 7) % 7;
        if (!diff && time && time < clock) diff = 7;
        day = dateFmt.format(shift(base, diff));
      }
      if (
        !day ||
        !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        day < today ||
        (day === today && time && time < clock)
      )
        return [];
      return [{ ...p, day, time }];
    })
    .sort(
      (a, b) =>
        a.day.localeCompare(b.day) ||
        a.time.localeCompare(b.time) ||
        a.title.localeCompare(b.title),
    );
}

export function useProgrammes(route: string) {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    setSaved(null);
    if (route !== "overview" && route !== "programmes") return;
    const c = new AbortController();
    setNow(new Date());
    fetch("/api/programmes", { cache: "no-store", signal: c.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((x) => {
        if (!c.signal.aborted && Array.isArray(x?.items)) setSaved(x);
      })
      .catch(() => {});
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 30000);
    window.addEventListener("focus", tick);
    return () => {
      c.abort();
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, [route]);
  const today = dateFmt.format(now);
  return saved
    ? {
        canEdit: saved.canEdit,
        today,
        upcoming: nextDates(saved.items, today, timeFmt.format(now)),
      }
    : null;
}

export function Upcoming({
  target,
  schedule,
  phone,
}: {
  target: HTMLElement;
  schedule: NonNullable<ReturnType<typeof useProgrammes>>;
  phone: boolean;
}) {
  const { today, upcoming } = schedule;
  const base = atNoon(today);
  const monday = shift(base, -((base.getUTCDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => shift(monday, i));
  const days = new Set(upcoming.map((p) => p.day));
  return createPortal(
    <div className="office-agenda">
      {phone && upcoming.length > 0 && (
        <>
          <p className="office-range">{range.formatRange(monday, week[6])}</p>
          <ol className="op-week" aria-label="This week in Lagos">
            {week.map((d, i) => {
              const iso = dateFmt.format(d),
                on = iso === today;
              return (
                <li
                  key={iso}
                  className={on ? "on" : ""}
                  aria-current={on ? "date" : undefined}
                  aria-label={
                    full.format(d) +
                    (days.has(iso) ? ", programme scheduled" : "")
                  }
                >
                  <span>
                    {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i]}
                  </span>
                  <b>{d.getUTCDate()}</b>
                  {days.has(iso) && <i />}
                </li>
              );
            })}
          </ol>
        </>
      )}
      {upcoming.length === 0 ? (
        <div className="vbc-panel-empty">No upcoming programmes scheduled.</div>
      ) : (
        <div className="vbc-upcoming-grid">
          {upcoming.slice(0, 3).map((p) => {
            const d = atNoon(p.day);
            return (
              <a
                href="/programmes"
                data-care-route=""
                key={p.id}
                className="vbc-upcoming-card"
              >
                <span className="vbc-upcoming-art">
                  {p.image && <img src={p.image} alt="" loading="lazy" />}
                  <span className="vbc-upcoming-date">
                    <strong>{p.day.slice(-2)}</strong>
                    <small>
                      {d
                        .toLocaleDateString("en-GB", {
                          month: "short",
                          timeZone: lagos,
                        })
                        .toUpperCase()}
                    </small>
                  </span>
                </span>
                <span className="vbc-upcoming-body">
                  <strong>{p.title}</strong>
                  <time dateTime={p.day}>
                    {full.format(d)} · {p.time || "Time not set"}
                  </time>
                  <small>{p.venue || "Venue not set"}</small>
                </span>
                <span className="vbc-upcoming-arrow" aria-hidden="true">
                  →
                </span>
              </a>
            );
          })}
        </div>
      )}
    </div>,
    target,
  );
}
