"use client";

import { useEffect, useState } from "react";
import { THEME_STORAGE_KEY } from "@/lib/theme.js";

/** Standalone pages use the same setting as their parent workspace. */
export default function ScreenTheme({ home }: {
  home?: { dark: boolean; setDark: (dark: boolean) => void }
}) {
  const [officeDark, setOfficeDark] = useState(true);
  const isOffice = !home;
  useEffect(() => {
    if (!isOffice) return;
    const root = document.documentElement;
    const sync = () => setOfficeDark(root.dataset.theme === "dark");
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, [isOffice]);
  const dark = home?.dark ?? officeDark;
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  function toggle() {
    const value = dark ? "light" : "dark";
    if (home) home.setDark(!dark);
    else document.documentElement.dataset.theme = value;
    try {
      localStorage.setItem(home ? "hco-reference-theme" : THEME_STORAGE_KEY, value);
    } catch { /* This screen still works if storage is disabled. */ }
  }
  return (
    <button type="button" aria-label={label} title={label} onClick={toggle}
      style={{display:"inline-grid",placeItems:"center",width:48,height:48,padding:0,flex:"none",
        borderRadius:"50%",border:"1px solid currentColor",cursor:"pointer",
        background:dark ? "#11166a" : "#fff", color:dark ? "#fff" : "#000956"}}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        {dark ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></> :
          <path d="M21 13a9 9 0 0 1-10-10 9 9 0 1 0 10 10Z"/>}
      </svg>
    </button>
  );
}
