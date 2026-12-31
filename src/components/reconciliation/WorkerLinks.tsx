"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import "./links.css";
export type Scope = "home" | "care" | "cfc" | "office";
export type Member = {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  version: string;
  linked: number;
  evidence?: string[];
};
export type Worker = {
  worker: string;
  name?: string;
  auth_mail?: string;
  auth_phone?: string;
  team_phone?: string;
  team_mail?: string;
  duties?: string[];
  paused: boolean;
  held: boolean;
  member?: Member;
  matches: Member[];
  person?: string;
  syncing: boolean;
  version: string;
};
export type Roster = { enabled: boolean; rows: Worker[]; verify?: boolean };
type RecordItem = {
  actor: string;
  action: string;
  recorded: string;
  reason: string;
};
const verify = "Verify administrator access in Data reconciliation first.";
export async function query<T>(
  op: string,
  scope: Scope,
  p: Record<string, unknown> = {},
): Promise<T> {
  const r = await fetch("/api/reconciliation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...p, op, scope }),
  });
  const d = await r.json();
  if (!r.ok) throw Error(d.message || "Please try again.");
  if (d?.verify && op !== "list") throw Error(verify);
  return d;
}
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Please try again.";
export const title = (w: Worker) =>
  w.name ||
  w.team_mail ||
  w.auth_mail ||
  w.team_phone ||
  w.auth_phone ||
  "Worker";
const contacts = (p: Member) =>
  [p.phone, p.email].filter(Boolean).join(" · ") || "No contact recorded";
export const account = (w: Worker) =>
  [
    ...new Set(
      [w.team_phone, w.auth_phone, w.team_mail, w.auth_mail].filter(Boolean),
    ),
  ].join(" · ") || "No login contact shown";
