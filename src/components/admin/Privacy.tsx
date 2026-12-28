"use client";
import { useCallback, useEffect, useState } from "react";
import ScreenTheme from "../ScreenTheme";
import { Verify } from "../work/CareActions";
import "../reconciliation/links.css";
import "./admin.css";

type Person = { id: string; name: string; status: string; phone?: string; email?: string; archived: boolean };
type Preview = {
  name: string;
  status: string;
  notes: number;
  messages: number;
  forms: number;
  attendance: number;
  cells: number;
  portal: boolean;
  blocked?: string;
};
type Entry = { at: string; reason: string; by: string };

async function call<T>(op: string, p: Record<string, unknown> = {}): Promise<T> {
  const r = await fetch("/api/privacy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...p, op }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(d.message || "Please try again.");
  return d as T;
}
const STATUS: Record<string, string> = { visitor: "Visitor", new_member: "New member", member: "Member" };

export default function Privacy({ user }: { user: string }) {
  const [verify, setVerify] = useState<boolean>();
  const [log, setLog] = useState<Entry[]>([]);
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Person[] | null>(null);
  const [pick, setPick] = useState<Person>();
  const [preview, setPreview] = useState<Preview>();
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  const load = useCallback(async () => {
    setErr("");
    try {
      const d = await call<Entry[] | { verify: true }>("log");
      if (!Array.isArray(d)) setVerify(true);
      else {
        setVerify(false);
        setLog(d);
      }
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  async function find() {
    if (q.trim().length < 3 || busy) return;
    setBusy(true);
    setErr("");
    try {
      setRows(await call<Person[]>("find", { query: q.trim() }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function choose(p: Person) {
    setPick(p);
    setPreview(undefined);
    setReason("");
    setConfirm("");
    setDone("");
    setErr("");
    try {
      setPreview(await call<Preview>("preview", { member: p.id }));
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  async function erase() {
    if (!pick || busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await call<{ erased?: boolean; blocked?: string }>("erase", {
        member: pick.id,
        reason: reason.trim(),
        confirm,
      });
      if (r.blocked) setErr(r.blocked);
      else {
        setDone(`${preview?.name || "The person"} has been erased.`);
        setPick(undefined);
        setPreview(undefined);
        setRows(null);
        setQ("");
        void load();
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const ready = confirm === "ERASE" && reason.trim().length >= 5 && !preview?.blocked;
  return (
    <main className="rl rl-page pv">
      <div className="rl-stack">
        <div className="rl-head">
          <a href="/overview">← Church Office</a>
          <ScreenTheme />
        </div>
        <header>
          <small>CHURCH OFFICE</small>
          <h1>Data protection</h1>
          <p>
            When someone asks the church to delete their details, erase them
            here. Their name, contacts, notes, messages, form answers and
            portal sign-in are removed. Attendance numbers stay so totals still
            add up, shown as “Erased person”. This cannot be undone.
          </p>
        </header>
        {err && <p role="alert">{err}</p>}
        {done && (
          <p role="status" className="pv-done">
            {done}
          </p>
        )}
        {verify === undefined && !err && <p role="status">Checking access…</p>}
        {verify && <Verify user={user} refresh={load} />}
        {verify === false && (
          <>
            <section className="pv-card">
              <h2>Find the person</h2>
              <label>
                Name, phone or email
                <input
                  type="search"
                  maxLength={120}
                  value={q}
                  placeholder="Type at least 3 characters"
                  onChange={(e) => {
                    setQ(e.target.value);
                    setRows(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void find();
                    }
                  }}
                />
              </label>
              <button type="button" disabled={busy || q.trim().length < 3} onClick={find}>
                {busy && !pick ? "Searching…" : "Search"}
              </button>
              {rows?.length === 0 && <p role="status">No one found. Try another spelling or number.</p>}
              {rows?.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="rl-choice"
                  aria-pressed={pick?.id === p.id}
                  onClick={() => choose(p)}
                >
                  <b>{p.name}</b>
                  <span>
                    {[STATUS[p.status] || p.status, p.phone, p.email, p.archived && "Archived"]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </button>
              ))}
            </section>
            {pick && !preview && !err && <p role="status">Checking their records…</p>}
            {preview && (
              <section className="pv-card pv-danger" aria-labelledby="pv-erase">
                <h2 id="pv-erase">Erase {preview.name}</h2>
                {preview.blocked ? (
                  <p role="alert">
                    {preview.blocked} <a href="/reconciliation">Open Data reconciliation</a>
                  </p>
                ) : (
                  <>
                    <ul className="pv-list">
                      <li>
                        <b>{preview.notes}</b> notes removed
                      </li>
                      <li>
                        <b>{preview.messages}</b> messages cleared
                      </li>
                      <li>
                        <b>{preview.forms}</b> form answers removed
                      </li>
                      <li>
                        <b>{preview.cells}</b> Home Cell{preview.cells === 1 ? "" : "s"} left
                      </li>
                      <li>
                        <b>{preview.attendance}</b> attendance marks kept, without a name
                      </li>
                      {preview.portal && <li>Member portal sign-in removed</li>}
                    </ul>
                    <label>
                      Why are you erasing this person?
                      <input
                        maxLength={300}
                        value={reason}
                        placeholder="e.g. Asked in person on 12 Jan"
                        onChange={(e) => setReason(e.target.value)}
                      />
                      <small>Do not write their name or contact details here.</small>
                    </label>
                    <label>
                      Type ERASE to confirm
                      <input
                        autoComplete="off"
                        value={confirm}
                        onChange={(e) => setConfirm(e.target.value.toUpperCase())}
                      />
                    </label>
                    <button type="button" className="pv-erase" disabled={!ready || busy} onClick={erase}>
                      {busy ? "Erasing…" : "Erase permanently"}
                    </button>
                  </>
                )}
              </section>
            )}
            <section className="pv-card">
              <h2>Erasure history</h2>
              {log.length === 0 ? (
                <p>No one has been erased yet.</p>
              ) : (
                <ul className="pv-log">
                  {log.map((e, i) => (
                    <li key={i}>
                      <b>{new Date(e.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</b>
                      <span>{e.reason}</span>
                      <small>by {e.by}</small>
                    </li>
                  ))}
                </ul>
              )}
              <p className="pv-note">
                Records-retention policy: see the draft in the project notes for
                leadership approval.
              </p>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
