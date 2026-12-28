"use client";
import { useEffect, useMemo, useState } from "react";
import ScreenTheme from "../ScreenTheme";
import { qrSvg } from "@/lib/qr/qr";
import "../reconciliation/links.css";
import "./admin.css";

const KEY = "vbc-guest-poster";
type Saved = { url: string; title: string; line: string };
const DEFAULT: Saved = {
  url: "https://vinebranchchurch.org/",
  title: "New here? Welcome!",
  line: "Scan with your phone camera to tell us you visited. It takes one minute.",
};

/** v4.22: a printable poster with a QR code that opens the church's guest form. */
export default function GuestPoster() {
  const [v, setV] = useState<Saved>(DEFAULT);
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || "null");
      if (s && typeof s.url === "string") setV({ ...DEFAULT, ...s });
    } catch {
      /* first use */
    }
  }, []);
  const save = (patch: Partial<Saved>) =>
    setV((x) => {
      const n = { ...x, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(n));
      } catch {
        /* not kept */
      }
      return n;
    });
  const valid = /^https:\/\/[^\s/$.?#].[^\s]*$/i.test(v.url) && v.url.length <= 300;
  const svg = useMemo(() => (valid ? qrSvg(v.url) : ""), [v.url, valid]);
  const shown = v.url.replace(/^https:\/\//, "").replace(/\/$/, "");
  function download() {
    const blob = new Blob([svg], { type: "image/svg+xml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "vbc-guest-qr.svg";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <main className="rl rl-page gp">
      <div className="rl-stack gp-controls">
        <div className="rl-head">
          <a href="/overview">← Church Office</a>
          <ScreenTheme />
        </div>
        <header>
          <small>CHURCH OFFICE</small>
          <h1>Guest QR poster</h1>
          <p>
            Print this for the welcome desk and the doors. Visitors scan it and
            fill the guest form on their own phones, so there are fewer paper
            cards to type in. Their answers arrive in Guest cards as usual.
          </p>
        </header>
        <section className="pv-card">
          <label>
            Guest form web address
            <input
              type="url"
              inputMode="url"
              maxLength={300}
              value={v.url}
              onChange={(e) => save({ url: e.target.value.trim() })}
              placeholder="https://vinebranchchurch.org/…"
            />
            <small>The page on the church website with the guest form. Open it on your phone first to check.</small>
          </label>
          {!valid && <p role="alert">Enter a full web address starting with https://</p>}
          <label>
            Heading
            <input maxLength={40} value={v.title} onChange={(e) => save({ title: e.target.value })} />
          </label>
          <label>
            Line under the code
            <input maxLength={110} value={v.line} onChange={(e) => save({ line: e.target.value })} />
          </label>
          <div className="gp-actions">
            <button type="button" className="gp-print" disabled={!valid} onClick={() => window.print()}>
              Print poster
            </button>
            <button type="button" disabled={!valid} onClick={download}>
              Download QR image
            </button>
            {valid && (
              <a href={v.url} target="_blank" rel="noreferrer">
                Test the link
              </a>
            )}
          </div>
        </section>
      </div>
      {valid && (
        <article className="gp-poster" aria-label="Poster preview">
          <img src="/assets/image-7d4e31b34082.png" alt="" className="gp-logo" />
          <p className="gp-church">VINE BRANCH CHURCH</p>
          <h2>{v.title}</h2>
          <div className="gp-qr" role="img" aria-label={"QR code for " + shown} dangerouslySetInnerHTML={{ __html: svg }} />
          <p className="gp-line">{v.line}</p>
          <p className="gp-url">{shown}</p>
        </article>
      )}
    </main>
  );
}
