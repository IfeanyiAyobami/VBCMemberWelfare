"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  SignInScreen,
  SignIcon,
  Identifier,
  SignSecret,
  RememberDevice,
  SignInButton,
} from "./SignIn";

export default function StaffAccess({
  next = "/overview",
  initialMessage = "",
  configurationMessage = "",
  help = false,
  workspaceLabel = "",
}: {
  next?: string;
  initialMessage?: string;
  configurationMessage?: string;
  help?: boolean;
  workspaceLabel?: string;
}) {
  const errorBox = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(initialMessage);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (error) errorBox.current?.focus();
  }, [error]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || configurationMessage) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) {
      setError("Enter a valid team email and your password.");
      return;
    }
    setError("");
    setPending(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          next,
          remember: form.get("remember") === "on",
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(
          result.message || "We could not sign you in. Please try again.",
        );
        setPending(false);
        return;
      }
      // A full navigation waits for the server-set cookie before loading a protected page.
      window.location.replace(result.next || "/overview");
    } catch {
      setError(
        "We cannot reach sign-in right now. Check your connection and try again.",
      );
      setPending(false);
    }
  }

  return (
    <SignInScreen
      title={
        help ? "Staff sign-in help" : workspaceLabel || "Church Office Suite"
      }
      icon={help ? "lock" : workspaceLabel ? "team" : "office"}
      recovery={help}
      lead={!help && !workspaceLabel && (
        <>
          {/* v4.22: one front door. Church Office Suite is the main sign-in;
              Home Cell and Follow Through open their own sign-in screens. */}
          <nav className="vsi-options vsi-roles" aria-label="Choose where to sign in">
            <a href="/access" aria-current="page">
              <SignIcon name="office" />
              <span>Church Office</span>
            </a>
            <a href="/home-cell/login">
              <SignIcon name="team" />
              <span>Home Cell</span>
            </a>
            <a href="/friend-login">
              <SignIcon name="heart" />
              <span>Follow Through</span>
            </a>
          </nav>
          <p className="vsi-explain">
            For Church Office staff and coordinators
          </p>
        </>
      )}
      description={
        help
          ? "Self-service recovery email is not available for this account."
          : workspaceLabel
            ? "Sign in with your team email."
            : "Sign in with your staff account."
      }
    >
      {configurationMessage && (
        <div role="alert">Connection setup needed. {configurationMessage}</div>
      )}
      {help ? (
        <>
          <p>
            Contact the administrator who created your staff account and ask
            them to reset your password.
          </p>
          <a href="/access" className="vsi-submit">
            Return to sign in <SignIcon name="arrow" />
          </a>
        </>
      ) : (
        <form onSubmit={signIn} aria-busy={pending} noValidate>
          {error && (
            <div ref={errorBox} tabIndex={-1} role="alert">
              {error}
            </div>
          )}
          <fieldset disabled={pending || !!configurationMessage}>
            <Identifier
              email
              label="Team email"
              id="staff-email"
              name="email"
              placeholder="Enter your team email"
            />
            <SignSecret
              id="staff-password"
              name="password"
              label="Password"
              forgot={<a href="/access/recover">Forgot password?</a>}
            />
            <RememberDevice />
            <SignInButton
              busy={pending}
              label={
                workspaceLabel
                  ? "Sign in to Follow Through"
                  : "Sign in to the care desk"
              }
            />
          </fieldset>
        </form>
      )}
      <div className="vsi-links">
        <div className="vsi-divider">Church member?</div>
        <div className="vsi-choice">
          <a href="/member">
            <SignIcon name="user" />
            Open the member portal
          </a>
        </div>
      </div>
    </SignInScreen>
  );
}
