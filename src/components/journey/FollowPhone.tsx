"use client";
/* v4.20 Follow Through on phones and tablets (approved 28 Dec 2026 board "Follow Through · phone").
   Same look as the Church Office phone screens: greeting header, labelled dock with a raised +,
   a grouped Menu sheet in place of the side menu, and round back buttons with uppercase titles.
   Shown at 900px and narrower for Coordinators; the Friend app uses the dock and sheets at every width.
   Nothing here reads or writes data: the screens pass in their own numbers and actions. */
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { OIcon, OfficeTheme, Sheet, greeting, initialsOf } from "../office/OfficePhone";
import "./follow-phone.css";

export type DockTab = { key: string; icon: string; label: string; on?: boolean; badge?: number; onClick: () => void };
export type QuickAction = { key: string; tone: string; icon: string; label: ReactNode; onClick: () => void };
export type MenuItem = { key: string; tone: string; icon: string; label: string; onClick: () => void; badge?: number; on?: boolean; ext?: boolean };
export type MenuGroup = { title: string; items: MenuItem[] };

/** Labelled bottom bar (Today, People, Add, Reports/History, Menu) and its two sheets. */
export function FollowDock({
  label,
  tabs,
  actions,
  groups,
  name,
  role,
  onSignOut,
  onSwitch,
  signingOut = false,
  disabled = false,
  className = "",
}: {
  label: string;
  tabs: DockTab[];
  actions: QuickAction[];
  groups: MenuGroup[];
  name: string;
  role: string;
  onSignOut: () => void;
  /** v4.23: sign out and open "Who's signing in?" */
  onSwitch?: () => void;
  signingOut?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const [sheet, setSheet] = useState<"" | "actions" | "menu">("");
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const close = () => setSheet("");
  const run = (fn: () => void) => () => {
    close();
    fn();
  };
  const tab = (t: DockTab) => (
    <button type="button" key={t.key} className={"op-tab" + (t.on ? " on" : "")} aria-current={t.on ? "page" : undefined} disabled={disabled} onClick={t.onClick}>
      <span className="op-tab-ico">
        <OIcon n={t.icon} />
        {!!t.badge && <b className="ft-dot" aria-label={`${t.badge} waiting`}>{t.badge}</b>}
      </span>
      <span className="op-tab-label">{t.label}</span>
    </button>
  );
  if (!mounted) return null;
  return createPortal(
    <div className={"op-root ft-root " + className}>
      <nav className="op-dock" aria-label={label}>
        {tabs.slice(0, 2).map(tab)}
        <button type="button" className="op-add" aria-label="Add, open quick actions" disabled={disabled} onClick={() => setSheet("actions")}>
          <span className="op-add-disc"><OIcon n="plus" s={26} /></span>
          <span className="op-tab-label" aria-hidden="true">Add</span>
        </button>
        {tabs.slice(2, 3).map(tab)}
        <button type="button" className={"op-tab" + (sheet === "menu" ? " on" : "")} disabled={disabled} onClick={() => setSheet("menu")}>
          <span className="op-tab-ico"><OIcon n="grid" /></span>
          <span className="op-tab-label">Menu</span>
        </button>
      </nav>
      <Sheet open={sheet === "actions"} onClose={close} label="Quick actions">
        <div className="op-sheet-head">
          <h2 style={{ marginRight: "auto" }}>Quick actions</h2>
          <button type="button" className="op-round" aria-label="Close quick actions" onClick={close}>
            <OIcon n="close" s={20} />
          </button>
        </div>
        <div className="op-qgrid">
          {actions.map((a) => (
            <button type="button" key={a.key} className="op-qtile" onClick={run(a.onClick)}>
              <span className={"op-disc " + a.tone}><OIcon n={a.icon} s={20} /></span>
              {a.label}
            </button>
          ))}
        </div>
      </Sheet>
      <Sheet open={sheet === "menu"} onClose={close} label="Menu" className="op-menu ft-menu">
        <section className="ft-prof">
          <span className="op-photo">{initialsOf(name)}</span>
          <span className="ft-prof-text">
            <strong>{name}</strong>
            <small>{role}</small>
          </span>
          <OfficeTheme glass />
          <button type="button" className="op-glass" aria-label="Close menu" onClick={close}>
            <OIcon n="close" s={20} />
          </button>
        </section>
        {groups
          .filter((g) => g.items.length)
          .map((g) => (
            <div key={g.title}>
              <p className="op-mhead">{g.title}</p>
              <div className="op-mlist">
                {g.items.map((m) => (
                  <button type="button" key={m.key} className={"op-mi" + (m.on ? " on" : "")} aria-current={m.on ? "page" : undefined} onClick={run(m.onClick)}>
                    <span className={"op-mi-ico " + m.tone}><OIcon n={m.icon} s={20} /></span>
                    <span className="op-mi-label">{m.label}</span>
                    {!!m.badge && <b className="op-badge" aria-label={`${m.badge} waiting`}>{m.badge}</b>}
                    <OIcon n={m.ext ? "arrow" : "next"} s={18} />
                  </button>
                ))}
              </div>
            </div>
          ))}
        {onSwitch && (
          <button type="button" className="op-switch" disabled={signingOut} onClick={run(onSwitch)}>
            <span className="op-mi-ico t-violet"><OIcon n="people" s={20} /></span>
            <span className="op-switch-t">
              <b>Switch account</b>
              <small>Sign in as Church Office, a Leader, Friend or member</small>
            </span>
            <OIcon n="next" s={18} />
          </button>
        )}
        <button type="button" className="op-signout" disabled={signingOut} onClick={run(onSignOut)}>
          <OIcon n="out" s={18} /> {signingOut ? "Leaving…" : "Sign out"}
        </button>
      </Sheet>
    </div>,
    document.body,
  );
}

/** Greeting header: photo, greeting, name, role, then search and light/dark. */
export function FollowHello({ name, role, onSearch, nameClass }: { name: string; role: string; onSearch?: () => void; nameClass?: string }) {
  return (
    <div className="op-hello ft-hello">
      <span className="op-photo">{initialsOf(name)}</span>
      <div>
        <small>{greeting()}</small>
        <strong className={nameClass}>{name}</strong>
        <em>{role}</em>
      </div>
      {onSearch && (
        <button type="button" className="op-round" aria-label="Find a person" onClick={onSearch}>
          <OIcon n="search" s={20} />
        </button>
      )}
      <OfficeTheme />
    </div>
  );
}

/** Page bar: round back button, uppercase title, optional round button on the right. */
export function FollowBar({ title, onBack, backLabel, right, id }: { title: string; onBack: () => void; backLabel: string; right?: ReactNode; id?: string }) {
  return (
    <div className="op-bar ft-bar">
      <button type="button" className="op-round" aria-label={backLabel} onClick={onBack}>
        <OIcon n="back" s={20} />
      </button>
      <h1 id={id}>{title}</h1>
      {right || <OfficeTheme />}
    </div>
  );
}

export function FollowTag({ tone, children }: { tone: "red" | "amber" | "green" | "violet" | "grey"; children: ReactNode }) {
  return <span className={"op-tag ft-tag " + tone}>{children}</span>;
}

/** Coordinator Today: people-in-care hero, "Start here", quick actions and where people are. */
export function CoordinatorToday({
  stats,
  firstOverdue,
  onQueue,
  onView,
  actions,
}: {
  stats: Record<string, number>;
  firstOverdue: { name: string; days: number } | null;
  onQueue: (filter: string) => void;
  onView: (view: string, filter?: string) => void;
  actions: QuickAction[];
}) {
  const inCare = (stats.visitors || 0) + (stats.care || 0);
  const today = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" }).format(new Date());
  const overdue = stats.overdue || 0;
  return (
    <div className="ft-today">
      <section className="op-hero ft-hero" aria-label="People in care">
        <div className="op-hero-top">
          <span>PEOPLE IN CARE</span>
          <span className="ft-date"><OIcon n="cal" s={14} />{today}</span>
        </div>
        <div className="ft-hero-num">
          <b>{inCare}</b>
          <span>visitors &amp; new members</span>
        </div>
        <div className="ft-hero-tags">
          {!!overdue && <button type="button" onClick={() => onQueue("overdue")}><FollowTag tone="red">{overdue} OVERDUE</FollowTag></button>}
          {!!stats.unassigned && <button type="button" onClick={() => onView("visitors", "unassigned")}><FollowTag tone="amber">{stats.unassigned} NEED A FRIEND</FollowTag></button>}
          {!!stats.eligible && <button type="button" onClick={() => onView("membership", "eligible")}><FollowTag tone="green">{stats.eligible} READY TO JOIN</FollowTag></button>}
          {!overdue && !stats.unassigned && !stats.eligible && <FollowTag tone="green">ALL UP TO DATE</FollowTag>}
        </div>
      </section>
      {overdue > 0 && (
        <button type="button" className="ft-start" onClick={() => onQueue("overdue")}>
          <span className="ft-start-ico"><OIcon n="alert" s={22} /></span>
          <span className="ft-start-text">
            <small>START HERE</small>
            <strong>{overdue === 1 ? "1 person is" : `${overdue} people are`} overdue for contact</strong>
            {firstOverdue && <em>Oldest: {firstOverdue.name}{firstOverdue.days > 0 ? ` · ${firstOverdue.days} days` : ""}</em>}
          </span>
          <OIcon n="next" s={20} />
        </button>
      )}
      <div className="op-quick">
        {actions.map((a) => (
          <button type="button" key={a.key} className="op-qtile" onClick={a.onClick}>
            <span className={"op-disc " + a.tone}><OIcon n={a.icon} s={20} /></span>
            {a.label}
          </button>
        ))}
      </div>
      <h2 className="op-h2">Where people are</h2>
      <div className="op-stats">
        <button type="button" className="op-stat" onClick={() => onView("visitors")}><span className="op-disc t-blue"><OIcon n="people" s={20} /></span><span><small>Visitors</small><b>{stats.visitors || 0}</b></span></button>
        <button type="button" className="op-stat" onClick={() => onView("care")}><span className="op-disc t-green"><OIcon n="home" s={20} /></span><span><small>Continuing care</small><b>{stats.care || 0}</b></span></button>
        <button type="button" className="op-stat" onClick={() => onView("membership", "eligible")}><span className="op-disc t-pink"><OIcon n="cal" s={20} /></span><span><small>Ready to join</small><b>{stats.eligible || 0}</b></span></button>
        <button type="button" className="op-stat" onClick={() => onView("visitors", "unassigned")}><span className="op-disc t-amber"><OIcon n="card" s={20} /></span><span><small>Awaiting a Friend</small><b>{stats.unassigned || 0}</b></span></button>
      </div>
    </div>
  );
}

/** Tap choices that post like a select (radio inputs with the same name). */
export function ChoiceField({ name, label, options, value }: { name: string; label: string; options: [string, string][]; value: string }) {
  return (
    <fieldset className="ft-choices vj-wide">
      <legend>{label}</legend>
      <div>
        {options.map(([v, l]) => (
          <label key={v}>
            <input type="radio" name={name} value={v} defaultChecked={v === value} required />
            <span>{l}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
