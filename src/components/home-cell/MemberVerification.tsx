"use client";

import { useEffect, useState } from "react";
import MonthDayPicker from "../MonthDayPicker";
import "./member-verification.css";

const endpoint = "/api/home-cell/member-verification";
type Status = { id: string; verified: boolean; needs_phone: boolean };
type Fields = {
  surname: string; other_names: string; phone: string; address: string;
  occupation: string; birthday: string; attending: string; revision: string;
};
export type SavedCheck = Status & {
  surname: string; other_names: string; phone: string | null;
};

function useRead<T>(query: string) {
  const [count, setCount] = useState(0);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      setError("");
      setData(null);
      try {
        const response = await fetch(endpoint + "?" + query, { cache: "no-store", signal: controller.signal });
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (response.ok) setData(result);
        else setError(result.message || "Could not load details.");
      } catch {
        if (!controller.signal.aborted) setError("Could not load details. Check your connection.");
      }
    }
    void read();
    return () => controller.abort();
  }, [query, count]);
  return { data, error, reload: () => { setData(null); setCount(n => n + 1); } };
}

export function useMemberChecks() {
  const { data, error, reload } = useRead<Status[]>("action=list");
  const [filter, setFilter] = useState("all");
  const rows = data || [];
  const byId = new Map(rows.map(r => [r.id, r]));
  const checked = rows.filter(r => r.verified).length;
  const toolbar = error ? (
    <div className="lx-alert" role="alert">{error}
      <button className="lx-btn" onClick={reload}>Try again</button>
    </div>
  ) : !data ? <p role="status">Loading verification status…</p> : !rows.length ? null : (
    <section className="lx-card mv-summary">
      <h2>Verify member details</h2>
      <span>{checked} of {rows.length} verified</span>
      <progress aria-label="Members verified" value={checked} max={rows.length} />
      <div className="mv-options" role="group" aria-label="Show members">
        {[
          ["all", "All"], ["pending", "To verify · " + (rows.length - checked)],
          ["phone", "No phone · " + rows.filter(r => r.needs_phone).length],
        ].map(([key, text]) => (
          <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{text}</button>
        ))}
      </div>
    </section>
  );
  return { toolbar, byId, matches: (id: string) => {
    const row = byId.get(id);
    return filter === "all" || (row && (filter === "pending" ? !row.verified : row.needs_phone));
  }};
}

export function VerifyMember({ id, name, onSaved, onBack }: {
  id: string; name: string; onSaved: (result: SavedCheck) => void; onBack: () => void;
}) {
  const { data, error, reload } = useRead<Fields>("action=detail&membership=" + encodeURIComponent(id));
  const [draft, setDraft] = useState<Fields | null>(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [stale, setStale] = useState(false);
  const fields = draft || data;
  if (error) return <><p className="lx-alert" role="alert">{error}</p><button className="lx-btn" onClick={reload}>Try again</button></>;
  if (!fields) return <p role="status">Loading member details…</p>;
  function change(key: keyof Fields, value: string) {
    setDraft({ ...fields!, [key]: value });
    if (!stale) setMessage("");
  }
  async function save() {
    if (saving || stale || !fields) return;
    if (!fields.surname.trim() || !fields.other_names.trim()) {
      setMessage("Enter a surname and other names."); return;
    }
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ membership: id, fields }),
      });
      const result = await response.json();
      if (response.ok) onSaved(result);
      else {
        setStale(!!result.stale);
        setMessage(result.message || "Could not save. Try again.");
      }
    } catch {
      setMessage("The connection was interrupted. Check My people to see if your changes were saved.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <form className="mv-form lx-plain" autoComplete="off" onSubmit={e => { e.preventDefault(); void save(); }}>
      <div>
        <h1 className="lx-title">Verify details</h1>
        <p className="lx-lead">{name}</p>
      </div>
      <fieldset className="lx-card lx-plain mv-fields" disabled={saving || stale}>
        <legend className="lx-sr">Member details</legend>
        <label className="lx-field">Surname
          <input required maxLength={100} value={fields.surname} onChange={e=>change("surname",e.target.value)} />
        </label>
        <label className="lx-field">Other names
          <input required maxLength={120} value={fields.other_names} onChange={e=>change("other_names",e.target.value)} />
        </label>
        <label className="lx-field">Phone number · optional
          <input type="tel" inputMode="tel" maxLength={32} aria-describedby="mv-phone" value={fields.phone}
            onChange={e=>change("phone",e.target.value)} />
          <i id="mv-phone">Leave blank if shared or unknown. You can add it later.</i>
        </label>
        <label className="lx-field">Home address · optional
          <textarea rows={2} maxLength={600} value={fields.address} onChange={e=>change("address",e.target.value)} />
        </label>
        <MonthDayPicker label="Birthday" value={fields.birthday} onChange={value=>change("birthday",value)} />
        <label className="lx-field">Occupation · optional
          <input maxLength={150} value={fields.occupation} onChange={e=>change("occupation",e.target.value)} />
        </label>
      </fieldset>
      <section className="lx-card mv-summary">
        <h2 id="mv-attending">Still attending this Home Cell?</h2>
        <div className="mv-options" role="group" aria-labelledby="mv-attending">
          {[["yes","Yes"],["no","No"],["unknown","Not sure"]].map(([key,label])=>
            <button type="button" key={key} disabled={saving || stale} aria-pressed={fields.attending===key}
              onClick={()=>change("attending",key)}>{label}</button>)}
        </div>
        <small>{fields.attending==="unknown" ? "Corrections will save, but verification stays pending."
          : "This does not remove anyone or change past attendance."}</small>
      </section>
      {message && <p className="lx-alert" role="alert">{message}</p>}
      {stale ? <button key="reload" type="button" className="lx-btn" onClick={()=>{
        setDraft(null); setMessage(""); setStale(false); reload();
      }}>Discard changes and reload</button> :
        <button key="save" type="submit" className="lx-btn lx-primary" disabled={!fields.attending || saving}>
          {saving ? "Saving…" : fields.attending==="unknown" ? "Save as pending" : "Save and verify"}
        </button>}
      <button type="button" className="lx-btn" disabled={saving} onClick={onBack}>Cancel</button>
    </form>
  );
}

