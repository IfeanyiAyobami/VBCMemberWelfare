"use client";
import { switchUrl } from "@/lib/auth/switch-account";
/* Church Office on phones and tablets (approved 27 Dec design). Shown at 900px and narrower only.
   Bottom bar, "+" actions sheet and Menu sheet shared by the Overview, Celebrations and Programmes
   (care-runtime screens), Members, Member profile and Guest cards. No data is changed here. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { StaffIdentity } from "@/lib/auth/types";
import { useTheme } from "../useTheme";
import "./office-phone.css";

export type OfficeWhere = "overview" | "members" | "guests" | "celebrations" | "programmes" | "profile" | "other";

const D: Record<string, string> = {
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  people: "M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6 6 0 0 1 3.5 5.5",
  card: "M5.5 5h13A2.5 2.5 0 0 1 21 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5v-9A2.5 2.5 0 0 1 5.5 5zM9 13.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM5.8 16.2a3.4 3.4 0 0 1 6.4 0M14.5 10h4M14.5 13.5h3",
  grid: "M5.5 4h4A1.5 1.5 0 0 1 11 5.5v4A1.5 1.5 0 0 1 9.5 11h-4A1.5 1.5 0 0 1 4 9.5v-4A1.5 1.5 0 0 1 5.5 4zM14.5 4h4A1.5 1.5 0 0 1 20 5.5v4a1.5 1.5 0 0 1-1.5 1.5h-4A1.5 1.5 0 0 1 13 9.5v-4A1.5 1.5 0 0 1 14.5 4zM5.5 13h4a1.5 1.5 0 0 1 1.5 1.5v4A1.5 1.5 0 0 1 9.5 20h-4A1.5 1.5 0 0 1 4 18.5v-4A1.5 1.5 0 0 1 5.5 13zM14.5 13h4a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5h-4a1.5 1.5 0 0 1-1.5-1.5v-4a1.5 1.5 0 0 1 1.5-1.5z",
  plus: "M12 5v14M5 12h14",
  gift: "M5 9h14a1.5 1.5 0 0 1 1.5 1.5V20H3.5v-9.5A1.5 1.5 0 0 1 5 9zM2.5 9h19M12 9v11M12 9c-1.5-4-6-4-5.5-1.5S12 9 12 9zm0 0c1.5-4 6-4 5.5-1.5S12 9 12 9z",
  cal: "M6 5h12a2.5 2.5 0 0 1 2.5 2.5V18a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18V7.5A2.5 2.5 0 0 1 6 5zM3.5 10h17M8 3v4M16 3v4",
  check: "M5 12.5l4.5 4.5L19 7.5",
  task: "M7 3.5h10a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2zM9 9l1.5 1.5L13.5 7.5M9 15h6",
  back: "M15 5l-7 7 7 7",
  next: "M9 6l6 6-6 6",
  arrow: "M7 17L17 7M9 7h8v8",
  close: "M6 6l12 12M18 6L6 18",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
  out: "M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0",
  search: "M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM20 20l-4.2-4.2",
  filter: "M4 6h16M7 12h10M10 18h4",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  mail: "M5 5.5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zM3.5 7l8.5 6 8.5-6",
  edit: "M4 20h4L19 9l-4-4L4 16z",
  // v4.20 Follow Through phone screens
  chart: "M4 20V10M10 20V4M16 20v-7M21 20H3",
  upload: "M12 16V4M7 9l5-5 5 5M4 20h16",
  wa: "M4 20l1.3-4A8 8 0 1 1 8 18.7z",
  alert: "M12 7v6M12 16.5v.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  help: "M9 9a3 3 0 1 1 4 2.8c-.7.3-1 .9-1 1.7M12 17h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  history: "M3 12a9 9 0 1 0 3-6.7M3 4v4h4M12 8v4l3 2",
};
export function OIcon({ n, s = 22 }: { n: string; s?: number }) {
  return (
    <svg aria-hidden="true" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={n === "more" ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d={D[n] || D.next} />
    </svg>
  );
}
export const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join("") || "VB";
export function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Africa/Lagos" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
const ROLE: Record<string, string> = { administrator: "Administrator", editor: "Editor", viewer: "Viewer", followup_worker: "Follow Through Worker" };

/** Home summary used for badges and the Overview (My work today). Null when it cannot be read. */
export type WorkHome = { total: number; overdue: number; guestQueue: number; counts: Record<string, number> | null; operations: Record<string, number>; care: boolean };

