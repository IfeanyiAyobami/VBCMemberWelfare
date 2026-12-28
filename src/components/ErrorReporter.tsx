"use client";
import { useEffect } from "react";
import { scrubMessage, scrubPage, type ErrorKind } from "@/lib/reliability/scrub";

const sent = new Set<string>();
let count = 0;

/** Sends one short, scrubbed line per distinct crash (at most 5 a page load). */
export function reportError(kind: ErrorKind, error: unknown) {
  try {
    const raw =
      error instanceof Error
        ? `${error.name}: ${error.message}`
        : typeof error === "string"
          ? error
          : JSON.stringify(error ?? "Unknown error");
    const message = scrubMessage(raw);
    const page = scrubPage(location.pathname);
    const key = kind + message + page;
    if (!message || sent.has(key) || count >= 5) return;
    // Browser-extension noise and cancelled requests are not app faults.
    if (/ResizeObserver loop|AbortError|chrome-extension:|Script error\.?$/.test(message)) return;
    sent.add(key);
    count++;
    const body = JSON.stringify({
      kind,
      message,
      page,
      version: process.env.NEXT_PUBLIC_APP_VERSION || "unknown",
    });
    void fetch("/api/client-error", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => {});
  } catch {
    /* Reporting must never break the page. */
  }
}

export default function ErrorReporter() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => reportError("error", e.error || e.message);
    const onRejection = (e: PromiseRejectionEvent) => reportError("unhandled", e.reason);
    addEventListener("error", onError);
    addEventListener("unhandledrejection", onRejection);
    return () => {
      removeEventListener("error", onError);
      removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
