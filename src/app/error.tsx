"use client";
import { useEffect } from "react";
import "@/components/admin/admin.css";
import { reportError } from "@/components/ErrorReporter";

export default function ScreenError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => reportError("render", error), [error]);
  return (
    <main className="app-crash" role="alert">
      <h1>Something went wrong on this screen</h1>
      <p>
        Your saved work is safe. The problem has been reported to the Church
        Office. Try again, or go back to the start.
      </p>
      <div className="app-crash-actions">
        <button type="button" className="btn primary" onClick={reset}>
          Try again
        </button>
        <a className="btn" href="/">
          Go to the start
        </a>
      </div>
    </main>
  );
}
