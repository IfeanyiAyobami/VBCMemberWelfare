"use client";
import { useEffect } from "react";

/** Registers the service worker (production only) and remembers which part of the app this is. */
export default function AppInstall() {
  useEffect(() => {
    try {
      const p = location.pathname;
      const home = p.startsWith("/home-cell")
        ? "/home-cell"
        : p.startsWith("/followups")
          ? "/followups"
          : p.startsWith("/member")
            ? "/member"
            : p.startsWith("/cfc")
              ? "/cfc"
              : /^\/(overview|today|members|guests|celebrations|programmes|converts|care-teams)/.test(p)
                ? "/overview"
                : null;
      if (home) localStorage.setItem("vbc-app-home", home);
    } catch {
      /* storage blocked: the icon opens the start page */
    }
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);
  return null;
}
