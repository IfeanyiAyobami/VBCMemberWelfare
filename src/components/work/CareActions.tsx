"use client";
import { useState, useEffect, useRef, type ReactNode } from "react";
type Input = Record<string, unknown>;
type Pick = {
  id: string;
  name: string;
  ending?: string;
  phone?: string;
  email?: string;
};
type Case = {
  lane: string;
  ref: string;
  mine?: boolean;
  owner?: string;
  state?: string;
};
type Task = Case & {
  person: string;
  title: string;
  due: string;
  id: string;
  label: string;
};
type Result = {
  reminders?: boolean;
  recovery?: { result: string; date: string };
  admin: boolean;
  enabled: boolean;
  strong: boolean;
  paired: boolean;
  route: string;
  open: number;
  links: (Pick & { relation: string })[];
  workers: Pick[];
  events: {
    ref: string;
    kind: string;
    value: string;
    recorded: string;
    lane?: string;
    due?: string;
  }[];
  work: Task[];
  requests: {
    channel: string;
    id: string;
    member_id?: string;
    received: string;
    body: Record<string, string>;
  }[];
  placements: {
    id: string;
    cell: string;
    name: string;
    role: string;
    status: string;
    acked: string | null;
  }[];
  safeguarding: { person: string; name: string }[];
  escalations: {
    report: string;
    cell: string;
    meeting: string;
    label: string | null;
  }[];
};
type Hold = {
  n: number;
  name: string;
  reason: string[];
  ending: string;
  related: number[];
};
const href = (id: string) => "/today?view=person&person=" + id;
async function send<T>(viewer: string, op: string, p: Input = {}): Promise<T> {
  const r = await fetch("/api/work/actions", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...p, op, viewer }),
  });
  const d = await r.json();
  if (!r.ok) throw Error(d.message || "Please retry.");
  return d;
}
export function Lookup({
  user,
  onPick,
  friend = false,
}: {
  user: string;
  onPick: (m: Pick) => void;
  friend?: boolean;
}) {
  const [q, S] = useState(""),
    [list, L] = useState<Pick[]>([]),
    [msg, M] = useState("");
  useEffect(() => {
    let stop = false;
    L([]);
    M("");
    if (q.trim().length < 3) return;
    const timer = setTimeout(() => {
      send<Pick[]>(user, friend ? "friend_lookup" : "search", { value: q })
        .then((x) => {
          if (!stop) {
            L(x);
            M(x.length ? "" : "No matching member.");
          }
        })
        .catch(() => {
          if (!stop)
            M(
              friend
                ? "Verify your administrator account in My work today → Care actions first."
                : "Could not search. Try again.",
            );
        });
    }, 320);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [q, friend, user]);
  return (
    <div>
      <label>
        Find an existing member
        <input
          value={q}
          onChange={(e) => S(e.target.value)}
          placeholder="At least 3 letters or digits"
          maxLength={100}
        />
      </label>
      {msg && <p role="status">{msg}</p>}
      {list.map((x) => (
        <button
          className={friend ? "vj-primary" : "wk-button"}
          type="button"
          key={x.id}
          onClick={() => {
            onPick(x);
            S("");
          }}
        >
          {x.name} · {x.ending || x.phone?.slice(-4) || "No phone"}
        </button>
      ))}
    </div>
  );
}
function Select({
  title,
  values,
  name = "value",
}: {
  title: string;
  values: string[];
  name?: string;
}) {
  return (
    <label>
      {title}
      <select name={name} required defaultValue="">
        <option disabled value="">
          Choose…
        </option>
        {values.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
function Reason() {
  return (
    <label>
      Reason / verification reference
      <input
        name="reason"
        minLength={5}
        maxLength={400}
        required
        placeholder="Keep sensitive details out"
      />
    </label>
  );
}
export function Verify({ user, refresh }: { user: string; refresh: () => void }) {
  const [setup, S] = useState<{ factor: string; secret?: string } | null>(null),
    [msg, M] = useState(""),
    [busy, B] = useState(false);
  return (
    <section>
      <h3>Verify administrator access</h3>
      <p>
        Use an authenticator app to unlock private reviews and changes. Keep
        your enrolled device available for future sign-ins.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          B(true);
          M("");
          const code = new FormData(e.currentTarget).get("code");
          try {
            if (!setup) S(await send(user, "mfa_setup"));
            else {
              await send(user, "mfa_verify", { factor: setup.factor, code });
              S(null);
              refresh();
            }
          } catch (e) {
            M(e instanceof Error ? e.message : "Try again.");
          } finally {
            B(false);
          }
        }}
      >
        {setup && (
          <>
            {setup.secret && (
              <p>
                Add this private setup key to your authenticator once:{" "}
                <code>{setup.secret}</code>
              </p>
            )}
            <label>
              Authenticator code
              <input
                name="code"
                required
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="one-time-code"
              />
            </label>
          </>
        )}
        <button className="wk-button" disabled={busy}>
          {setup ? "Verify code" : "Start verification"}
        </button>
        {msg && <p role="alert">{msg}</p>}
      </form>
    </section>
  );
}
type Save = (
  op: string,
  label: string,
  extra: Input,
  children?: ReactNode,
) => ReactNode;
function Decision({ r, user, save }: { r: Hold; user: string; save: Save }) {
  const [pick, P] = useState<Pick | null>(null);
  return (
    <details>
      <summary>
        Row {r.n} · {r.name || "No name"}
      </summary>
      <p>
        {r.reason.join(" · ")}
        {r.ending && " · phone ends " + r.ending}
      </p>
      {!!r.related.length && <p>Compare rows {r.related.join(", ")}</p>}
      <p>
        Compare the original form first. This links the submission without
        overwriting a profile or granting a login.
      </p>
      <Lookup user={user} onPick={P} />
      {pick && (
        <p>
          Selected: {pick.name} · {pick.ending}{" "}
          <button type="button" className="wk-button" onClick={() => P(null)}>
            Clear
          </button>
        </p>
      )}
      {save(
        "resolve",
        "Confirm review",
        { row: r.n, person: pick?.id },
        <>
          <Select
            key={pick?.id || "none"}
            title="Decision"
            values={
              pick
                ? ["Matched existing member", "Duplicate submission"]
                : ["Not a member"]
            }
          />
          <Reason />
        </>,
      )}
    </details>
  );
}
function OfficeDecision({
  item: x,
  user,
  save,
}: {
  item: Result["requests"][number];
  user: string;
  save: Save;
}) {
  const [matched, setMatched] = useState<Pick | null>(null);
  return (
    <>
      {!x.member_id && (
        <>
          <Lookup user={user} onPick={setMatched} />
          {matched && (
            <p>
              {matched.name} · {matched.ending || "No phone"}{" "}
              <button
                className="wk-button"
                type="button"
                onClick={() => setMatched(null)}
              >
                Clear match
              </button>
            </p>
          )}
        </>
      )}
      {save(
        "review",
        "Close request",
        { ref: x.id, person: matched?.id },
        <>
          <Select
            key={matched?.id || "none"}
            title="Office action"
            values={
              x.member_id
                ? ["Corrected in register", "Declined"]
                : matched
                  ? ["Matched existing member"]
                  : ["Reviewed by office", "Declined"]
            }
          />
          <Reason />
          <small>
            {x.member_id
              ? "Apply corrections in the register before closing."
              : "Confirm identity first. Matching attaches the receipt without overwriting member details."}
          </small>
        </>,
      )}
    </>
  );
}
export default function CareActions({
  user,
  person = "",
  cases = [],
  start = "work",
}: {
  user: string;
  person?: string;
  cases?: Case[];
  start?: string;
}) {
  const [d, D] = useState<Result>(),
    [mode, T] = useState(start),
    [page, P] = useState(0),
    [rev, R] = useState(0),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    [notice, N] = useState(""),
    [rows, W] = useState<Hold[]>([]),
    [pick, H] = useState<Pick | null>(null);
  const retry = useRef({ key: "", id: "" });
  const refresh = () => R((n) => n + 1);
  useEffect(() => {
    let stop = false;
    E("");
    send<Result>(user, person ? "case" : "board", { person, page })
      .then(async (x) => {
        if (stop) return;
        let held: Hold[] = [];
        if (mode === "rows" && x.strong && x.admin)
          held = await send<Hold[]>(user, "rows", { page });
        if (!stop) {
          D(x);
          W(held);
        }
      })
      .catch((e) => {
        if (!stop) {
          D(undefined);
          E(e.message);
        }
      });
    return () => {
      stop = true;
    };
  }, [person, rev, page, user, mode]);
  const save: Save = (op, label, extra, children) => (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const form = e.currentTarget,
          values = {
            person,
            ...Object.fromEntries(new FormData(form)),
            ...extra,
          };
        const key = op + JSON.stringify(values);
        if (retry.current.key !== key)
          retry.current = { key, id: crypto.randomUUID() };
        B(true);
        E("");
        N("");
        try {
          await send(user, op, { ...values, request: retry.current.id });
          retry.current = { key: "", id: "" };
          form.reset();
          H(null);
          N("Saved. Your list has been updated.");
          refresh();
        } catch (e) {
          E(e instanceof Error ? e.message : "Save not confirmed. Retry.");
        } finally {
          B(false);
        }
      }}
    >
      {children}
      <button className="wk-button" disabled={busy}>
        {label}
      </button>
      {error && retry.current.key.startsWith(op) && <small>{error}</small>}
    </form>
  );
  const strong = d?.admin && d.strong;
  const choices = [
    "work",
    ...(d?.admin ? ["requests", "rows", "handoffs", "recovery"] : []),
  ];
  const route = !!d?.route && d.route !== "Do not contact";
  return (
    <section className="wk-card wk-actions">
      <h2>{person ? "Record care" : "My queue"}</h2>
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert">
          {error}{" "}
          <button className="wk-button" onClick={refresh}>
            Reload
          </button>
        </p>
      )}
      {!d && !error && <p>Checking access…</p>}
      {d && !d.enabled && <p>Office review mode · edits are paused.</p>}
      {d?.admin && !strong && <Verify user={user} refresh={refresh} />}
      {d && person && (
        <>
          {d.enabled &&
            cases.map((c) => {
              const pair = { lane: c.lane, ref: c.ref };
              const label =
                c.lane === "visitors"
                  ? "Visitation"
                  : c.lane === "ihf"
                    ? "Follow Through"
                    : "Recent convert";
              const basics = d.events.find(
                (e) =>
                  e.lane === c.lane && e.ref === c.ref && e.kind === "basics",
              );
              return (
                <article key={c.ref + c.lane}>
                  <h3>{label}</h3>
                  {c.lane !== "visitors" && (
                    <p>New Life Basics: {basics?.value || "Unknown"}</p>
                  )}
                  {c.state === "active" && (d.admin || c.mine) && (
                    <>
                      <p>
                        Contact route: {d.route || "Office verification needed"}
                      </p>
                      {!route &&
                        save("refer", "Request safeguarding review", {
                          ...pair,
                          value: "Safeguarding review requested",
                        })}
                      {c.owner && (
                        <details>
                          <summary>Add a task for {c.owner}</summary>
                          {save(
                            "task",
                            "Add task",
                            pair,
                            <>
                              <label>
                                Next step
                                <input
                                  name="value"
                                  maxLength={200}
                                  minLength={3}
                                  required
                                />
                              </label>
                              <label>
                                Due date
                                <input type="date" name="due" required />
                              </label>
                            </>,
                          )}
                        </details>
                      )}
                      {c.lane === "visitors" ? (
                        <details>
                          <summary>Record a check-in</summary>
                          {save(
                            "visit",
                            "Save check-in",
                            pair,
                            <>
                              <Select
                                title="How did you talk?"
                                name="method"
                                values={[
                                  "Call",
                                  "WhatsApp",
                                  "In church",
                                  "Home visit",
                                ]}
                              />
                              <Select
                                title="Outcome"
                                values={[
                                  "Reached",
                                  "No answer",
                                  "Follow up later",
                                  "Referred",
                                  "Stop contact",
                                ]}
                              />
                              <label>
                                Next check-in · required for a callback or no
                                answer
                                <input type="date" name="due" />
                              </label>
                              <label>
                                Second worker ·{" "}
                                {d.paired
                                  ? "required for home visits"
                                  : "optional"}
                                <select name="other">
                                  <option value="">None</option>
                                  {d.workers.map((w) => (
                                    <option key={w.id} value={w.id}>
                                      {w.name}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label>
                                Short note · optional
                                <input name="reason" maxLength={400} />
                              </label>
                              {d.route === "Guardian only" && (
                                <label>
                                  <input
                                    type="checkbox"
                                    value="true"
                                    name="guardian"
                                  />{" "}
                                  I contacted the approved guardian
                                </label>
                              )}
                              <small>
                                Home visits require recorded permission. Stop
                                contact pauses outreach.
                              </small>
                            </>,
                          )}
                        </details>
                      ) : (
                        <details>
                          <summary>Update New Life Basics</summary>
                          {save(
                            "basics",
                            "Save progress",
                            pair,
                            <>
                              <Select
                                title="Sharing status"
                                values={[
                                  "Unknown",
                                  "Offered",
                                  "Shared",
                                  "Declined",
                                ]}
                              />
                              {d.route === "Guardian only" && (
                                <label>
                                  <input
                                    type="checkbox"
                                    name="guardian"
                                    value="true"
                                  />{" "}
                                  Shared through the approved guardian
                                </label>
                              )}
                            </>,
                          )}
                        </details>
                      )}
                    </>
                  )}
                </article>
              );
            })}
          {strong && d.enabled && (
            <>
              <details>
                <summary>Verify contact route</summary>
                {save(
                  "safety",
                  "Record verification",
                  {},
                  <>
                    <Select
                      title="Office decision"
                      values={[
                        "Adult verified",
                        "Guardian only",
                        "Do not contact",
                      ]}
                    />
                    <Reason />
                    <small>
                      Use a private office reference. Verify again after 180
                      days.
                    </small>
                  </>,
                )}
              </details>
              <details>
                <summary>Manage household</summary>
                {d.links?.map((l) => (
                  <div key={l.id}>
                    <a href={href(l.id)}>
                      {l.name} · {l.relation}
                    </a>
                    {save(
                      "unlink",
                      "Remove this link",
                      { other: l.id },
                      <Reason />,
                    )}
                  </div>
                ))}
                <Lookup user={user} onPick={H} />
                {pick &&
                  save(
                    "household",
                    "Link " + pick.name,
                    { other: pick.id },
                    <>
                      <Select
                        title="Confirmed relationship"
                        values={[
                          "Spouses",
                          "Parent and child",
                          "Siblings",
                          "Other family",
                          "Shared household",
                        ]}
                      />
                      <Reason />
                    </>,
                  )}
              </details>
            </>
          )}
          {d.events.map((e, i) => (
            <p key={i}>
              <small>
                {e.recorded.slice(0, 10)} · {e.lane || "Office"} · {e.kind}
              </small>
              {e.value || "Recorded"} {e.due}
            </p>
          ))}
        </>
      )}
      {d && !person && (
        <>
          <div className="wk-tabs">
            {choices.map((x, i) => (
              <button
                key={x}
                aria-pressed={mode === x}
                onClick={() => {
                  P(0);
                  T(x);
                  N("");
                  D(undefined);
                }}
              >
                {
                  [
                    "Tasks",
                    "Requests · " + (d.open ?? 0),
                    "Import decisions",
                    "Handoffs",
                    "Recovery",
                  ][i]
                }
              </button>
            ))}
          </div>
          {mode === "work" && (
            <>
              {!d.work.length && (
                <p>
                  No additional tasks. Open a person’s timeline to schedule a
                  check-in.
                </p>
              )}
              {d.work.map((t) => (
                <article key={t.id}>
                  <a href={href(t.person)}>{t.label} →</a>
                  <p>{t.title}</p>
                  <small>
                    {t.due} · {t.owner}
                  </small>
                  {d.enabled &&
                    save("done", "Mark done", {
                      task: t.id,
                      person: t.person,
                      lane: t.lane,
                      ref: t.ref,
                    })}
                </article>
              ))}
            </>
          )}
          {mode === "requests" && strong && (
            <>
              {d.safeguarding?.map((x, i) => (
                <p key={i}>
                  <a href={href(x.person)}>Contact route needed · {x.name}</a>
                </p>
              ))}
              {d.requests?.map((x) => (
                <details key={x.id}>
                  <summary>
                    {x.channel} · {x.received.slice(0, 10)} ·{" "}
                    {x.body.field || x.body.name}
                  </summary>
                  <small style={{ overflowWrap: "anywhere" }}>
                    Receipt: {x.id}
                  </small>
                  {Object.entries(x.body).map(([k, v]) => (
                    <p key={k}>
                      {k}: {String(v)}
                    </p>
                  ))}
                  <a
                    href={x.member_id ? "/profile/" + x.member_id : "/members"}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Review in Members ↗
                  </a>
                  {d.enabled && (
                    <OfficeDecision item={x} user={user} save={save} />
                  )}
                </details>
              ))}
              {!d.requests?.length && <p>No open requests on this page.</p>}
            </>
          )}
          {mode === "rows" && strong && d.enabled && (
            <>
              {rows.map((r) => (
                <Decision key={r.n} r={r} user={user} save={save} />
              ))}
              {!rows.length && <p>No unresolved submissions on this page.</p>}
            </>
          )}
          {mode === "handoffs" && d.admin && (
            <>
              <h3>Weekly WhatsApp reminders</h3>
              <p>
                Database switch: {d.reminders ? "On" : "Off"}.{" "}
                <a href="/today?view=messages">
                  Review recipients and delivery attempts
                </a>
              </p>
              {strong &&
                d.reminders &&
                d.enabled &&
                save(
                  "pause_reminders",
                  "Pause future reminders",
                  {},
                  <Reason />,
                )}
              <h3>Independent report review</h3>
              {d.escalations.map((r) => (
                <p key={r.report}>
                  {r.cell} · {r.meeting} ·{" "}
                  {r.label || "Escalate to church office"}
                </p>
              ))}
              <h3>Placement acknowledgements</h3>
              {d.placements.map((x) => (
                <p key={x.id}>
                  {x.name} · {x.cell} · {x.role.replaceAll("_", " ")}
                  <small>
                    {x.acked
                      ? "Acknowledged " + x.acked.slice(0, 10)
                      : x.status === "sent_manually"
                        ? "Awaiting acknowledgement · call if delayed"
                        : x.status.replaceAll("_", " ")}
                  </small>
                </p>
              ))}
            </>
          )}
          {mode === "recovery" && strong && (
            <p>
              Latest recorded restore check:{" "}
              {d.recovery
                ? d.recovery.result + " · " + d.recovery.date.slice(0, 10)
                : "None recorded"}
            </p>
          )}
          {mode === "recovery" &&
            strong &&
            d.enabled &&
            save(
              "recovery",
              "Record restore check",
              {},
              <>
                <Select
                  title="Restore result"
                  values={["Restore tested", "Restore failed"]}
                />
                <Reason />
              </>,
            )}
          <div className="wk-between">
            {page > 0 && (
              <button className="wk-button" onClick={() => P(page - 1)}>
                Previous
              </button>
            )}
            {(mode === "work"
              ? d.work
              : mode === "rows"
                ? rows
                : mode === "handoffs"
                  ? d.placements
                  : mode === "requests"
                    ? d.requests
                    : []
            )?.length === 25 && (
              <button className="wk-button" onClick={() => P(page + 1)}>
                Next
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
