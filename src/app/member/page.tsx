"use client";

import { useTheme } from "../../components/useTheme";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Requests from "./Requests";
import Progress from "./Progress";
import "./member.css";
import {
  SignInScreen,
  SignIcon,
  Identifier,
  SignSecret,
  RememberDevice,
  SignInButton,
} from "../../components/SignIn";

type Step = "login" | "contact" | "code" | "pin" | "done";
type Profile = { name: string; cell: string | null; channel: string };
const headings = {
  login: "Member sign-in",
  contact: "Your contact",
  code: "Check your messages",
  pin: "Choose your PIN",
  done: "Your PIN is ready",
};
const steps = { login: 0, contact: 1, code: 2, pin: 3, done: 4 };
async function request(body?: Record<string, unknown>) {
  const res = await fetch("/api/member", {
    cache: "no-store",
    ...(body && {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data)
    throw Error(
      data?.message || "We could not reach Member Care. Please try again.",
    );
  return data;
}

export default function MemberPortal() {
  const [step, setStep] = useState<Step>("login");
  const [purpose, setPurpose] = useState<"activate" | "reset">("activate");
  const [contact, setContact] = useState("");
  const [remember, setRemember] = useState(false);
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [seconds, setSeconds] = useState(0);
  const [dark, setDark] = useTheme();
  const [member, setMember] = useState<Profile | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const activate = purpose === "activate";
  const email = contact.includes("@");
  useEffect(() => {
    let alive = true;
    request()
      .then((d) => {
        if (alive) setMember(d.member);
      })
      .catch(() => {
        if (alive)
          setError("Could not check your session. Please try signing in.");
      })
      .finally(() => {
        if (alive) setBusy(false);
      });
    const refresh = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("pageshow", refresh);
    return () => {
      alive = false;
      window.removeEventListener("pageshow", refresh);
    };
  }, []);
  useEffect(() => {
    if (!seconds) return;
    const handle = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(handle);
  }, [seconds]);
  useEffect(() => {
    heading.current?.focus();
  }, [step, member]);
  useEffect(() => {
    if (!member) return;
    let alive = true;
    const check = () => {
      if (document.visibilityState === "visible")
        request()
          .then((d) => {
            if (alive) setMember(d.member);
          })
          .catch(() => {
            if (alive) setMember(null);
          });
    };
    const timer = setInterval(check, 300000);
    document.addEventListener("visibilitychange", check);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [member]);
  function go(next: Step) {
    setError("");
    setShow(false);
    setStep(next);
    if (next === "login") setRemember(false);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const action = member
      ? "logout"
      : step === "login"
        ? "login"
        : step === "contact"
          ? "issue"
          : step === "code"
            ? "verify"
            : "save";
    const pin = data.get("pin");
    if (action === "save" && pin !== data.get("confirm")) {
      setError("The PINs don’t match. Enter the same PIN twice.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const identifier = contact.trim();
      await request({
        action,
        identifier,
        purpose,
        pin,
        code: data.get("code"),
        remember,
      });
      if (action === "logout") {
        setMember(null);
        setContact("");
        go("login");
      } else if (action === "login") {
        form.reset();
        const profile = await request();
        if (!profile.member)
          throw Error("Please allow cookies on this device and sign in again.");
        setMember(profile.member);
        setContact("");
        go("login");
      } else if (action === "issue") {
        setContact(identifier);
        setSeconds(60);
        go("code");
      } else if (action === "verify") go("pin");
      else go("done");
    } catch (e) {
      setError(
        e instanceof Error && !(e instanceof TypeError)
          ? e.message
          : "Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!member && step === "login") {
    return (
      <SignInScreen
        title="Member Portal"
        icon="user"
        description="Sign in with your personal PIN."
      >
        <form onSubmit={submit} aria-busy={busy} aria-label="Member sign-in">
          <fieldset disabled={busy}>
            <h2 className="vsi-sr" ref={heading} tabIndex={-1}>
              Member sign-in
            </h2>
            <Identifier
              id="member-contact"
              label="Registered phone or email"
              name="identifier"
              placeholder="Enter your phone or email"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
            />
            <SignSecret
              id="member-pin"
              label="4-digit member PIN"
              name="pin"
              pin
              forgot={
                <button
                  type="button"
                  onClick={() => {
                    setPurpose("reset");
                    go("contact");
                  }}
                >
                  Forgot your PIN?
                </button>
              }
            />
            <RememberDevice
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            {error && <div role="alert">{error}</div>}
            <SignInButton busy={busy} />
            <div className="vsi-links">
              <button
                type="button"
                className="vsi-outline"
                onClick={() => {
                  setPurpose("activate");
                  go("contact");
                }}
              >
                Activate my account <SignIcon name="next" />
              </button>
              <a href="/access">
                Staff sign-in <SignIcon name="next" />
              </a>
            </div>
          </fieldset>
        </form>
      </SignInScreen>
    );
  }
  const pinInput = (confirm = false) => (
    <label>
      {confirm ? "Confirm your PIN" : "New 4-digit PIN"}
      <input
        name={confirm ? "confirm" : "pin"}
        autoComplete="new-password"
        type={show ? "text" : "password"}
        pattern="[0-9]{4}"
        inputMode="numeric"
        maxLength={4}
        required
        className="mp-digits"
      />
    </label>
  );
  return (
    <main className="mp" data-mode={dark ? "dark" : "light"}>
      <div className="mp-wrap">
        <header>
          <div>
            <img
              src="/assets/image-7d4e31b34082.png"
              alt=""
              width="48"
              height="48"
            />
            <span>
              Vine Branch Church<small>Member portal</small>
            </span>
          </div>
          <button
            type="button"
            aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
            onClick={() => setDark(!dark)}
          >
            {dark ? "Light" : "Dark"}
          </button>
        </header>
        <section>
          <div className="mp-banner">
            <span>
              {member
                ? "MY ACCOUNT"
                : activate
                  ? "ACTIVATE ACCOUNT"
                  : "RESET MEMBER PIN"}
            </span>
            <h1 tabIndex={-1} ref={heading}>
              {member
                ? "Welcome, " + member.name
                : step === "code"
                  ? email
                    ? "Check your email"
                    : "Check your SMS"
                  : headings[step]}
            </h1>
            {!member && steps[step] > 0 && steps[step] < 4 && (
              <div className="mp-track">
                Step {steps[step]} of 3
                {[1, 2, 3].map((n) => (
                  <i key={n} data-on={n <= steps[step]} />
                ))}
              </div>
            )}
          </div>
          {member && (
            <>
              <Progress key={member.name + member.channel} />
              <Requests key={"requests" + member.name + member.channel} />
            </>
          )}
          <form
            key={member ? "member" : step}
            onSubmit={submit}
            aria-busy={busy}
          >
            <fieldset disabled={busy}>
              {member ? (
                <>
                  <p>You’re signed in to your personal account.</p>
                  <dl>
                    <dt>Home Cell</dt>
                    <dd>{member.cell || "No current placement shown"}</dd>
                    <dt>Verified by</dt>
                    <dd>{member.channel}</dd>
                  </dl>
                </>
              ) : (
                <>
                  {step === "contact" && (
                    <>
                      <p>
                        {activate
                          ? "Activation is optional. Use your own email or phone number already on your church record."
                          : "Use the contact you verified when you activated your account."}
                      </p>
                      <label>
                        Registered phone or email
                        <input
                          value={contact}
                          onChange={(e) => setContact(e.target.value)}
                          name="identifier"
                          type="text"
                          autoCapitalize="none"
                          autoCorrect="off"
                          autoComplete="username"
                          required
                          maxLength={254}
                          placeholder="080… or me@email.com"
                        />
                      </label>
                    </>
                  )}
                  {step === "code" && (
                    <>
                      <p>
                        If eligible, you’ll receive a code at{" "}
                        <strong>{contact}</strong>. Enter it here within 10
                        minutes. Never share it.
                      </p>
                      <label>
                        6-digit code
                        <input
                          name="code"
                          className="mp-digits"
                          autoComplete="one-time-code"
                          inputMode="numeric"
                          pattern="[0-9]{6}"
                          required
                          maxLength={6}
                        />
                      </label>
                    </>
                  )}
                  {step === "pin" && (
                    <>
                      <p>
                        Contact verified. Choose a private PIN within five
                        minutes. Avoid simple patterns and don’t reuse a leader
                        PIN.
                      </p>
                      {pinInput()}
                      {pinInput(true)}
                      <button
                        className="mp-show"
                        type="button"
                        onClick={() => setShow(!show)}
                      >
                        {show ? "Hide" : "Show"} PIN
                      </button>
                    </>
                  )}
                  {step === "done" && (
                    <p role="status">
                      {activate
                        ? "Your personal account is active."
                        : "Your PIN has changed and your previous member session has ended."}{" "}
                      Sign in with <strong>{contact}</strong> and your new PIN.
                    </p>
                  )}
                </>
              )}
              {error && <div role="alert">{error}</div>}
              {member || step !== "done" ? (
                <button type="submit" className="mp-primary">
                  {busy
                    ? "Please wait…"
                    : member
                      ? "Sign out"
                      : step === "contact"
                        ? "Send verification code"
                        : step === "code"
                          ? "Verify code"
                          : activate
                            ? "Activate my account"
                            : "Save new PIN"}
                </button>
              ) : (
                <button
                  type="button"
                  className="mp-primary"
                  onClick={() => go("login")}
                >
                  Go to sign-in
                </button>
              )}
              {!member && step === "code" && (
                <>
                  <button
                    type="button"
                    disabled={seconds > 0}
                    onClick={async () => {
                      setBusy(true);
                      setError("");
                      try {
                        await request({
                          action: "issue",
                          identifier: contact,
                          purpose,
                        });
                        setSeconds(60);
                      } catch {
                        setError(
                          "Unable to send a new code. Wait a few minutes and try again.",
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {seconds
                      ? "Request another code in " + seconds + "s"
                      : "Resend code"}
                  </button>
                  <button type="button" onClick={() => go("contact")}>
                    Change phone or email
                  </button>
                  <p className="mp-help">
                    No code? Check your spam folder. For shared or missing
                    contacts, ask the church office for help.
                  </p>
                </>
              )}
              {!member && step !== "done" && (
                <button type="button" onClick={() => go("login")}>
                  Back to sign-in
                </button>
              )}
            </fieldset>
          </form>
        </section>
        {/* v4.23: same chooser as every other app. */}
        <a href="/access?switch=1">Switch account · Church Office, Leader or Friend</a>
      </div>
    </main>
  );
}
