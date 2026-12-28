"use client";
import { useEffect } from "react";
import { reportError } from "@/components/ErrorReporter";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => reportError("render", error), [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 24 }}>
        <h1 style={{ fontSize: 22 }}>Something went wrong</h1>
        <p>The problem has been reported. Please try again.</p>
        <button type="button" onClick={reset} style={{ padding: "10px 16px" }}>
          Try again
        </button>
      </body>
    </html>
  );
}
