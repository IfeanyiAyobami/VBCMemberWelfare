"use client";
import { useCallback, useEffect, useState } from "react";
import "./leader-app.css";
import ServiceAttendance from "./ServiceAttendance";
import { SERVICE_KINDS, serviceLabel } from "@/lib/home-cell/services";
import { addDays, longDate, todayIso } from "@/lib/home-cell/leader-week";

// v4.17 — Coordinator: door-to-door dates, one-off rescheduled/cancelled dates, and corrections (migration 045).
type Override = { kind: string; service_date: string; cancelled: boolean; replaces_date: string | null; note: string | null };

export default function CoordinatorServices({ cells, dark, phone = false }: { cells: { id: string; name: string }[]; dark: boolean; phone?: boolean }) {
  const [tab, setTab] = useState<"dates" | "record">(phone ? "record" : "dates");
  const [over, setOver] = useState<Override[] | null>(null);
  const [f, setF] = useState({ action: "add", kind: "door_to_door", date: "", note: "" });
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const today = todayIso();
  const load = useCallback(async () => {
    const r = await fetch(`/api/home-cell/service-dates?from=${addDays(today, -120)}&to=${addDays(today, 200)}`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setErr(d.message || "Dates unavailable.");
    setOver(d.overrides || []);
  }, [today]);
  useEffect(() => { void load(); }, [load]);
  async function send(body: Record<string, string>, done: string) {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const r = await fetch("/api/home-cell/service-dates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(d.message || "Not saved.");
      await load();
      setMsg(done);
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Not saved.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  const Header = ({ sub }: { sub: string; back?: string; onBack?: () => void }) => <p className="cx-note">{sub}</p>;
  return (
    <div className={"aq" + (phone ? " hs" : "")}>
      {phone ? (
        <div className="hs-seg2" role="tablist" aria-label="Church services">
          <button role="tab" aria-selected={tab === "record"} onClick={() => setTab("record")}>Take attendance</button>
          <button role="tab" aria-selected={tab === "dates"} onClick={() => setTab("dates")}>Set dates</button>
        </div>
      ) : (
        <div className="cx-tabs" role="tablist" aria-label="Church services">
          <button role="tab" aria-selected={tab === "dates"} onClick={() => setTab("dates")}>Dates</button>
          <button role="tab" aria-selected={tab === "record"} onClick={() => setTab("record")}>Record or correct</button>
        </div>
      )}
      {tab === "dates" && (
        <>
          <p className="cx-note">
            Sunday, Tuesday and Thursday services, Leadership Training (third Saturday) and Home Cell evangelism (fifth Sunday) are
            worked out automatically. Set the door-to-door date each month here, or add/cancel a one-off date.
          </p>
          <div aria-live="polite">{msg && <p className="cx-note aq-ok">{msg}</p>}</div>
          {err && <p className="cx-alert" role="alert">{err}</p>}
          <form
            className="cx-card cx-pad aq-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await send(f, f.action === "cancel" ? `${serviceLabel(f.kind)} on ${longDate(f.date)} cancelled.` : `${serviceLabel(f.kind)} set for ${longDate(f.date)}.`))
                setF({ ...f, date: "", note: "" });
            }}
          >
            <label className="cx-field" htmlFor="sd-action">What do you want to do?</label>
            <select id="sd-action" className="cx-input" value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })}>
              <option value="add">Add a date (door-to-door or rescheduled)</option>
              <option value="cancel">Cancel a date</option>
            </select>
            <label className="cx-field" htmlFor="sd-kind">Service</label>
            <select id="sd-kind" className="cx-input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
              {SERVICE_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <label className="cx-field" htmlFor="sd-date">Date</label>
            <input id="sd-date" className="cx-input" type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
            <label className="cx-field" htmlFor="sd-note">Note (optional)<i>For example: moved because of the convention</i></label>
            <input id="sd-note" className="cx-input" maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
            <div className="aq-actions"><button className="cx-btn navy" disabled={busy || !f.date}>{f.action === "cancel" ? "Cancel this date" : "Save date"}</button></div>
          </form>
          <section className="cx-card cx-pad">
            <h2 className="cx-bt" style={{ fontSize: 18 }}>Dates you have set</h2>
            {over === null && <p className="cx-empty">Loading…</p>}
            {over && !over.length && <p className="cx-empty">No door-to-door or one-off dates yet.</p>}
            <ul className="aq-list">
              {over?.map((o) => (
                <li key={o.kind + o.service_date} className="aq-top">
                  <span>
                    <strong>{serviceLabel(o.kind)}</strong> · {longDate(o.service_date)} {o.cancelled ? <span className="aq-chip">Cancelled</span> : <span className="aq-chip assigned">Added</span>}
                    {o.note ? <><br /><small className="cx-muted">{o.note}</small></> : null}
                  </span>
                  <button className="cx-btn sm" disabled={busy} onClick={() => send({ action: "remove", kind: o.kind, date: o.service_date }, "Date change removed.")}>Undo</button>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      {tab === "record" && phone && <ServiceAttendance cells={cells} Header={Header} onBack={() => setTab("dates")} phone />}
      {tab === "record" && !phone && (
        <div className={"lx-app lx-embed" + (dark ? " lx-dark" : "")}>
          <div className="lx-screen">
            <ServiceAttendance cells={cells} Header={Header} onBack={() => setTab("dates")} />
          </div>
        </div>
      )}
    </div>
  );
}
