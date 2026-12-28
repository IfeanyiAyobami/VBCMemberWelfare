"use client";

import { useTheme } from "./useTheme";

export default function ScreenTheme() {
  const [dark, setDark] = useTheme();
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={dark} onClick={() => setDark(!dark)}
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
