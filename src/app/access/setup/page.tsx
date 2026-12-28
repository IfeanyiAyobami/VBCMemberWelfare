"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { SignInScreen, SignSecret, SignInButton } from "@/components/SignIn";

export default function OfficeSetup() {
  const token = useRef("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!location.hash) return;
    token.current = location.hash.slice(1);
    history.replaceState(history.state, "", location.pathname);
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    const password = form.get("password");
    if (!token.current)
      return setMessage("Open your original setup link to continue.");
    if (password !== form.get("repeat"))
      return setMessage("Both passwords must match.");
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/auth/administrators/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token.current, password }),
      });
      const data = await res.json();
      if (!res.ok || !data.ready)
        return setMessage(data.message || "Could not confirm setup.");
      token.current = "";
      setDone(true);
    } catch {
      setMessage(
        "Check your connection. If you already submitted, try signing in.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <SignInScreen
      title={done ? "Password saved" : "Set your password"}
      icon="office"
      description={
        done
          ? "Sign in to the Church Office with your email and new password."
          : "Use at least 12 characters, including uppercase, lowercase, a number and a symbol."
      }
    >
      {done ? (
        <a className="vsi-submit" href="/access">
          Go to sign in
        </a>
      ) : (
        <form onSubmit={submit}>
          {message && <div role="alert">{message}</div>}
          <fieldset disabled={busy}>
            <SignSecret
              newPassword
              id="setup-pass"
              label="New password"
              name="password"
              forgot={null}
            />
            <SignSecret
              newPassword
              id="setup-repeat"
              label="Confirm password"
              name="repeat"
              forgot={null}
            />
            <SignInButton busy={busy}>Save password</SignInButton>
          </fieldset>
        </form>
      )}
    </SignInScreen>
  );
}
