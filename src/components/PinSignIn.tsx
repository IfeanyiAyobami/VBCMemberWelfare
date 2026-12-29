"use client";

import {
  SignInScreen,
  SignIcon,
  Identifier,
  SignSecret,
  RememberDevice,
  SignInButton,
} from "./SignIn";

import { useState } from "react";

export default function PinSignIn({
  title,
  endpoint,
  help,
  next,
  homeCell = false,
  forgotHref,
  embedded = false,
}: {
  /** v4.23: just the form, for the shared role sign-in. */
  embedded?: boolean;
  title: string;
  endpoint: string;
  help: string;
  next: string;
  homeCell?: boolean;
  /** v4.15: where "Forgot PIN?" goes. Only Home Cell offers self-service reset for now. */
  forgotHref?: string;
}) {
  const [identifier, setIdentifier] = useState("");
  const [remember, setRemember] = useState(false);
  const [mode, setMode] = useState<"pin" | "staff" | "recover">("pin");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const switchMode = (value: typeof mode) => {
    setMode(value);

    setError("");
    setNotice("");
  };

  const isPin = mode === "pin",
    recover = mode === "recover",
    friend = endpoint === "/api/journey/friend-login";
  const body = (
    <>
      {homeCell && (
        <>
          <div
            className="vsi-options"
            role="group"
            aria-label="Choose sign-in access"
          >
            <button
              type="button"
              disabled={busy}
              aria-label="Leader PIN – Cell / Area Leader"
              aria-pressed={isPin}
              onClick={() => switchMode("pin")}
            >
              <SignIcon name="pin" />
              Leader PIN
            </button>
            <button
              type="button"
              disabled={busy}
              aria-label="Staff password – Church Admin / Coordinator"
              aria-pressed={!isPin}
              onClick={() => switchMode("staff")}
            >
              <SignIcon name="lock" />
              Staff password
            </button>
          </div>
          <p className="vsi-explain">
            {isPin
              ? "For Cell Leaders and Area Leaders"
              : recover
                ? "Enter your email to reset your staff password."
                : "For Church Admins and Coordinators"}
          </p>
        </>
      )}
      <form
        aria-busy={busy}
        onSubmit={async (event) => {
          event.preventDefault();
          const credentials = new FormData(event.currentTarget);
          if (busy) return;
          setBusy(true);
          setError("");
          setNotice("");
          try {
            const response = await fetch(
              mode === "recover" ? "/api/home-cell/recover" : endpoint,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(
                  mode === "recover"
                    ? { email: identifier.trim() }
                    : mode === "staff"
                      ? {
                          identifier: identifier.trim(),
                          password: credentials.get("password"),
                          mode: "staff",
                          remember,
                        }
                      : {
                          identifier: identifier.trim(),
                          pin: credentials.get("pin"),
                          remember,
                        },
                ),
              },
            );
            const result = await response.json();
            if (!response.ok)
              throw Error(
                result.message || "Unable to sign in. Please try again.",
              );
            if (mode === "recover") setNotice(result.message);
            else window.location.assign(result.next || next);
          } catch (e) {
            setError(
              e instanceof Error
                ? e.message
                : "Unable to sign in. Please try again.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy}>
          <Identifier
            label={recover ? "Email address" : "Email or phone number"}
            name="identifier"
            id="hcl-email"
            email={recover}
            inputMode="email"
            placeholder={
              recover ? "Enter your email" : "Enter your email or phone"
            }
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
          />
          {!recover && (
            <>
              <SignSecret
                key={mode}
                id="hcl-password"
                name={isPin ? "pin" : "password"}
                pin={isPin}
                label={isPin ? "4-digit PIN" : "Password"}
                forgot={
                  !isPin ? (
                    <button type="button" onClick={() => switchMode("recover")}>
                      Forgot password?
                    </button>
                  ) : forgotHref ? (
                    <a href={forgotHref}>Forgot PIN?</a>
                  ) : (
                    <button type="button" onClick={() => setNotice(help)}>
                      Forgot PIN?
                    </button>
                  )
                }
              />
              <RememberDevice
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
            </>
          )}
          {error && <div role="alert">{error}</div>}
          {notice && <div role="status">{notice}</div>}
          <SignInButton busy={busy}>
            {recover ? "Send recovery email" : "Sign in"}
          </SignInButton>
        </fieldset>
      </form>
    </>
  );
  const links = (
    <>
      <div className="vsi-links">
        {homeCell ? (
          recover ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => switchMode("staff")}
            >
              Return to staff sign-in
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              aria-expanded={!!notice}
              onClick={() =>
                setNotice(
                  notice
                    ? ""
                    : isPin
                      ? help
                      : "Use your staff password, not a leader PIN. For help, contact your church administrator.",
                )
              }
            >
              <SignIcon name="help" />
              Need help signing in?
            </button>
          )
        ) : (
          <>
            <p>Your Coordinator can help with PIN resets.</p>
            <a
              className="vsi-outline"
              href={friend ? "/coordinator-login" : "/access"}
            >
              {friend ? "Coordinator sign-in" : "Staff password sign-in"}
              <SignIcon name="next" />
            </a>
          </>
        )}
      </div>
    </>
  );
  if (embedded) return body;
  return (
    <SignInScreen
      title={homeCell ? "Home Cell Office" : title}
      icon={homeCell ? undefined : friend ? "heart" : "book"}
      recovery={recover}
      description={
        friend ? "Sign in with your Friend PIN." : "Sign in with your CFC PIN."
      }
    >
      {body}
      {links}
    </SignInScreen>
  );
}
