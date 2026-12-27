"use client";
import ScreenTheme from "@/components/ScreenTheme";
import { useCallback, useEffect, useRef, useState } from "react";
import "./care-v417.css";
import ImportCare from "./ImportCare";

// v4.17 — recent-convert care by Follow Through counsellors (migration 044).
// Conversion is a spiritual milestone: nothing here records church membership, CFC or baptism.
type Item = {
  id: string;
  member_id: string;
  name: string;
  status: "active" | "paused" | "completed" | "closed";
  started_on: string;
  converted_on: string | null;
  converted_on_exact: boolean | null;
  event_source: string | null;
  counsellor_id: string | null;
  counsellor: string | null;
  group: string | null;
  age_recorded: number | null;
  age_recorded_on: string | null;
  source: string;
  next_action_on: string | null;
  next_action: string | null;
  review_note: string | null;
  version: number;
  gender: string | null;
  address: string | null;
  phone: string | null;
  contact_paused: boolean;
  official_member: boolean;
  visitor_friend: string | null;
  last_contact: string | null;
  overdue: boolean;
};
type Detail = Item & {
  events: { id: string; kind: string; happened_at: string; method: string | null; outcome: string | null; step_key: string | null; note: string | null; detail: Record<string, unknown>; by: string | null }[];
  steps: { key: string; label: string; due_on: string; approved: boolean; done_on: string | null }[];
};
type ListData = { coordinator: boolean; items: Item[]; counts: Record<string, number | null>; counsellors: { id: string; name: string }[] | null; steps?: { key: string; label: string; days: number; sort: number; active: boolean }[] | null };
type Filter = "mine" | "unassigned" | "overdue" | "all" | "completed";
const lagosToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
const day = (v?: string | null) =>
  v
    ? new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" }).format(new Date(v.length === 10 ? v + "T12:00:00Z" : v))
    : "Not recorded";
const METHODS: [string, string][] = [["call", "Phone call"], ["whatsapp", "WhatsApp"], ["sms", "SMS"], ["visit", "Home visit"], ["in_church", "Saw them in church"], ["other", "Other"]];
const OUTCOMES: [string, string][] = [["reached", "Spoke with them"], ["no_answer", "No answer"], ["unreachable", "Number not reachable"], ["callback", "Asked to call back"], ["no_further_contact", "Asked us to stop contacting them"]];
const label = (list: [string, string][], v: string | null) => list.find(([k]) => k === v)?.[1] || v || "";
const STATUS: Record<string, string> = { active: "Active", paused: "Paused", completed: "Completed", closed: "Closed" };

