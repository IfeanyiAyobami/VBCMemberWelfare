"use client";
import { useState, type ReactNode, type ComponentProps } from "react";
import { useTheme } from "./useTheme";
import "./sign-in.css";

const icons = {
  moon: (
    <>
      <path d="M21 13a9 9 0 0 1-10-10A9 9 0 1 0 21 13Z" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="7.3" r="4.1" />
      <path d="M4.5 21v-1.2a6 6 0 0 1 6-5.3h3a6 6 0 0 1 6 5.3V21" />
    </>
  ),
  mail: (
    <>
      <rect x="2.5" y="4.5" width="19" height="15" rx="3" />
      <path d="m3 6 8 6a1.8 1.8 0 0 0 2 0l8-6" />
    </>
  ),
  office: (
    <>
      <path d="M2 21h20M5 21V8l7-4 7 4v13M12 4V1M9.5 2.2h5M9.5 21v-5a2.5 2.5 0 1 1 5 0v5M9 10h.1M15 10h.1M2 21v-8l3-2m17 10v-8l-3-2" />
    </>
  ),
  book: (
    <>
      <path d="M12 6Q7 3 2 4v15q5-1 10 2 5-3 10-2V4Q17 3 12 6v15" />
    </>
  ),
  heart: (
    <>
      <path d="M12 21 4 13C-3 6 6-1 12 6c6-7 15 0 8 7Z" />
    </>
  ),
  team: (
    <>
      <circle cx="9" cy="7.5" r="3.6" />
      <path d="M2 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1M16 4a3.5 3.5 0 0 1 0 7m2 3a5 5 0 0 1 4 5v1" />
    </>
  ),
  next: (
    <>
      <path d="m9 6 6 6-6 6" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="3" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" />
    </>
  ),
  pin: (
    <>
      <circle cx="5" cy="5" r="1.6" stroke="none" fill="currentColor" />
      <circle cx="12" cy="5" r="1.6" stroke="none" fill="currentColor" />
      <circle cx="19" cy="5" r="1.6" stroke="none" fill="currentColor" />
      <circle cx="5" cy="12" r="1.6" stroke="none" fill="currentColor" />
      <circle cx="12" cy="12" r="1.6" stroke="none" fill="currentColor" />
      <circle cx="19" cy="12" r="1.6" stroke="none" fill="currentColor" />
      <circle cx="5" cy="19" r="1.6" stroke="none" fill="currentColor" />
      <circle cx="12" cy="19" r="1.6" stroke="none" fill="currentColor" />
      <circle cx="19" cy="19" r="1.6" stroke="none" fill="currentColor" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  cross: (
    <>
      <path d="M3 3l18 18M9 5.4A10 10 0 0 1 12 5c6.5 0 10 7 10 7s-.8 1.6-2.4 3.3M5.6 6.7A17 17 0 0 0 2 12s3.5 7 10 7c1.9 0 3.6-.5 5-1.3M10 10a3 3 0 0 0 4 4" />
    </>
  ),
  arrow: (
    <>
      <path d="M4 12h16m-7-7 7 7-7 7" strokeWidth="2.2" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M9.2 9a2.8 2.8 0 1 1 4.4 2.3c-1 .7-1.6 1-1.6 2.2m0 3.2v.2" />
    </>
  ),
};
type IconName = keyof typeof icons;
export function SignIcon({ name }: { name: IconName }) {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icons[name]}
    </svg>
  );
}

