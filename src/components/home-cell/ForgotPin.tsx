"use client";

import { useTheme } from "../useTheme";
import ScreenTheme from "@/components/ScreenTheme";
// v4.15: a Home Cell leader resets a forgotten four-digit PIN with a code sent to the email on their account.
import { useEffect, useState } from "react";
import "./leader-app.css";
import "../../app/friend-login/pin-login.css";

const only = (v: string, n: number) => v.replace(/\D/g, "").slice(0, n);

export default function ForgotPin() {
  const [dark] = useTheme();
  // Wait for the change handler before accepting typing or autofill on slow phones.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [step, setStep] = useState<"ask" | "code" | "done">("ask");
  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function call(path: string, body: Record<string, string>) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      return { ok: r.ok, message: String(j.message || "") };
    } catch {
      return { ok: false, message: "No connection. Check your data and try again." };
    } finally {
      setBusy(false);
    }
  }
  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    const r = await call("/api/home-cell/pin/forgot", { identifier });
    if (!r.ok) return setError(r.message || "Couldn't send a code. Try again.");
    setNotice(r.message);
    setStep("code");
  }
  async function reset(e: React.FormEvent) {
    e.preventDefault();
    if (pin !== again) return setError("The two new PINs don't match.");
    const r = await call("/api/home-cell/pin/reset", { identifier, code, next: pin });
    if (!r.ok) return setError(r.message || "Couldn't reset your PIN. Try again.");
    setNotice(r.message);
    setStep("done");
  }
  const mismatch = again.length === 4 && pin !== again;
  return (
    <main className={`lx-app pin-login ${dark ? "lx-dark" : ""}`}>
      <section className="lx-screen pin-screen" aria-label="Reset your PIN">
        <div style={{alignSelf:"flex-end"}}><ScreenTheme /></div>
        <header className="pin-header">
          <h1 className="lx-title">Reset your PIN</h1>
          <p className="lx-small lx-muted" style={{ margin: 0 }}>
            {step === "ask" && "We'll email a code to the address on your account."}
            {step === "code" && "Enter the code from the email, then choose a new PIN."}
            {step === "done" && "All set."}
          </p>
        </header>
        {error && (
          <p className="lx-alert" role="alert">
            {error}
          </p>
        )}
        {notice && !error && (
          <p className="lx-notice" role="status">
            {notice}
          </p>
        )}
        {step === "ask" && (
          <form className="pin-form" onSubmit={sendCode}>
            <label className="lx-field">
              <span>Email or phone number you sign in with</span>
              <input disabled={!ready} inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" maxLength={254} required />
            </label>
            <button className="lx-btn lx-primary" type="submit" disabled={busy || !identifier.trim()}>
              {busy ? "Sending…" : "Email me a code"}
            </button>
          </form>
        )}
        {step === "code" && (
          <form className="pin-form" onSubmit={reset}>
            <label className="lx-field">
              <span>Code from the email</span>
              <input value={code} onChange={(e) => setCode(only(e.target.value, 10))} inputMode="numeric" autoComplete="one-time-code" required />
            </label>
            <label className="lx-field">
              <span>New PIN (4 digits)</span>
              <input type="password" value={pin} onChange={(e) => setPin(only(e.target.value, 4))} inputMode="numeric" autoComplete="new-password" required />
            </label>
            <label className="lx-field">
              <span>New PIN again</span>
              <input type="password" value={again} onChange={(e) => setAgain(only(e.target.value, 4))} inputMode="numeric" autoComplete="new-password" aria-invalid={mismatch} required />
            </label>
            {mismatch && (
              <p className="lx-alert" role="alert">
                The two new PINs don&rsquo;t match.
              </p>
            )}
            <button className="lx-btn lx-primary" type="submit" disabled={busy || code.length < 6 || pin.length !== 4 || pin !== again}>
              {busy ? "Saving…" : "Save new PIN"}
            </button>
            <button type="button" className="pin-link" disabled={busy} onClick={() => { setStep("ask"); setCode(""); setNotice(""); setError(""); }}>
              Send a new code
            </button>
          </form>
        )}
        {step === "done" && (
          <a className="lx-btn lx-primary" href="/home-cell/login">
            Sign in with my new PIN
          </a>
        )}
        <footer className="pin-footer">
          <p>No email on your account? Your Coordinator can reset your PIN.</p>
          <a className="pin-link" href="/home-cell/login">
            Back to sign-in
          </a>
        </footer>
      </section>
    </main>
  );
}