function useSender() {
  const pending = useRef<{ body: string; id: string } | null>(null);
  return async (action: string, data: Record<string, unknown>) => {
    const body = JSON.stringify({ action, data });
    // The same unsent form keeps its request key, so a retry after a dropped connection never saves twice.
    if (!pending.current || pending.current.body !== body) pending.current = { body, id: crypto.randomUUID() };
    const r = await fetch("/api/journey/converts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, data, requestId: pending.current.id }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(d.message || "Not saved. Try again.");
    pending.current = null;
    return d;
  };
}

export default function ConvertCare() {
  const [filter, setFilter] = useState<Filter>("mine");
  const [search, setSearch] = useState("");
  const [list, setList] = useState<ListData | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editingSteps, setEditingSteps] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const send = useSender();

  const load = useCallback(async () => {
    setErr("");
    try {
      const r = await fetch(`/api/journey/converts?filter=${filter}&search=${encodeURIComponent(search.trim())}`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(d.message || "Convert care is unavailable.");
      setList(d);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Convert care is unavailable.");
    }
  }, [filter, search]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);
  useEffect(()=>{const id=new URLSearchParams(location.search).get("case");if(id && /^[0-9a-f-]{36}$/i.test(id)) setOpen(id)},[]);
  // Coordinators open on the full list.
  const firstLoad = useRef(true);
  useEffect(() => {
    if (list && firstLoad.current) {
      firstLoad.current = false;
      if (list.coordinator && filter === "mine" && !list.items.length) setFilter("all");
    }
  }, [list, filter]);

  if (open)
    return (
      <main className="cv-app">
        <div className="cv-wrap">
          <ConvertDetail
            id={open}
            coordinator={!!list?.coordinator}
            counsellors={list?.counsellors || []}
            send={send}
            onBack={() => {
              setOpen(null);
              void load();
            }}
          />
        </div>
      </main>
    );
  return (
    <main className="cv-app">
      <div className="cv-wrap">
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><a className="cv-back" href="/followups">← Follow Through</a><ScreenTheme /></div>
        <div className="cv-top">
          <div>
            <h1 className="cv-title">Recent converts</h1>
            <p className="cv-sub">People who recently became born again. This is not church membership.</p>
          </div>
          <button className="cv-btn primary" onClick={() => { setAdding(!adding); setMsg(""); }} aria-expanded={adding}>
            {adding ? "Close" : "Add a recent convert"}
          </button>
        </div>
        <div aria-live="polite">{msg && <p className="cv-ok">{msg}</p>}</div>
        {err && <p className="cv-alert" role="alert">{err}</p>}
        {adding && (
          <AddConvert
            coordinator={!!list?.coordinator}
            counsellors={list?.counsellors || []}
            send={send}
            onSaved={(id, name) => {
              setAdding(false);
              setMsg(`${name} added to recent-convert care.`);
              void load();
              setOpen(id);
            }}
          />
        )}
        <div className="cv-tabs" role="tablist" aria-label="Which people">
          {([
            ["mine", "My people", list?.counts?.mine],
            ...(list?.coordinator ? [["unassigned", "No counsellor", list?.counts?.unassigned], ["all", "Everyone", null]] : []),
            ["overdue", "Overdue", list?.counts?.overdue],
            ["completed", "Finished", null],
          ] as [Filter, string, number | null | undefined][]).map(([k, l, n]) => (
            <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}>
              {l}{typeof n === "number" ? ` (${n})` : ""}
            </button>
          ))}
        </div>
        <label className="cv-field">
          <span className="cv-sr">Search recent converts</span>
          <input placeholder="Search by name" value={search} maxLength={120} onChange={(e) => setSearch(e.target.value)} />
        </label>
        {!list && !err && <p className="cv-empty">Loading…</p>}
        {list && !list.items.length && <p className="cv-empty">Nobody here.</p>}
        <ul className="cv-list">
          {list?.items.map((it) => (
            <li key={it.id}>
              <button className="cv-item" onClick={() => setOpen(it.id)}>
                <strong>{it.name}</strong>
                <span className="cv-row">
                  <span className="cv-chip convert">Recent convert · {it.converted_on ? day(it.converted_on) + (it.converted_on_exact === false ? " (about)" : "") : "date not recorded"}</span>
                  {it.official_member && <span className="cv-chip ihf">IHF</span>}
                  {it.overdue && <span className="cv-chip overdue">Overdue</span>}
                  {it.status !== "active" && <span className="cv-chip">{STATUS[it.status]}</span>}
                </span>
                <span>
                  {it.counsellor ? "Counsellor: " + it.counsellor : "No counsellor yet"}
                  {it.group ? " · Group " + it.group : ""}
                  {it.next_action_on && it.status === "active" ? " · Next: " + day(it.next_action_on) : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {list?.coordinator && <ImportCare onDone={() => void load()} />}
        {list?.coordinator && (
          <section className="cv-card">
            <div className="cv-row" style={{ justifyContent: "space-between" }}>
              <h2>Check-up checklist</h2>
              <button className="cv-btn" onClick={() => setEditingSteps(!editingSteps)} aria-expanded={editingSteps}>
                {editingSteps ? "Close" : "Edit checklist"}
              </button>
            </div>
            <p className="cv-muted">Approved by the church on 8 December 2026. Ticks already recorded are kept if you change it.</p>
            {editingSteps && <StepsEditor initial={list.steps || []} send={send} onSaved={() => { setEditingSteps(false); setMsg("Checklist saved."); void load(); }} />}
          </section>
        )}
      </div>
    </main>
  );
}

function AddConvert({ coordinator, counsellors, send, onSaved }: { coordinator: boolean; counsellors: { id: string; name: string }[]; send: ReturnType<typeof useSender>; onSaved: (id: string, name: string) => void }) {
  const [f, setF] = useState<Record<string, string>>({ exact: "unknown", consent: "" });
  const [matches, setMatches] = useState<{ id: string; name: string; status: string; same_phone: boolean; same_name: boolean; open_convert_care: boolean }[] | null>(null);
  const [useId, setUseId] = useState("");
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  async function check() {
    if (!(f.phone || "").trim() && !(f.last || "").trim()) return;
    const r = await fetch(`/api/journey/converts?matches=1&phone=${encodeURIComponent(f.phone || "")}&first=${encodeURIComponent(f.first || "")}&last=${encodeURIComponent(f.last || "")}`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (r.ok) setMatches(d.matches || []);
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!useId && !f.consent) return setErr("Choose whether they agreed to be contacted.");
    setBusy(true);
    try {
      const d = await send("start", {
        ...(useId
          ? { memberId: useId }
          : { first: f.first, last: f.last, phone: f.phone, gender: f.gender || "", address: f.address, contactConsent: f.consent === "yes", sharedPhone: shared }),
        convertedOn: f.convertedOn || "",
        convertedOnExact: f.exact === "exact" ? true : f.exact === "approx" ? false : null,
        eventSource: f.eventSource || "",
        age: f.age || "",
        group: f.group || "",
        counsellorId: coordinator ? f.counsellor || "" : "",
        note: f.note || "",
      });
      onSaved(d.id, useId ? matches?.find((m) => m.id === useId)?.name || "They have been" : `${f.first} ${f.last}`);
    } catch (x) {
      setErr(x instanceof Error ? x.message : "Not saved.");
      if (x instanceof Error && /phone number/.test(x.message)) void check();
    } finally {
      setBusy(false);
    }
  }
  const phoneClash = !!matches?.some((m) => m.same_phone);
  return (
    <form className="cv-card" onSubmit={submit} aria-label="Add a recent convert">
      <h2>Add a recent convert</h2>
      {err && <p className="cv-alert" role="alert">{err}</p>}
      <div className="cv-grid two">
        <label className="cv-field">First name<input required={!useId} disabled={!!useId} value={f.first || ""} maxLength={80} onChange={set("first")} onBlur={check} /></label>
        <label className="cv-field">Surname<input required={!useId} disabled={!!useId} value={f.last || ""} maxLength={80} onChange={set("last")} onBlur={check} /></label>
        <label className="cv-field">Phone<small>Leave blank if they gave none.</small><input inputMode="tel" disabled={!!useId} value={f.phone || ""} maxLength={30} onChange={(e) => { set("phone")(e); setShared(false); }} onBlur={check} /></label>
        <label className="cv-field">Gender
          <select disabled={!!useId} value={f.gender || ""} onChange={set("gender")}>
            <option value="">Not recorded</option><option value="Female">Female</option><option value="Male">Male</option>
          </select>
        </label>
      </div>
      {!!matches?.length && (
        <fieldset className="cv-card" style={{ background: "var(--vb-surface-2)" }}>
          <legend className="cv-muted">Is this someone we already know?</legend>
          {matches.map((m) => (
            <div key={m.id} className="cv-choice"><label>
                <input type="radio" name="match" checked={useId === m.id} onChange={() => setUseId(m.id)} disabled={m.open_convert_care} />
                {m.name} · {m.status}{m.same_phone ? " · same phone" : ""}{m.same_name ? " · same name" : ""}{m.open_convert_care ? " · already in convert care" : ""}
              </label>
            </div>
          ))}
          <div className="cv-choice"><label><input type="radio" name="match" checked={!useId} onChange={() => setUseId("")} /> No, this is a different person</label></div>
          {!useId && phoneClash && (
            <div className="cv-choice"><label><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} /> They share this phone with that person (it is saved as “other contact”, not merged)</label></div>
          )}
        </fieldset>
      )}
      {!useId && (
        <>
          <label className="cv-field">Where they live<small>Area and a landmark, if they gave it.</small><input value={f.address || ""} maxLength={300} onChange={set("address")} /></label>
          <fieldset className="cv-field" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend>Did they agree to be contacted?</legend>
            <div className="cv-choice">
              <label><input type="radio" name="consent" checked={f.consent === "yes"} onChange={() => setF((x) => ({ ...x, consent: "yes" }))} /> Yes</label>
              <label><input type="radio" name="consent" checked={f.consent === "no"} onChange={() => setF((x) => ({ ...x, consent: "no" }))} /> No / not asked</label>
            </div>
          </fieldset>
        </>
      )}
      <div className="cv-grid two">
        <label className="cv-field">Date they became born again<input type="date" max={lagosToday()} value={f.convertedOn || ""} onChange={set("convertedOn")} /></label>
        <fieldset className="cv-field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend>Is that date exact?</legend>
          <div className="cv-choice">
            {[["exact", "Exact"], ["approx", "About"], ["unknown", "Not sure"]].map(([k, l]) => (
              <label key={k}><input type="radio" name="exact" checked={f.exact === k} onChange={() => setF((x) => ({ ...x, exact: k }))} /> {l}</label>
            ))}
          </div>
        </fieldset>
        <label className="cv-field">Event or service<input value={f.eventSource || ""} maxLength={200} placeholder="For example: Sunday service" onChange={set("eventSource")} /></label>
        <label className="cv-field">Age (as they told you)<small>We never work out a birthday from this.</small><input inputMode="numeric" value={f.age || ""} maxLength={3} onChange={(e) => setF((x) => ({ ...x, age: e.target.value.replace(/\D/g, "") }))} /></label>
        <label className="cv-field">Group
          <select value={f.group || ""} onChange={set("group")}><option value="">Not recorded</option>{["A", "B", "C", "D"].map((g) => <option key={g} value={g}>Group {g}</option>)}</select>
        </label>
        {coordinator && (
          <label className="cv-field">Counsellor
            <select value={f.counsellor || ""} onChange={set("counsellor")}><option value="">Choose later</option>{counsellors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </label>
        )}
      </div>
      <label className="cv-field">Prayer or support notes<textarea value={f.note || ""} maxLength={2000} onChange={set("note")} /></label>
      <button className="cv-btn primary" disabled={busy}>{busy ? "Saving…" : "Start convert care"}</button>
    </form>
  );
}

function ConvertDetail({ id, coordinator, counsellors, send, onBack }: { id: string; coordinator: boolean; counsellors: { id: string; name: string }[]; send: ReturnType<typeof useSender>; onBack: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [c, setC] = useState<Record<string, string>>({ method: "call", outcome: "reached" });
  const [note, setNote] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [pf, setPf] = useState<Record<string, string> | null>(null);
  const load = useCallback(async () => {
    const r = await fetch("/api/journey/converts?id=" + id, { cache: "no-store" });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) return setErr(x.message || "Unavailable.");
    setD(x);
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  async function act(action: string, data: Record<string, unknown>, done: string) {
    if (!d) return;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      await send(action, { id: d.id, version: d.version, ...data });
      await load();
      setMsg(done);
      return true;
    } catch (x) {
      setErr(x instanceof Error ? x.message : "Not saved.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  if (!d) return (<><div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><button className="cv-back" onClick={onBack}>← Back</button><ScreenTheme /></div>{err ? <p className="cv-alert" role="alert">{err}</p> : <p className="cv-empty">Loading…</p>}</>);
  const nowLocal = () => { const n = new Date(Date.now() - new Date().getTimezoneOffset() * 60000); return n.toISOString().slice(0, 16); };
  const active = d.status === "active";
  return (
    <>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><button className="cv-back" onClick={onBack}>← Back to recent converts</button><ScreenTheme /></div>
      <section className="cv-card">
        <h1 className="cv-title" style={{ fontSize: 32 }}>{d.name}</h1>
        <div className="cv-row">
          <span className="cv-chip convert">Recent convert</span>
          {d.official_member && <span className="cv-chip ihf">IHF · official member</span>}
          <span className={"cv-chip " + (d.overdue ? "overdue" : active ? "ok" : "")}>{d.overdue ? "Overdue" : STATUS[d.status]}</span>
        </div>
        <div aria-live="polite">{msg && <p className="cv-ok">{msg}</p>}</div>
        {err && <p className="cv-alert" role="alert">{err}</p>}
        <dl className="cv-facts">
          <div><dt>Became born again</dt><dd>{d.converted_on ? day(d.converted_on) + (d.converted_on_exact === false ? " (approximate)" : d.converted_on_exact === null ? " (not sure if exact)" : "") : "Not recorded"}</dd></div>
          <div><dt>Event</dt><dd>{d.event_source || "Not recorded"}</dd></div>
          <div><dt>Counsellor</dt><dd>{d.counsellor || "Not assigned yet"}</dd></div>
          <div><dt>Group</dt><dd>{d.group ? "Group " + d.group : "Not recorded"}</dd></div>
          <div><dt>Age (as recorded)</dt><dd>{d.age_recorded != null ? `${d.age_recorded} (recorded ${day(d.age_recorded_on)})` : "Not recorded"}</dd></div>
          <div><dt>Gender</dt><dd>{d.gender || "Not recorded"}</dd></div>
          <div><dt>Phone</dt><dd>{d.phone ? <a href={"tel:" + d.phone}>{d.phone}</a> : d.contact_paused ? "Contact paused" : "Not recorded"}</dd></div>
          <div><dt>Lives at</dt><dd>{d.address || "Not recorded"}</dd></div>
          <div><dt>Visitor / member Friend</dt><dd>{d.visitor_friend || "None"}</dd></div>
          <div><dt>Next step</dt><dd>{d.next_action_on ? day(d.next_action_on) + (d.next_action ? " · " + d.next_action : "") : "Not set"}</dd></div>
          {d.review_note && <div><dt>Review note</dt><dd>{d.review_note}</dd></div>}
        </dl>
        {!pf ? (
          <button className="cv-btn" onClick={() => setPf({ convertedOn: d.converted_on || "", exact: d.converted_on_exact === true ? "exact" : d.converted_on_exact === false ? "approx" : "unknown", eventSource: d.event_source || "", group: d.group || "", age: d.age_recorded?.toString() || "", nextOn: d.next_action_on || "", nextAction: d.next_action || "" })}>Edit these details</button>
        ) : (
          <form className="cv-grid" onSubmit={async (e) => { e.preventDefault(); if (await act("profile", { convertedOn: pf.convertedOn, convertedOnExact: pf.exact === "exact" ? true : pf.exact === "approx" ? false : null, eventSource: pf.eventSource, group: pf.group, age: pf.age, nextOn: pf.nextOn, nextAction: pf.nextAction }, "Details saved.")) setPf(null); }}>
            <div className="cv-grid two">
              <label className="cv-field">Date born again<input type="date" max={lagosToday()} value={pf.convertedOn} onChange={(e) => setPf({ ...pf, convertedOn: e.target.value })} /></label>
              <label className="cv-field">Is it exact?<select value={pf.exact} onChange={(e) => setPf({ ...pf, exact: e.target.value })}><option value="exact">Exact</option><option value="approx">About</option><option value="unknown">Not sure</option></select></label>
              <label className="cv-field">Event or service<input value={pf.eventSource} maxLength={200} onChange={(e) => setPf({ ...pf, eventSource: e.target.value })} /></label>
              <label className="cv-field">Age (as told)<input inputMode="numeric" value={pf.age} maxLength={3} onChange={(e) => setPf({ ...pf, age: e.target.value.replace(/\D/g, "") })} /></label>
              <label className="cv-field">Group<select value={pf.group} onChange={(e) => setPf({ ...pf, group: e.target.value })}><option value="">Not recorded</option>{["A", "B", "C", "D"].map((g) => <option key={g} value={g}>Group {g}</option>)}</select></label>
              <label className="cv-field">Next check-up date<input type="date" min={lagosToday()} value={pf.nextOn} onChange={(e) => setPf({ ...pf, nextOn: e.target.value })} /></label>
            </div>
            <label className="cv-field">Next step<input value={pf.nextAction} maxLength={300} onChange={(e) => setPf({ ...pf, nextAction: e.target.value })} /></label>
            <div className="cv-row"><button type="button" className="cv-btn" onClick={() => setPf(null)}>Cancel</button><button className="cv-btn primary" disabled={busy}>Save details</button></div>
          </form>
        )}
      </section>

      <section className="cv-card">
        <h2>Checklist</h2>
        <ul className="cv-steps">
          {d.steps.map((s) => (
            <li key={s.key} className={s.done_on ? "done" : ""}>
              <span><strong>{s.label}</strong><br /><small>{s.done_on ? "Done " + day(s.done_on) : "Due " + day(s.due_on)}</small></span>
              <button className="cv-btn" disabled={busy} onClick={() => act("step", { step: s.key, undo: !!s.done_on }, s.done_on ? "Tick removed (kept in history)." : "Marked done.")}>
                {s.done_on ? "Undo" : "Mark done"}
              </button>
            </li>
          ))}
        </ul>
      </section>

      {active && (
        <form className="cv-card" aria-label="Record a check-up" onSubmit={async (e) => { e.preventDefault(); if (await act("checkup", { happenedAt: new Date(c.at || nowLocal()).toISOString(), method: c.method, outcome: c.outcome, note: c.note || "", nextOn: c.nextOn || "", nextAction: c.nextAction || "" }, "Check-up saved.")) setC({ method: "call", outcome: "reached" }); }}>
          <h2>Record a check-up</h2>
          {d.contact_paused && <p className="cv-muted">Contact is paused for this person. You can still record seeing them in church.</p>}
          <div className="cv-grid two">
            <label className="cv-field">How<select value={c.method} onChange={(e) => setC({ ...c, method: e.target.value })}>{METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="cv-field">What happened<select value={c.outcome} onChange={(e) => setC({ ...c, outcome: e.target.value })}>{OUTCOMES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="cv-field">When<input type="datetime-local" max={nowLocal()} required value={c.at ?? nowLocal()} onChange={(e) => setC({ ...c, at: e.target.value })} /></label>
            <label className="cv-field">Next check-up<input type="date" min={lagosToday()} value={c.nextOn || ""} onChange={(e) => setC({ ...c, nextOn: e.target.value })} /></label>
          </div>
          <label className="cv-field">Notes<small>{c.outcome === "no_further_contact" ? "Required: write down what they asked." : "Prayer points, support needed, how they are doing."}</small><textarea required={c.outcome === "no_further_contact"} value={c.note || ""} maxLength={2000} onChange={(e) => setC({ ...c, note: e.target.value })} /></label>
          <button className="cv-btn primary" disabled={busy}>{busy ? "Saving…" : "Save check-up"}</button>
        </form>
      )}

      <form className="cv-card" onSubmit={async (e) => { e.preventDefault(); if (await act("note", { note }, "Note added.")) setNote(""); }}>
        <label className="cv-field">Add a note<textarea value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} /></label>
        <button className="cv-btn" disabled={busy || !note.trim()}>Add note</button>
      </form>

      {coordinator && (
        <section className="cv-card">
          <h2>Coordinator</h2>
          <label className="cv-field">Counsellor
            <select value={d.counsellor_id || ""} disabled={busy} onChange={(e) => void act("assign", { counsellorId: e.target.value }, "Counsellor changed.")}>
              <option value="">No counsellor</option>
              {counsellors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          <label className="cv-field">Review note or reason<small>Needed to pause, finish or close.</small><textarea value={statusNote} maxLength={2000} onChange={(e) => setStatusNote(e.target.value)} /></label>
          <div className="cv-row">
            {d.status !== "active" && <button className="cv-btn" disabled={busy} onClick={() => act("status", { status: "active", note: statusNote }, "Care resumed.")}>Resume care</button>}
            {d.status === "active" && <button className="cv-btn" disabled={busy || statusNote.trim().length < 5} onClick={() => act("status", { status: "paused", note: statusNote }, "Care paused.")}>Pause</button>}
            {(d.status === "active" || d.status === "paused") && <button className="cv-btn navy" disabled={busy || statusNote.trim().length < 5} onClick={() => act("status", { status: "completed", note: statusNote }, "Convert care finished. Membership, CFC and baptism are unchanged.")}>Finish convert care</button>}
            {(d.status === "active" || d.status === "paused") && <button className="cv-btn danger" disabled={busy || statusNote.trim().length < 5} onClick={() => act("status", { status: "closed", note: statusNote }, "Closed.")}>Close without finishing</button>}
          </div>
          <p className="cv-muted">Finishing convert care never makes someone a member, gives CFC credit or marks baptism.</p>
        </section>
      )}
      {!coordinator && (d.status === "active") && (
        <section className="cv-card">
          <label className="cv-field">Need to pause? Say why<textarea value={statusNote} maxLength={2000} onChange={(e) => setStatusNote(e.target.value)} /></label>
          <button className="cv-btn" disabled={busy || statusNote.trim().length < 5} onClick={() => act("status", { status: "paused", note: statusNote }, "Care paused.")}>Pause care</button>
        </section>
      )}

      <section className="cv-card">
        <h2>History</h2>
        <ul className="cv-history">
          {d.events.map((e) => (
            <li key={e.id}>
              <strong>
                {e.kind === "checkup" ? `${label(METHODS, e.method)} · ${label(OUTCOMES, e.outcome)}`
                  : e.kind === "step" ? `${d.steps.find((s) => s.key === e.step_key)?.label || e.step_key}${e.detail?.undone ? " · tick removed" : " · done"}`
                  : e.kind === "status" ? `Status: ${STATUS[String(e.detail?.to)] || e.detail?.to}`
                  : e.kind === "assign" ? "Counsellor changed"
                  : e.kind === "profile" ? "Details changed"
                  : e.kind === "start" ? "Convert care started" : "Note"}
              </strong>
              {e.note && <div>{e.note}</div>}
              <small>{day(e.happened_at)}{e.by ? " · " + e.by : ""}</small>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function StepsEditor({ initial, send, onSaved }: { initial: { key: string; label: string; days: number; sort: number; active: boolean }[]; send: ReturnType<typeof useSender>; onSaved: () => void }) {
  const [steps, setSteps] = useState(() => initial?.map((s) => ({ ...s, days: String(s.days) })));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!steps) return <p className="cv-muted">Loading…</p>;
  return (
    <form className="cv-grid" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setErr(""); try { await send("steps_config", { steps: steps.map(s => ({ ...s, days: Number(s.days) })) }); onSaved(); } catch (x) { setErr(x instanceof Error ? x.message : "Not saved."); } finally { setBusy(false); } }}>
      {err && <p className="cv-alert" role="alert">{err}</p>}
      {steps.map((s, i) => (
        <div key={s.key} className="cv-grid two" style={{ alignItems: "end" }}>
          <label className="cv-field">Step {i + 1}<input value={s.label} maxLength={120} required onChange={(e) => setSteps(steps.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} /></label>
          <div className="cv-row">
            <label className="cv-field" style={{ flex: 1 }}>Days after start<input type="number" inputMode="numeric" required min={0} max={365} step={1} value={s.days} onChange={(e) => setSteps(steps.map((x, j) => (j === i ? { ...x, days: e.target.value } : x)))} /></label>
            <div className="cv-choice"><label><input type="checkbox" checked={s.active} onChange={(e) => setSteps(steps.map((x, j) => (j === i ? { ...x, active: e.target.checked } : x)))} /> In use</label></div>
          </div>
        </div>
      ))}
      <div className="cv-row">
        <button type="button" className="cv-btn" onClick={() => setSteps([...steps, { key: "step_" + Date.now().toString(36), label: "", days: "7", sort: (steps.length + 1) * 10, active: true }])}>
          Add a step
        </button>
        <button className="cv-btn primary" disabled={busy || !steps.length}>Save checklist</button>
      </div>
    </form>
  );
}
