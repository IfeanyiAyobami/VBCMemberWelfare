"use client";
/* Phone layer for the screens drawn by care-runtime.js (Overview, Celebrations, Programmes).
   care-runtime.js and care-office.css stay untouched: this adds a block above #main, reads the
   numbers the runtime has already drawn, and adds a week strip. Every number shown comes from the
   page or from /api/work; nothing is invented. */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { StaffIdentity } from "@/lib/auth/types";
import OfficePhone, { OIcon, OfficeBar, WorkRing, addProgramme, greeting, initialsOf, officeGo, toggleTheme, useLagosDark, usePhone, useWorkHome, workParts, type OfficeWhere } from "./OfficePhone";

type Snapshot = { route: string; active: string; newer: string; celebrations: string };
const lagosIso = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(d);
const routeOf = () => (window.location.pathname.replace(/^\/+/, "").split("/")[0] || "overview");

function read(main: HTMLElement): Snapshot {
  const metric = (i: number) => main.querySelectorAll(".vbc-metric strong")[i]?.textContent?.trim() || "—";
  return {
    route: routeOf(),
    active: metric(0),
    newer: metric(1),
    celebrations: metric(3),
  };
}

/** Every saved programme, from the same /api/programmes the runtime reads. The runtime shows only
    the next three, so its cards cannot be counted. Weekly programmes repeat on their weekday. */
