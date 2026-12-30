"use client";
/*
 * v4.23 — one sign-in for everyone. A "Signing in as" chip opens a chooser
 * (bottom sheet on phones, card on larger screens). Picking a role swaps the
 * form in place with a short slide, so leaving the Cell Leader app and signing
 * in to the Church Office takes two taps and no page hunting.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { SignInScreen, SignIcon } from "./SignIn";
import StaffAccess from "./StaffAccess";
import PinSignIn from "./PinSignIn";
import { ROLE_PATH, type SignInRole } from "@/lib/auth/switch-account";
import "./role-sign-in.css";

type Role = {
  id: SignInRole;
  name: string;
  who: string;
  how: string;
  icon: "office" | "team" | "heart" | "pin" | "user" | "book";
  title: string;
  description?: string;
  heroTitle?: boolean;
};
export const ROLES: Role[] = [
  { id: "office", name: "Church Office", who: "Pastors, administrators and office staff", how: "Email & password", icon: "office", title: "Church Office Suite", description: "Sign in with your staff account." },
  { id: "leader", name: "Cell or Area Leader", who: "Home Cell leaders and Area Leaders", how: "Leader PIN", icon: "pin", title: "Home Cell Office", heroTitle: true },
  { id: "coordinator", name: "Follow Through Coordinator", who: "Coordinators who assign and review care", how: "Email & password", icon: "team", title: "Follow Through Coordinator", description: "Sign in with your team email." },
  { id: "friend", name: "Follow Through Friend", who: "Friends caring for new visitors", how: "Friend PIN", icon: "heart", title: "Follow Through Friend", description: "Sign in with your Friend PIN." },
  { id: "cfc", name: "CFC leader", who: "Teach CFC and mark attendance", how: "CFC PIN", icon: "book", title: "CFC leader", description: "Sign in with your email or phone and CFC PIN." },
  { id: "member", name: "Church member", who: "See your details and progress", how: "Member portal", icon: "user", title: "Member portal" },
];
const NAME: Record<string, string> = {
  office: "Church Office",
  leader: "Cell Leader",
  area: "Area Leader",
  coordinator: "Follow Through Coordinator",
  friend: "Follow Through Friend",
  cfc: "CFC",
  member: "Member portal",
  homecell: "Home Cell Office",
};
const LAST = "vbc-sign-in-role";

export default function RoleSignIn({
  initial,
  next,
  configurationMessage = "",
  initialMessage = "",
  switchedFrom = "",
  openChooser = false,
}: {
  initial: SignInRole;
  next?: string;
  configurationMessage?: string;
  initialMessage?: string;
  switchedFrom?: string;
  openChooser?: boolean;
}) {
  const [role, setRole] = useState<SignInRole>(initial);
  const [last, setLast] = useState<SignInRole | null>(null);
  const [open, setOpen] = useState(openChooser);
  const [closing, setClosing] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const r = ROLES.find((x) => x.id === role) || ROLES[0];

  useEffect(() => {
    try {
      const v = localStorage.getItem(LAST) as SignInRole | null;
      if (v && ROLES.some((x) => x.id === v)) setLast(v);
    } catch {
      /* no memory of the last role */
    }
  }, []);
  const close = useCallback(() => {
    setClosing(true);
    setTimeout(() => {
      setOpen(false);
      setClosing(false);
      opener.current?.focus();
    }, 180);
  }, []);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    sheet.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "Tab" && sheet.current) {
        const f = [...sheet.current.querySelectorAll<HTMLElement>("button,a[href]")];
        if (!f.length) return;
        const first = f[0], lastEl = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    document.documentElement.classList.add("rsi-lock");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("rsi-lock");
      if (prev && prev !== document.body) prev.focus?.();
    };
  }, [open, close]);

  function choose(id: SignInRole) {
    if (id === "member") {
      window.location.assign("/member");
      return;
    }
    try {
      localStorage.setItem(LAST, id);
    } catch {
      /* fine */
    }
    setRole(id);
    // Keep the address in step so a refresh or a bookmark opens the same form.
    const path = ROLE_PATH[id];
    if (path && location.pathname !== path) history.replaceState(null, "", path);
    close();
  }

  const leftName = switchedFrom ? NAME[switchedFrom] || "your account" : "";
  const form =
    role === "office" ? (
      <StaffAccess embedded next={next || "/overview"} configurationMessage={configurationMessage} initialMessage={initialMessage} />
    ) : role === "coordinator" ? (
      <StaffAccess embedded next="/followups" workspaceLabel="Follow Through Coordinator" configurationMessage={configurationMessage} />
    ) : role === "cfc" ? (
      <PinSignIn embedded title="CFC Leader" endpoint="/api/cfc/login" next="/cfc" help="Forgot your PIN? Call your Follow Through Coordinator." />
    ) : role === "friend" ? (
      <PinSignIn embedded title="Follow Through Friend" endpoint="/api/journey/friend-login" next="/followups" help="Forgot your PIN? Call your Coordinator." />
    ) : (
      <PinSignIn
        embedded
        title="Home Cell leaders"
        endpoint="/api/home-cell/login"
        next="/home-cell"
        homeCell
        help="Forgot your PIN? Get a code by email, or call your Coordinator."
        forgotHref="/home-cell/forgot-pin"
      />
    );

  return (
    <SignInScreen
      title={r.title}
      icon={r.heroTitle ? undefined : r.icon}
      description={r.description}
      lead={
        <>
          {leftName && (
            <p className="rsi-left" role="status">
              <span className="rsi-tick" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="16" height="16">
                  <path d="M5 12.5l4.2 4.2L19 7" />
                </svg>
              </span>
              Signed out of {leftName}
            </p>
          )}
          <button
            ref={opener}
            type="button"
            className="rsi-current"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => setOpen(true)}
          >
            <span className={"rsi-ic r-" + role} key={role}>
              <SignIcon name={r.icon} />
            </span>
            <span className="rsi-who">
              <small>Signing in as</small>
              <b key={role}>{r.name}</b>
            </span>
            <span className="rsi-change">
              Change
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M8 10l4 4 4-4" />
              </svg>
            </span>
          </button>
        </>
      }
    >
      <div className="rsi-form" key={role}>
        {form}
      </div>
      <div className="vsi-links">
        <button type="button" className="rsi-other" onClick={() => setOpen(true)}>
          <SignIcon name="team" />
          Sign in as someone else
        </button>
      </div>
      {open && (
        <div className={"rsi-layer" + (closing ? " out" : "")}>
          <button type="button" className="rsi-scrim" aria-label="Close" tabIndex={-1} onClick={close} />
          <div ref={sheet} className="rsi-sheet" role="dialog" aria-modal="true" aria-labelledby="rsi-title">
            <span className="rsi-grab" aria-hidden="true" />
            <div className="rsi-head">
              <div>
                <h2 id="rsi-title">Who&rsquo;s signing in?</h2>
                <p>{leftName ? `You've left ${leftName}. Choose the next account.` : "Choose the part of Member Care you use."}</p>
              </div>
              <button type="button" className="rsi-x" aria-label="Close" onClick={close}>
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
            <ul className="rsi-list">
              {ROLES.map((x, i) => (
                <li key={x.id} style={{ ["--i" as string]: i }}>
                  <button
                    type="button"
                    className={"rsi-role" + (x.id === role ? " on" : "")}
                    aria-current={x.id === role ? "true" : undefined}
                    data-autofocus={x.id === role ? "" : undefined}
                    onClick={() => choose(x.id)}
                  >
                    <span className={"rsi-ic r-" + x.id}>
                      <SignIcon name={x.icon} />
                    </span>
                    <span className="rsi-text">
                      <b>
                        {x.name}
                        {(() => {
                          const left = !!switchedFrom && (switchedFrom === x.id || (x.id === "leader" && (switchedFrom === "area" || switchedFrom === "homecell")));
                          return left ? <em className="rsi-was">Just left</em> : last === x.id && x.id !== role ? <em>Last used</em> : null;
                        })()}
                      </b>
                      <small>{x.who}</small>
                    </span>
                    <span className="rsi-how">{x.how}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </SignInScreen>
  );
}
