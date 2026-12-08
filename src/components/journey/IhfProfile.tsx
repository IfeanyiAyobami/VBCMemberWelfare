"use client";
import { useEffect, useState } from "react";
import "./care-v417.css";

// v4.17 — new member / IHF (In-house Friend) details. Unknown stays "Not recorded" (migration 044).
type Profile = {
  member_id: string;
  ftf_group?: string | null;
  entered_ihf_on?: string | null;
  born_again: "yes" | "no" | "not_recorded";
  activity_team?: string | null;
  fellowship_group?: string | null;
  still_in_church: "yes" | "no" | "not_recorded";
  alt_contact?: string | null;
  practical_notes?: string | null;
  version: number;
  direct_joining?: boolean;
  direct_joining_reason?: string | null;
};
const YN: [string, string][] = [
  ["not_recorded", "Not recorded"],
  ["yes", "Yes"],
  ["no", "No"],
];
const yn = (v?: string) => YN.find(([k]) => k === v)?.[1] || "Not recorded";
const shown = (v?: string | null) => (v && v.trim() ? v : "Not recorded");

export default function IhfProfile({ memberId, joined, canEdit }: { memberId: string; joined: boolean; canEdit: boolean }) {
  const [p, setP] = useState<Profile | null>(null);
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [off, setOff] = useState(false);
  const [svc, setSvc] = useState<Record<string, { came: number; absent: number; last: string | null }> | null>(null);

  async function load() {
    setErr("");
    const r = await fetch("/api/journey/profile?memberId=" + memberId, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (r.status === 503 && /migration/i.test(d.message || "")) return setOff(true);
    if (!r.ok) return setErr(d.message || "Details unavailable.");
    setP(d);
  }
  useEffect(() => {
    void fetch("/api/journey/service-summary?memberId=" + memberId, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setSvc(d?.kinds || null))
      .catch(() => setSvc(null));
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memberId]);

  function start() {
    if (!p) return;
    setForm({
      ftf_group: p.ftf_group || "",
      entered_ihf_on: p.entered_ihf_on || "",
      born_again: p.born_again,
      activity_team: p.activity_team || "",
      fellowship_group: p.fellowship_group || "",
      still_in_church: p.still_in_church,
      alt_contact: p.alt_contact || "",
      practical_notes: p.practical_notes || "",
    });
    setMsg("");
    setEdit(true);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!p) return;
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/journey/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId, data: { ...form, version: p.version } }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(d.message || "Not saved.");
      setP({ ...p, ...d });
      setEdit(false);
      setMsg("Details saved.");
    } catch (x) {
      setErr(x instanceof Error ? x.message : "Not saved.");
    } finally {
      setBusy(false);
    }
  }
  if (off) return null;
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <section className="cv-card" aria-label="New member details">
      <div className="cv-row" style={{ justifyContent: "space-between" }}>
        <h3>
          New member details {joined && <span className="cv-chip ihf">IHF</span>}{" "}
          {p?.direct_joining && <span className="cv-chip warn">Direct joining</span>}
        </h3>
        {canEdit && p && !edit && (
          <button className="cv-btn" onClick={start}>
            Edit details
          </button>
        )}
      </div>
      <div aria-live="polite">{msg && <p className="cv-ok">{msg}</p>}</div>
      {err && (
        <p className="cv-alert" role="alert">
          {err}
        </p>
      )}
      {!p && !err && <p className="cv-muted">Loading…</p>}
      {p && !edit && (
        <dl className="cv-facts">
          {p.direct_joining && (
            <div>
              <dt>Why direct joining</dt>
              <dd>{p.direct_joining_reason}</dd>
            </div>
          )}
          <div><dt>FTF group</dt><dd>{p.ftf_group ? "Group " + p.ftf_group : "Not recorded"}</dd></div>
          <div><dt>Entered IHF care</dt><dd>{shown(p.entered_ihf_on)}</dd></div>
          <div><dt>Born again</dt><dd>{yn(p.born_again)}</dd></div>
          <div><dt>Ministry / activity team</dt><dd>{shown(p.activity_team)}</dd></div>
          <div><dt>Fellowship group</dt><dd>{shown(p.fellowship_group)}</dd></div>
          <div><dt>Still connected to church</dt><dd>{yn(p.still_in_church)}</dd></div>
          {(["sunday", "tuesday", "thursday"] as const).map((k) => (
            <div key={k}>
              <dt>{{ sunday: "Sunday service", tuesday: "Tuesday service", thursday: "Thursday service" }[k]} (90 days)</dt>
              <dd>{svc?.[k] ? `Came ${svc[k].came} · absent ${svc[k].absent}` : "Not recorded"}</dd>
            </div>
          ))}
          <div><dt>Other contact</dt><dd>{shown(p.alt_contact)}</dd></div>
          <div><dt>Circumstances / remarks</dt><dd>{shown(p.practical_notes)}</dd></div>
        </dl>
      )}
      {p && edit && (
        <form className="cv-grid" onSubmit={save}>
          <div className="cv-grid two">
            <label className="cv-field">
              FTF group
              <select value={form.ftf_group} onChange={set("ftf_group")}>
                <option value="">Not recorded</option>
                {["A", "B", "C", "D"].map((g) => (
                  <option key={g} value={g}>Group {g}</option>
                ))}
              </select>
            </label>
            <label className="cv-field">
              Date entered IHF care
              <input type="date" value={form.entered_ihf_on} onChange={set("entered_ihf_on")} />
            </label>
            <label className="cv-field">
              Born again?
              <select value={form.born_again} onChange={set("born_again")}>
                {YN.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label className="cv-field">
              Still connected to church?
              <small>Not reachable by phone is not the same as “No”.</small>
              <select value={form.still_in_church} onChange={set("still_in_church")}>
                {YN.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label className="cv-field">
              Ministry / activity team
              <input value={form.activity_team} maxLength={200} onChange={set("activity_team")} />
            </label>
            <label className="cv-field">
              Fellowship group
              <input value={form.fellowship_group} maxLength={200} onChange={set("fellowship_group")} />
            </label>
          </div>
          <label className="cv-field">
            Other contact (only if they gave it)
            <input value={form.alt_contact} maxLength={300} onChange={set("alt_contact")} />
          </label>
          <label className="cv-field">
            Circumstances / remarks
            <small>For example work shifts, travel or illness. Write facts only.</small>
            <textarea value={form.practical_notes} maxLength={2000} onChange={set("practical_notes")} />
          </label>
          <div className="cv-row">
            <button type="button" className="cv-btn" disabled={busy} onClick={() => setEdit(false)}>
              Cancel
            </button>
            <button className="cv-btn primary" disabled={busy}>
              {busy ? "Saving…" : "Save details"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