/** Everything waiting for this person, not only care tasks, so "All clear" means every queue is empty. */
export type WorkPart = { key: string; label: string; n: number; href: string; color: string };
const OPS_LINK: Record<string, string> = {
  "New members to place": "/home-cell#placing",
  "Reports awaiting review": "/home-cell#reports",
  "CFC waiting list": "/followups#cfc",
  "Cell balance alerts": "/home-cell#balances",
  "Data review": "/home-cell#data-review",
};
export function workParts(h: WorkHome): WorkPart[] {
  const parts: WorkPart[] = [];
  if (h.guestQueue) parts.push({ key: "guests", label: h.guestQueue === 1 ? "guest card to review" : "guest cards to review", n: h.guestQueue, href: "/guests", color: "#5B4CF0" });
  for (const [k, n] of Object.entries(h.operations)) if (n) parts.push({ key: k, label: k.charAt(0).toLowerCase() + k.slice(1), n, href: OPS_LINK[k] || "/home-cell", color: "#18AC90" });
  if (h.total) parts.push({ key: "care", label: h.total === 1 ? "care task" : "care tasks", n: h.total, href: "/today?view=actions", color: "#F5A524" });
  return parts;
}
/** Ring split by queue; the centre shows how many things are waiting. */
export function WorkRing({ parts, size = 100, stroke = 11 }: { parts: WorkPart[]; size?: number; stroke?: number }) {
  const r = size / 2 - stroke / 2 - 0.5, c = 2 * Math.PI * r, all = parts.reduce((a, p) => a + p.n, 0);
  let at = 0;
  return (
    <span className="op-wring" style={{ width: size, height: size }}>
      <svg aria-hidden="true" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={all ? "var(--op-ring)" : "#18AC90"} strokeWidth={stroke} />
        {parts.map((p) => {
          const len = (c * p.n) / all, gap = parts.length > 1 ? Math.min(6, len / 3) : 0;
          const el = <circle key={p.key} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={stroke} strokeDasharray={`${Math.max(len - gap, 0.1)} ${c}`} strokeDashoffset={-at} transform={`rotate(-90 ${size / 2} ${size / 2})`} />;
          at += len;
          return el;
        })}
      </svg>
      <b>{all ? all : <OIcon n="check" s={size / 3} />}<small>{all ? "waiting" : "clear"}</small></b>
    </span>
  );
}
export function useWorkHome(staff: StaffIdentity) {
  const [home, setHome] = useState<WorkHome | null>(null);
  useEffect(() => {
    const c = new AbortController();
    fetch("/api/work", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "home", viewer: staff.user_id }),
      cache: "no-store",
      signal: c.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.total === "number")
          setHome({ total: d.total, overdue: d.overdue || 0, guestQueue: d.guestQueue || 0, counts: d.counts || null, operations: d.operations && typeof d.operations === "object" ? d.operations : {}, care: d.care === true });
      })
      .catch(() => {});
    return () => c.abort();
  }, [staff.user_id]);
  return home;
}

/** Route inside the care runtime when it is on the page, so its own routing and checks run. */
export function officeGo(path: string) {
  const link = document.querySelector<HTMLAnchorElement>(`#care-app #navigation a[href="${path}"]`);
  if (link) link.click();
  else window.location.assign(path);
}

/** Opens the runtime's own "Create programme" form (it checks permission itself). */
export function addProgramme() {
  if (window.location.pathname !== "/programmes") officeGo("/programmes");
  let tries = 0;
  const t = window.setInterval(() => {
    const b = document.querySelector<HTMLButtonElement>('#care-app [data-action="add-event"]');
    if (b || ++tries > 40) {
      window.clearInterval(t);
      b?.click();
      if (!b && !document.querySelector("#care-app")) window.location.assign("/programmes");
    }
  }, 150);
}

export function Sheet({ open, onClose, label, children, className = "" }: { open: boolean; onClose: () => void; label: string; children: ReactNode; className?: string }) {
  // Only in the page while open, so screens that check for an open dialog are unaffected.
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) d.showModal();
  }, [open]);
  if (!open) return null;
  return (
    <dialog ref={ref} className={"op-sheet " + className} aria-label={label} onClose={onClose} onCancel={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <span className="op-grab" aria-hidden="true" />
      {children}
    </dialog>
  );
}