export function SignInScreen({
  children,
  title,
  description,
  icon,
  recovery = false,
  lead,
}: {
  children: ReactNode;
  /** Shown above the title, e.g. the choice of where to sign in. */
  lead?: ReactNode;
  title: string;
  description?: string;
  icon?: IconName;
  recovery?: boolean;
}) {
  const [dark, setDark] = useTheme();
  const themeLabel = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <main className={"vsi" + (dark ? " lx-dark" : "")}>
      <a href="#signin-panel" className="skip">
        Skip to sign in
      </a>
      <div className="vsi-card">
        <header className="vsi-hero">
          <div className="vsi-photo" aria-hidden="true" />
          <div className="vsi-brand">
            <a className="vsi-identity" href="https://vinebranchchurch.org/">
              <img
                src="/assets/image-7d4e31b34082.png"
                width="42"
                height="42"
                alt=""
              />
              <span>
                Vine Branch Church<small>Member Care</small>
              </span>
            </a>
            <button
              className="pin-theme vsi-theme"
              type="button"
              id="theme-toggle"
              aria-label={themeLabel}
              title={themeLabel}
              aria-pressed={dark}
              onClick={() => setDark(!dark)}
            >
              <SignIcon name={dark ? "sun" : "moon"} />
            </button>
          </div>
          <p className="vsi-welcome">
            {recovery ? (
              <>
                Sign-in
                <br />
                help
              </>
            ) : (
              <>
                Welcome
                <br />
                back
              </>
            )}
            <span>.</span>
          </p>
          {!icon && <h1 className="vsi-home">{title}</h1>}
        </header>
        <section
          className="vsi-sheet"
          id="signin-panel"
          tabIndex={-1}
          aria-label={title}
        >
          <svg
            className="vsi-curve"
            viewBox="0 0 384 30"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path d="M0 30 Q1 1 38 1 C132 1 157 22 277 7 Q320 1 346 1 Q382 1 384 30Z" />
          </svg>
          <div className="vsi-body">
            {lead}
            {icon && (
              <div className="vsi-intro">
                <span>
                  <SignIcon name={icon} />
                </span>
                <div>
                  <h1>{title}</h1>
                  <p>{description}</p>
                </div>
              </div>
            )}
            {children}
          </div>
        </section>
      </div>
    </main>
  );
}

export function Identifier({
  label,
  id,
  email = false,
  ...input
}: { label: string; id: string; email?: boolean } & ComponentProps<"input">) {
  return (
    <>
      <label className="vsi-label" htmlFor={id}>
        {label}
      </label>
      <div className="vsi-field">
        <SignIcon name={email ? "mail" : "user"} />
        <input
          id={id}
          type={email ? "email" : "text"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="username"
          required
          maxLength={254}
          {...input}
        />
      </div>
    </>
  );
}

// One native input keeps paste, autofill, keyboard navigation and leading zeros intact.
export function SignSecret({
  id,
  label,
  forgot,
  newPassword = false,
  pin,
  name,
}: {
  id: string;
  label: string;
  forgot: ReactNode;
  newPassword?: boolean;
  pin?: boolean;
  name: string;
}) {
  const [visible, setVisible] = useState(false);
  const [digits, setDigits] = useState("");
  const type = visible ? "text" : "password";
  const reveal = (
    <button
      className="vsi-reveal"
      type="button"
      aria-controls={id}
      aria-label={(visible ? "Hide " : "Show ") + (pin ? "PIN" : "password")}
      aria-pressed={visible}
      onClick={() => setVisible(!visible)}
    >
      <SignIcon name={visible ? "cross" : "eye"} />
    </button>
  );
  return (
    <>
      <div className="vsi-secret">
        <label htmlFor={id}>{label}</label>
        {forgot}
      </div>
      {pin ? (
        <div className="vsi-pin">
          <div className="vsi-digits">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} aria-hidden="true">
                {digits[i] ? (visible ? digits[i] : "•") : ""}
              </span>
            ))}
            <input
              id={id}
              name={name}
              required
              autoComplete="current-password"
              inputMode="numeric"
              type={type}
              pattern="[0-9]{4}"
              maxLength={4}
              value={digits}
              onChange={(event) =>
                setDigits(event.target.value.replace(/\D/g, "").slice(0, 4))
              }
            />
          </div>
          {reveal}
        </div>
      ) : (
        <div className="vsi-field">
          <SignIcon name="lock" />
          <input
            id={id}
            name={name}
            type={type}
            maxLength={1024}
            required
            autoComplete={newPassword ? "new-password" : "current-password"}
            placeholder={newPassword ? "Enter new password" : "Enter your password"}
          />
          {reveal}
        </div>
      )}
    </>
  );
}
export function RememberDevice(props: ComponentProps<"input">) {
  return (
    <label className="vsi-remember">
      <input type="checkbox" name="remember" {...props} />
      Keep me signed in on this device
    </label>
  );
}
export function SignInButton({
  busy,
  children = "Sign in",
  label,
}: {
  busy: boolean;
  children?: ReactNode;
  label?: string;
}) {
  return (
    <button
      className="vsi-submit"
      type="submit"
      aria-label={busy ? undefined : label}
    >
      {busy ? "Please wait…" : children}
      <SignIcon name="arrow" />
    </button>
  );
}
