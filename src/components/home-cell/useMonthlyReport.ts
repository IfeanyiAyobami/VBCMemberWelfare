"use client";
import { useEffect, useState } from "react";
import { fetchMonth } from "@/lib/home-cell/month-data";
import type { WorkspaceData } from "@/lib/home-cell/model";
import type { Extras } from "@/lib/home-cell/extras";
export function useMonthlyReport(month: string | null, revision = 0) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    month: string;
    data: WorkspaceData;
    extras: Extras;
  } | null>(null);
  const [failure, setFailure] = useState<{
    month: string;
    message: string;
  } | null>(null);
  const [pending, setPending] = useState(true);
  useEffect(() => {
    if (!month) return;
    const control = new AbortController();
    setResult(null);
    setFailure(null);
    setPending(true);
    void fetchMonth(month, control.signal)
      .then((r) => {
        if (!control.signal.aborted) setResult({ month, ...r });
      })
      .catch((e) => {
        if (!control.signal.aborted)
          setFailure({
            month,
            message:
              e instanceof Error ? e.message : "Could not load the month.",
          });
      })
      .finally(() => {
        if (!control.signal.aborted) setPending(false);
      });
    return () => control.abort();
  }, [month, revision, attempt]);
  return {
    value: !pending && result?.month === month ? result : null,
    error: !pending && failure?.month === month ? failure.message : "",
    retry: () => setAttempt((n) => n + 1),
  };
}