async function detail(scope: Scope, worker: string) {
  if (!worker) throw Error("Account reference unavailable.");
  const d = await query<Roster>("detail", scope, { worker });
  if (!d.rows[0]) throw Error("No eligible account found.");
  return { w: d.rows[0], enabled: d.enabled };
}
function save(
  scope: Scope,
  w: Worker,
  op: string,
  reason: string,
  member?: Member,
) {
  return query(op, scope, {
    worker: w.worker,
    version: w.version,
    person: member?.id,
    memberVersion: member?.version,
    reason,
    request: crypto.randomUUID(),
  });
}
// Access provisioning has its own rollback rules. Never discard a newly issued PIN
// or setup link if linking fails, and never re-run account creation to retry it.
export async function linkCreated(
  scope: Scope,
  worker: string,
  member: Member | null,
) {
  if (!member) return "";
  try {
    const { w, enabled } = await detail(scope, worker);
    if (w.person === member.id && w.syncing) return "";
    if (!enabled || w.held || w.paused || (w.person && w.person !== member.id))
      throw Error("Review this account in Data reconciliation.");
    await save(
      scope,
      w,
      w.person ? "sync" : "link",
      "Selected from Church Members during account setup",
      member,
    );
    return "";
  } catch (e) {
    return (
      "Account saved. Directory sync not confirmed. " +
      message(e) +
      " Check the link on the existing account."
    );
  }
}
export function Modal({
  heading,
  close,
  children,
  locked = false,
}: {
  heading: string;
  close: () => void;
  children: ReactNode;
  locked?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return createPortal(
    <dialog
      className="rl rl-modal"
      aria-label={heading}
      ref={ref}
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        if (!locked) close();
      }}
    >
      <div className="rl-head">
        <h2>{heading}</h2>
        <button disabled={locked} type="button" onClick={close}>
          Close
        </button>
      </div>
      {children}
    </dialog>,
    document.body,
  );
}
export type Filled = { name: string; phone?: string; email?: string; source: string };
export function Search({
  scope,
  choose,
  suggestions = [],
  fill,
}: {
  scope: Scope;
  choose: (m: Member) => void;
  suggestions?: Member[];
  /** v4.26.3 — also search the Home Cell directory (people and guests); picking one only fills the form. */
  fill?: (p: Filled) => void;
}) {
  const [q, set] = useState(""),
    [rows, show] = useState<Member[] | null>(null),
    [others, showOthers] = useState<Filled[] | null>(null),
    [err, error] = useState(""),
    [busy, wait] = useState(false);
  async function find() {
    if (q.trim().length < 3 || busy) return;
    wait(true);
    error("");
    show([]);
    showOthers(null);
    const term = q.trim();
    const home = fill
      ? fetch("/api/home-cell/people?q=" + encodeURIComponent(term), { cache: "no-store" })
          .then(async (r) => (r.ok ? r.json() : { members: [], guests: [] }))
          .catch(() => ({ members: [], guests: [] }))
      : Promise.resolve(null);
    const [church, dir] = await Promise.allSettled([query<Member[]>("find", scope, { query: term }), home]);
    const found = church.status === "fulfilled" ? church.value : [];
    if (church.status === "fulfilled") show(found);
    else if (!fill) error(message(church.reason));
    else show([]);
    if (fill && dir.status === "fulfilled" && dir.value) {
      type P = { id: string; other_names?: string | null; surname?: string | null; phone?: string | null; email?: string | null; status?: string };
      const d = dir.value as { members?: P[]; guests?: P[] };
      const nm = (x: P) => [x.other_names, x.surname].filter(Boolean).join(" ").trim();
      const seen = new Set(found.map((m) => m.id));
      const list: Filled[] = [
        ...(d.members || []).filter((x) => !seen.has(x.id)).map((x) => ({ name: nm(x), phone: x.phone || undefined, email: x.email || undefined, source: x.status === "member" ? "Church member" : "Home Cell member" })),
        ...(d.guests || []).map((x) => ({ name: nm(x), phone: x.phone || undefined, email: x.email || undefined, source: "Guest" })),
      ].filter((x) => x.name);
      showOthers(list);
      if (church.status === "rejected" && !list.length) error(message(church.reason));
    }
    wait(false);
  }
  return (
    <div className="rl-stack">
      <label>
        Search by name, phone or email
        <input
          type="search"
          placeholder="Type at least 3 characters"
          maxLength={120}
          value={q}
          disabled={busy}
          onChange={(e) => {
            set(e.target.value);
            show(null);
            error("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void find();
            }
          }}
        />
      </label>
      <button
        type="button"
        disabled={busy || q.trim().length < 3}
        onClick={find}
      >
        {busy ? "Searching…" : "Search directory"}
      </button>
      {err ? (
        <p role="alert">
          {err} {err === verify && <a href="/reconciliation">Verify access</a>}
        </p>
      ) : rows?.length === 0 && !busy && !others?.length ? (
        <p role="status">
          No active members found. Try a different spelling or number.
        </p>
      ) : null}
      {rows === null && !q && suggestions.length > 0 && (
        <strong>Possible matches · check before linking</strong>
      )}
      {(rows ?? (q ? [] : suggestions)).map((m) => (
        <button
          key={m.id}
          type="button"
          className="rl-choice"
          onClick={() => choose(m)}
        >
          <b>{m.name}</b>
          <span>{contacts(m)}</span>
          {m.evidence && <small>Matches: {m.evidence.join(", ")}</small>}
          {m.linked > 0 && <small>Linked accounts: {m.linked}</small>}
        </button>
      ))}
      {fill && !!others?.length && (
        <>
          <strong>Home Cell directory · fills the form, no link</strong>
          {others.map((p, i) => (
            <button key={p.name + i} type="button" className="rl-choice" onClick={() => fill(p)}>
              <b>{p.name}</b>
              <span>{[p.phone, p.email].filter(Boolean).join(" · ") || "No contact recorded"}</span>
              <small>{p.source}</small>
            </button>
          ))}
        </>
      )}
    </div>
  );
}
export function Picker({
  scope,
  value,
  onPick,
  onFill,
}: {
  scope: Scope;
  value: Member | null;
  onPick: (m: Member | null) => void;
  onFill?: (p: Filled) => void;
}) {
  const [open, toggle] = useState(false);
  return (
    <div className="rl rl-stack">
      {value && (
        <p>
          <b>{value.name}</b> · {contacts(value)}
          <br />
          Saving will link this member. Login details stay separate.
        </p>
      )}
      <div className="rl-actions">
        <button type="button" onClick={() => toggle(true)}>
          Select from Church Members
        </button>
        <button
          type="button"
          aria-pressed={!value}
          onClick={() => onPick(null)}
        >
          Create manually
        </button>
      </div>
      {open && (
        <Modal heading="Select a church member" close={() => toggle(false)}>
          <Search
            scope={scope}
            choose={(m) => {
              onPick(m);
              toggle(false);
            }}
            fill={onFill ? (p) => { onFill(p); toggle(false); } : undefined}
          />
        </Modal>
      )}
    </div>
  );
}
export function LinkWorker({
  scope,
  worker,
  onSaved,
  label,
}: {
  scope: Scope;
  worker: string;
  onSaved?: () => void;
  label?: string;
}) {
  const [open, toggle] = useState(false),
    [notice, set] = useState("");
  return (
    <div className="rl">
      <button
        type="button"
        onClick={() => {
          set("");
          toggle(true);
        }}
      >
        {label || "Link to Church Member"}
      </button>
      {notice && <p role="status">{notice}</p>}
      {open && (
        <Review
          key={worker}
          scope={scope}
          worker={worker}
          close={() => toggle(false)}
          done={() => {
            toggle(false);
            set("Saved");
            onSaved?.();
          }}
        />
      )}
    </div>
  );
}
function Review({
  scope,
  worker,
  close,
  done,
}: {
  scope: Scope;
  worker: string;
  close: () => void;
  done: () => void;
}) {
  const [item, load] = useState<{ w: Worker; enabled: boolean }>(),
    [choice, pick] = useState<Member>(),
    [op, act] = useState(""),
    [reason, set] = useState(""),
    [busy, wait] = useState(false),
    [err, error] = useState(""),
    [logs, history] = useState<RecordItem[]>();
  useEffect(() => {
    let active = true;
    detail(scope, worker)
      .then((d) => {
        if (active) load(d);
      })
      .catch((e) => {
        if (active) error(message(e));
      });
    return () => {
      active = false;
    };
  }, [scope, worker]);
  const w = item?.w,
    admin = scope === "office",
    m = choice || w?.member;
  const actions: Record<string, string> = {
    link: "Confirm link",
    sync: "Start name sync",
    unlink: "Unlink and hold",
    hold: "Place on hold",
    release: "Release hold",
  };
  async function confirm() {
    if (!w || !op || busy) return;
    wait(true);
    error("");
    try {
      await save(scope, w, op, reason.trim(), m);
      done();
    } catch (e) {
      error(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <Modal heading="Church member link" close={close} locked={busy}>
      {!w && !err && <p>Checking this account…</p>}
      {w && (
        <div className="rl-stack">
          <section>
            <small>Account · sign-in details</small>
            <h3>{title(w)}</h3>
            <p>{account(w)}</p>
            {w.duties && <small>{w.duties.join(" · ")}</small>}
          </section>
          {m && (
            <section className="rl-panel">
              <small>{choice ? "Selected member" : "Linked member"}</small>
              <h3>{m.name}</h3>
              <p>{contacts(m)}</p>
              {choice && m.linked > 0 && (
                <p>
                  This member already has {m.linked} linked account(s). Check
                  that all belong to the same person.
                </p>
              )}
              {admin && <a href={"/profile/" + m.id}>Open member profile</a>}
            </section>
          )}
          {w.person && !w.member && (
            <p role="alert">
              The linked profile is no longer an active member. Name sync
              paused.
            </p>
          )}
          {w.held && <p>On hold for Church Office review.</p>}
          {w.paused && <p>Account paused or no longer assigned.</p>}
          {!item.enabled ? (
            <p>Changes are disabled by Church Office.</p>
          ) : op ? (
            <>
              <p>
                {op === "link" || op === "sync"
                  ? "Confirm both records belong to one person. Their directory name will be used across linked roles. Sign-in details, permissions and history stay the same."
                  : op === "unlink"
                    ? "The original account name will be restored. This account will be held for review."
                    : "This changes the review status only."}
              </p>
              <label>
                Reason or verification note
                <textarea
                  disabled={busy}
                  value={reason}
                  maxLength={400}
                  onChange={(e) => set(e.target.value)}
                  placeholder="How did you verify this decision?"
                />
              </label>
              <div className="rl-actions">
                <button
                  className="rl-primary"
                  type="button"
                  disabled={busy || reason.trim().length < 5}
                  onClick={confirm}
                >
                  {busy ? "Saving…" : actions[op]}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    act("");
                    pick(undefined);
                    set("");
                    error("");
                  }}
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <>
              {!w.person && !w.held && !w.paused && (
                <Search
                  scope={scope}
                  suggestions={w.matches}
                  choose={(m) => {
                    pick(m);
                    act("link");
                  }}
                />
              )}
              {w.member && !w.syncing && !w.paused && (
                <button type="button" onClick={() => act("sync")}>
                  {actions.sync}
                </button>
              )}
              {admin && (
                <button
                  type="button"
                  onClick={() =>
                    act(w.person ? "unlink" : w.held ? "release" : "hold")
                  }
                >
                  {actions[w.person ? "unlink" : w.held ? "release" : "hold"]}
                </button>
              )}
            </>
          )}
          {admin && !op && (
            <>
              <button
                type="button"
                onClick={() =>
                  query<RecordItem[]>("history", scope, { worker })
                    .then(history)
                    .catch((e) => error(message(e)))
                }
              >
                View link history
              </button>
              {logs?.length === 0 && <p>No decisions recorded.</p>}
              {logs?.map((x, i) => (
                <p key={i}>
                  <b>
                    {x.action} · {x.actor || "Coordinator"}
                  </b>{" "}
                  ·{" "}
                  {new Date(x.recorded).toLocaleString("en-GB", {
                    timeZone: "Africa/Lagos",
                  })}
                  <br />
                  {x.reason}
                </p>
              ))}
            </>
          )}
        </div>
      )}
      {err && <p role="alert">{err}</p>}
    </Modal>
  );
}