type Programmes = { once: string[]; weekdays: number[]; canEdit: boolean } | null;
function useProgrammes(route: string): Programmes {
  const [p, setP] = useState<Programmes>(null);
  useEffect(() => {
    if (route !== "overview" && route !== "programmes") return;
    const c = new AbortController();
    fetch("/api/programmes", { credentials: "same-origin", cache: "no-store", signal: c.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((x) => {
        if (!x || !Array.isArray(x.items)) return;
        const once: string[] = [], weekdays: number[] = [];
        for (const e of x.items as { event_date?: string | null; recurrence?: string; weekday?: number | string }[]) {
          if (e.recurrence === "weekly" && Number.isInteger(Number(e.weekday))) weekdays.push(Number(e.weekday));
          else if (e.event_date && /^\d{4}-\d{2}-\d{2}$/.test(e.event_date)) once.push(e.event_date);
        }
        setP({ once, weekdays, canEdit: x.canEdit === true });
      })
      .catch(() => {});
    return () => c.abort();
  }, [route]);
  return p;
}
/** Upcoming = one-off programmes from today on, plus each weekly programme once. */
const upcomingCount = (p: Programmes) => (p ? p.once.filter((d) => d >= lagosIso()).length + p.weekdays.length : null);
const hasProgramme = (p: Programmes, iso: string) =>
  !!p && (p.once.includes(iso) || p.weekdays.includes(new Date(iso + "T12:00:00Z").getUTCDay()));

/** Week strip (Monday–Sunday around today, Lagos time). A dot marks a day with a programme. */
function decorate(main: HTMLElement, programmes: Programmes) {
  if (routeOf() !== "overview") return;
  const shortcut = main.querySelector(".vbc-programmes-shortcut");
  if (!shortcut) return;
  const key = programmes ? programmes.once.join(",") + "|" + programmes.weekdays.join(",") : "none";
  const old = shortcut.querySelector<HTMLElement>(".op-week");
  if (old && old.dataset.key === key) return;
  old?.remove();
  const todayIso = lagosIso();
  const now = new Date(todayIso + "T12:00:00Z");
  const dow = (now.getUTCDay() + 6) % 7;
  const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const strip = document.createElement("ol");
  strip.className = "op-week";
  strip.dataset.key = key;
  strip.setAttribute("aria-label", "This week's programmes");
  for (let i = 0; i < 7; i++) {
    const d = new Date(now.getTime() + (i - dow) * 86400000);
    const iso = d.toISOString().slice(0, 10);
    const li = document.createElement("li");
    if (iso === todayIso) {
      li.className = "on";
      li.setAttribute("aria-current", "date");
    }
    const a = document.createElement("span");
    a.textContent = names[i];
    const b = document.createElement("b");
    b.textContent = String(d.getUTCDate());
    li.append(a, b);
    if (hasProgramme(programmes, iso)) {
      const dot = document.createElement("i");
      dot.setAttribute("aria-label", "programme");
      li.append(dot);
    }
    strip.append(li);
  }
  shortcut.querySelector(".vbc-panel-head")?.after(strip);
}

export default function OfficeCarePhone({ staff }: { staff: StaffIdentity }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const home = useWorkHome(staff);
  const phone = usePhone();
  const canEdit = staff.role !== "viewer";
  const dark = useLagosDark();
  const [route0, setRoute0] = useState("overview");
  const programmes = useProgrammes(route0);
  const programmesRef = useRef<Programmes>(null);
  programmesRef.current = programmes;
  useEffect(() => {
    const main = document.querySelector<HTMLElement>("#care-app #main");
    if (!main) return;
    let top = document.querySelector<HTMLElement>("#care-app .op-top");
    if (!top) {
      top = document.createElement("div");
      top.className = "op-top";
      main.before(top);
    }
    setHost(top);
    const update = () => {
      decorate(main, programmesRef.current);
      const next = read(main);
      setSnap(next);
      setRoute0(next.route);
    };
    update();
    const o = new MutationObserver(update);
    o.observe(main, { childList: true, subtree: true });
    window.addEventListener("popstate", update);
    return () => {
      o.disconnect();
      window.removeEventListener("popstate", update);
    };
  }, []);
  const route = snap?.route || "overview";
  useEffect(() => {
    const main = document.querySelector<HTMLElement>("#care-app #main");
    if (main) decorate(main, programmes);
  }, [programmes]);
  const where: OfficeWhere = (["overview", "celebrations", "programmes"].includes(route) ? route : "other") as OfficeWhere;
  useEffect(() => {
    document.documentElement.dataset.officeRoute = route;
    return () => {
      delete document.documentElement.dataset.officeRoute;
    };
  }, [route]);
  const ft = home?.counts ? ["visitors", "ihf", "converts"].reduce((a, k) => a + (home.counts![k] || 0), 0) : null;
  const clickRuntime = (action: string) => document.querySelector<HTMLButtonElement>(`#care-app [data-action="${action}"]`)?.click();
  const top =
    route === "overview" ? (
      <div className="op-home">
        <div className="op-hello">
          <span className="op-photo">{initialsOf(staff.display_name)}</span>
          <div>
            <small>{greeting()}</small>
            <strong>{staff.display_name}</strong>
          </div>
          <button type="button" className="op-round op-theme" aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} onClick={toggleTheme}>
            <OIcon n={dark ? "sun" : "moon"} />
          </button>
          <button type="button" className="op-round op-bell" aria-label={home && workParts(home).length ? `My work today, ${workParts(home).reduce((a, p) => a + p.n, 0)} waiting` : "My work today"} onClick={() => window.location.assign("/today")}>
            <OIcon n="bell" />
            {!!home && workParts(home).length > 0 && <i aria-hidden="true" />}
          </button>
        </div>
        <section className="op-hero" aria-label="Active members">
          <div className="op-hero-top">
            <span className="op-caps">ACTIVE MEMBERS</span>
            <span className="op-datepill"><OIcon n="cal" s={14} />{new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" }).format(new Date())}</span>
          </div>
          <div className="op-hero-row">
            <div className="op-hero-num">
              {snap?.active ?? "—"}
              <span> people</span>
            </div>
            <div className="op-hero-side">
              <strong>{snap?.newer ?? "—"} new</strong>
              <small>members &amp; visitors</small>
            </div>
          </div>
        </section>
        <div className="op-quick">
          {canEdit ? (
            <>
              <button type="button" className="op-qtile" onClick={() => window.location.assign("/members?add=1")}><span className="op-disc t-violet"><OIcon n="plus" s={20} /></span>Add<br />member</button>
              <button type="button" className="op-qtile" onClick={() => window.location.assign("/guests?add=1")}><span className="op-disc t-green"><OIcon n="card" s={20} /></span>Guest<br />card</button>
            </>
          ) : (
            <>
              <button type="button" className="op-qtile" onClick={() => window.location.assign("/members?find=1")}><span className="op-disc t-violet"><OIcon n="search" s={20} /></span>Find<br />member</button>
              <button type="button" className="op-qtile" onClick={() => window.location.assign("/guests")}><span className="op-disc t-green"><OIcon n="card" s={20} /></span>View guest<br />cards</button>
            </>
          )}
          {canEdit && programmes?.canEdit !== false ? (
            <button type="button" className="op-qtile" onClick={addProgramme}><span className="op-disc t-amber"><OIcon n="cal" s={20} /></span>New<br />event</button>
          ) : (
            <button type="button" className="op-qtile" onClick={() => officeGo("/programmes")}><span className="op-disc t-amber"><OIcon n="cal" s={20} /></span>Pro-<br />grammes</button>
          )}
          <button type="button" className="op-qtile" onClick={() => officeGo("/celebrations")}><span className="op-disc t-pink"><OIcon n="gift" s={20} /></span>Greet<br />today</button>
        </div>
        {home && (() => {
          const parts = workParts(home);
          const [lead, ...rest] = parts;
          return (
            <a className="op-ringcard" href="/today">
              <WorkRing parts={parts} size={84} stroke={9} />
              <span className="op-ring-text">
                <strong>{lead ? `${lead.n} ${lead.label}` : "All clear"}</strong>
                <small>{rest.length ? `+ ${rest.reduce((a, p) => a + p.n, 0)} more to check` : lead ? "My work today" : "Nothing waiting for you"}</small>
                {home.overdue ? <em className="late">{home.overdue} care {home.overdue === 1 ? "task" : "tasks"} overdue</em> : <em>{lead ? "Open My work today" : "Keep going!"}</em>}
              </span>
              <OIcon n="next" s={20} />
            </a>
          );
        })()}
        <div className="op-stats">
          <a className="op-stat" href="/guests"><span className="op-disc t-violet"><OIcon n="card" s={20} /></span><span><small>Guest cards to check</small><b>{home ? home.guestQueue : "—"}</b></span></a>
          <a className="op-stat" href="/followups"><span className="op-disc t-green"><OIcon n="check" s={20} /></span><span><small>In Follow Through</small><b>{ft ?? "—"}</b></span></a>
          <button type="button" className="op-stat" onClick={() => officeGo("/celebrations")}><span className="op-disc t-pink"><OIcon n="gift" s={20} /></span><span><small>Celebrations today</small><b>{snap?.celebrations ?? "—"}</b></span></button>
          <button type="button" className="op-stat" onClick={() => officeGo("/programmes")}><span className="op-disc t-amber"><OIcon n="cal" s={20} /></span><span><small>Upcoming programmes</small><b>{upcomingCount(programmes) ?? "—"}</b></span></button>
        </div>
      </div>
    ) : route === "celebrations" ? (
      <OfficeBar title="Celebrations" />
    ) : route === "programmes" ? (
      <OfficeBar
        title="Programmes"
        right={
          canEdit && programmes?.canEdit ? (
            <button type="button" className="op-round op-round-violet" aria-label="Create programme" onClick={() => clickRuntime("add-event")}>
              <OIcon n="plus" s={22} />
            </button>
          ) : undefined
        }
      />
    ) : null;
  return (
    <>
      {phone && host && top && createPortal(top, host)}
      <OfficePhone staff={staff} where={where} />
    </>
  );
}