/** True at 900px and narrower. Phone-only markup is rendered only then, so desktop pages hold no copies. */
export function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return; // test pages without media queries stay wide
    const m = window.matchMedia("(max-width: 900px)");
    const read = () => setPhone(m.matches);
    read();
    m.addEventListener("change", read);
    return () => m.removeEventListener("change", read);
  }, []);
  return phone;
}
export function OfficeTheme({ glass = false }: { glass?: boolean }) {
  const [dark, setDark] = useTheme();
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button type="button" className={(glass ? "op-glass" : "op-round") + " op-theme"}
      title={label} aria-label={label} aria-pressed={dark} onClick={() => setDark(!dark)}>
      <OIcon n={dark ? "sun" : "moon"} s={20} />
    </button>
  );
}

/** Bottom bar + sheets. Rendered into <body> so a screen redraw never removes it. */
export default function OfficePhone({ staff, where, onAddMember, onAddGuest }: { staff: StaffIdentity; where: OfficeWhere; onAddMember?: () => void; onAddGuest?: () => void }) {
  const [mounted, setMounted] = useState(false);
  const [sheet, setSheet] = useState<"" | "actions" | "menu">("");
  const [leaving, setLeaving] = useState(false);
  const home = useWorkHome(staff);
  const phone = usePhone();
  useEffect(() => setMounted(true), []);
  if (!mounted || !phone) return null;
  const close = () => setSheet("");
  const act = (fn: () => void) => () => {
    close();
    fn();
  };
  const addMember = onAddMember || (() => window.location.assign("/members?add=1"));
  const addGuest = onAddGuest || (() => window.location.assign("/guests?add=1"));
  const canEdit = staff.role !== "viewer";
  const waiting = home ? workParts(home).reduce((a, p) => a + p.n, 0) : 0;
  async function signOut() {
    if (leaving) return;
    setLeaving(true);
    try {
      const r = await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin", cache: "no-store" });
      if (!r.ok) throw Error();
      window.location.replace(switchUrl("office"));
    } catch {
      setLeaving(false);
    }
  }
  const tab = (key: OfficeWhere | "menu", icon: string, label: string, onClick: () => void) => {
    const on = key === where || (key === "members" && where === "profile") || (key === "menu" && (where === "celebrations" || where === "programmes"));
    return (
      <button type="button" key={key} className={"op-tab" + (on ? " on" : "")} aria-current={on ? "page" : undefined} onClick={onClick}>
        <span className="op-tab-ico"><OIcon n={icon} /></span>
        <span className="op-tab-label">{label}</span>
      </button>
    );
  };
  const qt = (tone: string, icon: string, label: string, fn: () => void) => (
    <button type="button" className="op-qtile" onClick={act(fn)}>
      <span className={"op-disc " + tone}><OIcon n={icon} s={20} /></span>
      {label}
    </button>
  );
  const mi = (tone: string, icon: string, label: string, fn: () => void, badge?: number, ext = false, on = false) => (
    <button type="button" className={"op-mi" + (on ? " on" : "")} onClick={act(fn)}>
      <span className={"op-mi-ico " + tone}><OIcon n={icon} s={20} /></span>
      <span className="op-mi-label">{label}</span>
      {!!badge && <b className="op-badge" aria-label={`${badge} waiting`}>{badge}</b>}
      <OIcon n={ext ? "arrow" : "next"} s={18} />
    </button>
  );
  const ft = home?.counts ? ["visitors", "ihf", "converts"].reduce((a, k) => a + (home.counts![k] || 0), 0) : 0;
  return createPortal(
    <div className="op-root">
      <nav className="op-dock" aria-label="Church Office">
        {tab("overview", "home", "Home", () => officeGo("/overview"))}
        {tab("members", "people", "Members", () => window.location.assign("/members"))}
        <button type="button" className="op-add" aria-label="Add, open quick actions" onClick={() => setSheet("actions")}>
          <span className="op-add-disc"><OIcon n="plus" s={26} /></span>
          <span className="op-tab-label" aria-hidden="true">Add</span>
        </button>
        {tab("guests", "card", "Guests", () => window.location.assign("/guests"))}
        {tab("menu", "grid", "Menu", () => setSheet("menu"))}
      </nav>
      <Sheet open={sheet === "actions"} onClose={close} label="Quick actions">
        <div className="op-sheet-head">
          <h2 style={{marginRight:"auto"}}>Quick actions</h2>
          <OfficeTheme />
          <button type="button" className="op-round" aria-label="Close quick actions" onClick={close}><OIcon n="close" s={20} /></button>
        </div>
        <div className="op-qgrid">
          {canEdit ? qt("t-violet", "plus", "Add member", addMember) : qt("t-violet", "search", "Find member", () => window.location.assign("/members?find=1"))}
          {canEdit ? qt("t-green", "card", "Guest card", addGuest) : qt("t-green", "card", "View guest cards", () => window.location.assign("/guests"))}
          {canEdit ? qt("t-amber", "cal", "Programme", addProgramme) : qt("t-amber", "cal", "Programmes", () => officeGo("/programmes"))}
          {qt("t-pink", "gift", "Greet", () => officeGo("/celebrations"))}
          {qt("t-blue", "check", "Follow Through", () => window.location.assign("/followups"))}
          {qt("t-grey", "task", "My work", () => window.location.assign("/today"))}
        </div>
      </Sheet>
      <Sheet open={sheet === "menu"} onClose={close} label="Menu" className="op-menu">
        <section className="op-prof">
          <div className="op-prof-top">
            <button type="button" className="op-glass" aria-label="Close menu" onClick={close}><OIcon n="close" s={20} /></button>
            <OfficeTheme glass />
          </div>
          <span className="op-photo big">{initialsOf(staff.display_name)}</span>
          <strong>{staff.display_name}</strong>
          <small>Church Office · {ROLE[staff.role] || "Staff"}</small>
        </section>
        <div className="op-mlist">
          {mi("t-violet", "home", "Overview", () => officeGo("/overview"), 0, false, where === "overview")}
          {mi("t-amber", "task", "My work today", () => window.location.assign("/today"), waiting)}
          {mi("t-blue", "people", "Members", () => window.location.assign("/members"), 0, false, where === "members" || where === "profile")}
          {mi("t-green", "card", "Guest cards", () => window.location.assign("/guests"), home?.guestQueue, false, where === "guests")}
          {mi("t-pink", "gift", "Celebrations", () => officeGo("/celebrations"), 0, false, where === "celebrations")}
          {mi("t-violet", "cal", "Programmes", () => officeGo("/programmes"), 0, false, where === "programmes")}
        </div>
        <p className="op-mhead">Workspaces</p>
        <div className="op-mlist">
          {mi("t-green", "check", "Follow Through", () => window.location.assign("/followups"), ft || undefined, true)}
          {staff.role==="administrator" && mi("t-violet", "people", "Data reconciliation", () => window.location.assign("/reconciliation"))}
          {mi("t-green", "card", "Guest QR poster", () => window.location.assign("/guest-poster"))}
          {staff.role==="administrator" && mi("t-pink", "people", "Data protection", () => window.location.assign("/privacy"))}
          {staff.role==="administrator" && mi("t-blue", "bell", "App health", () => window.location.assign("/health"))}
          {mi("t-blue", "grid", "Home Cell Office", () => window.location.assign("/home-cell"), 0, true)}
        </div>
        <p className="op-mhead">Preview tools · sample data</p>
        <div className="op-mlist">
          {mi("t-violet", "mail", "Campaigns", () => officeGo("/campaigns"))}
          {mi("t-blue", "card", "Newsletters", () => officeGo("/newsletters"))}
          {mi("t-green", "grid", "Templates", () => officeGo("/templates"))}
          {mi("t-amber", "cal", "Automations", () => officeGo("/automations"))}
          {mi("t-pink", "task", "Delivery log", () => officeGo("/delivery"))}
          {mi("t-grey", "filter", "Settings", () => officeGo("/settings"))}
        </div>
        <button type="button" className="op-switch" disabled={leaving} onClick={() => void signOut()}>
          <span className="op-mi-ico t-violet"><OIcon n="people" s={20} /></span>
          <span className="op-switch-t">
            <b>Switch account</b>
            <small>Sign in as a Leader, Friend, Coordinator or member</small>
          </span>
          <OIcon n="next" s={18} />
        </button>
        <button type="button" className="op-signout" disabled={leaving} onClick={() => void signOut()}>
          <OIcon n="out" s={18} /> {leaving ? "Leaving…" : "Sign out"}
        </button>
      </Sheet>
    </div>,
    document.body,
  );
}

/** Phone page bar: round back button, uppercase title, optional round button on the right. */
export function OfficeBar({ title, back = "/overview", backLabel = "Overview", right }: { title: string; back?: string; backLabel?: string; right?: ReactNode }) {
  return (
    <div className="op-bar">
      <button type="button" className="op-round" aria-label={backLabel} onClick={() => (back.startsWith("/overview") || back === "/celebrations" || back === "/programmes" ? officeGo(back) : window.location.assign(back))}>
        <OIcon n="back" s={20} />
      </button>
      <h1>{title}</h1>
      {right}
      <OfficeTheme />
    </div>
  );
}
