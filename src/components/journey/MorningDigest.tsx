"use client";
import { useEffect, useState } from "react";
import "./first-contact.css";

type S = { live: boolean; joined: boolean; phone: string | null };

/** v4.22: a Friend chooses a 7am WhatsApp reminder on their own phone. */
export default function MorningDigest() {
  const [s, setS] = useState<S>();
  const [phone, setPhone] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch("/api/journey/digest", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && typeof d.joined === "boolean" && setS(d))
      .catch(() => {});
  }, []);
  if (!s) return null;
  async function send(op: "join" | "leave") {
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/journey/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op, phone }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setMsg(d.message || "Please try again.");
      else {
        setS(d);
        setPhone("");
        setMsg(op === "join" ? "Done. You'll get a short message at 7am on days people are waiting." : "Morning reminders are off.");
      }
    } catch {
      setMsg("No network. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="fm-card md-card" aria-labelledby="md-h">
      <h2 id="md-h">Morning reminder on WhatsApp</h2>
      <p className="fm-muted">
        One short message at 7am, only on days people are waiting for you, like “3 people to
        contact today”. It never includes their names.
      </p>
      {!s.live && <p className="md-pilot">The church hasn&rsquo;t switched this on yet. You can sign up now.</p>}
      {s.joined ? (
        <>
          <p>
            <b>On</b> · to your WhatsApp {s.phone}
          </p>
          <button type="button" className="fm-link" disabled={busy} onClick={() => send("leave")}>
            Turn off
          </button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send("join");
          }}
        >
          <label>
            Your WhatsApp number
            <input type="tel" inputMode="tel" autoComplete="tel" maxLength={16} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0803 555 0199" />
          </label>
          <button type="submit" className="fm-save" disabled={busy || phone.replace(/\D/g, "").length < 10}>
            {busy ? "Saving…" : "Send me a morning reminder"}
          </button>
        </form>
      )}
      {msg && <p role="status">{msg}</p>}
    </section>
  );
}