type CellProgress = {
  cell_id: string; cell_name: string; area_name: string; total: number;
  verified: number; stopped: number; missing_phone: number;
};

export function VerificationProgress() {
  const { data, error, reload } = useRead<CellProgress[]>("action=progress");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  if (error) return <div role="alert">{error} <button className="cx-btn" onClick={reload}>Try again</button></div>;
  if (!data) return <p role="status">Loading verification progress…</p>;
  const total = (field: "verified" | "total" | "missing_phone" | "stopped") =>
    data.reduce((sum,c)=>sum+c[field],0);
  const verified = total("verified"), count = total("total");
  const cells = data.filter(c=>
    (c.cell_name+" "+c.area_name).toLowerCase().includes(query.trim().toLowerCase()) &&
    (filter === "all" || (filter === "pending" && c.total>c.verified) ||
    (filter === "phone" && c.missing_phone>0) || (filter === "stopped" && c.stopped>0))
  ).sort((a,b)=>(b.total-b.verified)-(a.total-a.verified));
  return <section className="mv-progress">
    <div className="mv-summary mv-overview">
      <div className="mv-pair"><h2>Member verification</h2><button className="cx-btn" onClick={reload}>Refresh</button></div>
      <strong>{verified} of {count} verified</strong>
      <progress value={verified} max={count||1} aria-label="All members verified" />
      <span>{count-verified} pending · {total("missing_phone")} without a phone number · {total("stopped")} no longer attending</span>
      <small>Members can be verified without a phone number. “Not sure” stays pending.</small>
    </div>
    <div className="mv-pair">
      <input className="cx-input" placeholder="Search cells or areas" aria-label="Search cells or areas"
        type="search" value={query} onChange={e=>setQuery(e.target.value)} />
      <select className="cx-input" aria-label="Filter verification" value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="all">All cells</option><option value="pending">Pending checks</option>
        <option value="phone">Missing phone numbers</option><option value="stopped">No longer attending</option>
      </select>
    </div>
    <div className="mv-grid">
      {cells.map(c=><article key={c.cell_id} className="mv-summary">
        <small>{c.area_name}</small>
        <h3>{c.cell_name}</h3>
        {c.total ? <>
          <div className="mv-pair"><b>{c.verified} of {c.total} verified</b><span>{c.total-c.verified} pending</span></div>
          <progress value={c.verified} max={c.total} aria-label={c.cell_name+" verified"} />
          <small>{c.missing_phone} missing phone · {c.stopped} no longer attending</small>
        </> : <span>No members assigned</span>}
      </article>)}
    </div>
    {!cells.length && <p>No cells match this search.</p>}
  </section>;
}
