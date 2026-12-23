"use client";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
} from "react";
import type { Membership } from "@/lib/home-cell/model";
import { naira } from "@/lib/home-cell/leader-week";

const endpoint = "/api/home-cell/import-review";
const groups: Record<string, [string, string, string]> = {
  cells: ["Home cells", "Match old names or restore a cell", "cells"],
  duplicates: [
    "Duplicate profiles",
    "Compare records before placement",
    "people",
  ],
  people: ["Member placement", "Verify names and cell assignments", "plus"],
  attendance: ["Attendance", "Check conflicting dates and marks", "check"],
  visits: ["Guest visits", "Check names and contact details", "report"],
  contacts: ["Missing details", "Follow up with Cell Leaders", "shield"],
  finance: ["Financial review", "Compare balances with the treasurer", "money"],
  history: ["Review history", "See who changed what and why", "clock"],
};
const verbs: Record<string, string> = {
  mark: "Save attendance",
  map: "Confirm cell match",
  restore: "Restore cell",
  same: "Keep first profile",
  distinct: "Keep separate",
  place: "Confirm placement",
  archive: "Keep historical only",
  wait: "Keep on hold",
  reconcile: "Record reconciliation",
  visit: "Verify visit",
  release: "Release attendance",
};
const services: Record<string, string> = {
  sunday: "Sunday service",
  home_cell: "Home Cell",
  tuesday: "Tuesday service",
  thursday: "Thursday service",
  leadership_training: "Leadership training",
  cell_evangelism: "Cell evangelism",
  door_to_door: "Door-to-door",
};
const attended = (s: string) =>
  s === "present" ? "Came" : s === "absent" ? "Absent" : "Not recorded";
const day = (s: string) =>
  new Date(s + "T12:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Lagos",
  });
type Mark = { date: string; service: string; mark: string };
type Decision = {
  decision?: string;
  destination?: string;
  mark?: string;
  verified?: number;
  reference?: string;
  released?: number;
  date?: string;
  service?: string;
};
type Row = {
  id: string;
  title: string;
  context: string;
  revision: number;
  state: string;
  section: string;
  destination?: string;
  prerequisite?: string;
  lastNote?: string;
  address?: string;
  leader?: string;
  result?: Decision;
  info: Mark & {
    type: string;
    n: number;
    old: number;
    profiles: number;
    count: number;
    issue: string;
    first: number;
    second: number;
    second_name: string;
    same_phone: boolean | null;
    same_birthday: boolean | null;
    left: string;
    right: string;
    phone: boolean;
    birthday: boolean;
    income: number;
    sent: number;
    expenses: number;
    variance: number;
    retained: number;
    balanced: boolean;
    marks: Mark[];
    action: string;
    by: string;
    reason: string;
    at: string;
    result: Decision;
  };
};
type ResponseData = {
  counts: Record<string, number>;
  rows: Row[];
  cells: { id: string; name: string }[];
  done: number;
};
type Props = {
  roster: Membership[];
  icon: (name: string) => ReactNode;
  onProgress?: () => void;
  onChange: () => Promise<void>;
};
const summary = (d?: Decision) =>
  d?.destination ||
  d?.decision ||
  (d?.mark
    ? day(d.date!) + " · " + services[d.service!] + " · " + attended(d.mark)
    : d?.verified != null
      ? naira(d.verified) + " · " + d.reference + " · Not posted"
      : d?.released
        ? d.released + " marks saved"
        : d?.date
          ? day(d.date)
          : "");
function caption(r: Row) {
  const i = r.info;
  switch (r.section) {
    case "attendance":
      return i.type === "release"
        ? i.count + " historical marks"
        : day(i.date) + " · " + services[i.service];
    case "finance":
      return i.balanced
        ? "Retained: " + naira(i.retained)
        : "Difference: " + naira(i.variance);
    case "contacts":
      return [
        i.phone ? "Phone missing" : "",
        i.birthday ? "Birthday missing" : "",
      ]
        .filter(Boolean)
        .join(" · ");
    case "visits":
      return day(i.date) + " · " + i.issue.replace("hold: ", "");
    case "duplicates":
      return "#" + i.first + " / #" + i.second;
    case "cells":
      return i.type === "map"
        ? "Unmatched · " + i.profiles + " profile(s)"
        : "No verified leader or address";
    case "people":
      return "#" + i.n + " · " + i.issue.replace("hold: ", "");
    default:
      return "";
  }
}
export default function ImportReview({
  roster,
  icon,
  onChange,
  onProgress,
}: Props) {
  const [section, setSection] = useState(""),
    [data, setData] = useState<ResponseData>(),
    [selected, setSelected] = useState<Row>();
  const [reload, setReload] = useState(0),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [query, setQuery] = useState(""),
    [done, setDone] = useState(false),
    [limit, setLimit] = useState(15);
  const [cursors, setCursors] = useState<string[]>([]);
  const anchor = useRef<HTMLElement>(null);
  function focus() {
    requestAnimationFrame(() => anchor.current?.focus());
  }
  function open(key: string) {
    setSection(key);
    setSelected(undefined);
    setQuery("");
    setDone(false);
    setNotice("");
    setCursors([]);
    setLimit(15);
    setData(undefined);
    focus();
  }
  function refresh() {
    setSelected(undefined);
    setReload((x) => x + 1);
    focus();
  }
  useEffect(() => {
    const abort = new AbortController();
    const params = new URLSearchParams({ section });
    if (cursors.length) params.set("before", cursors[cursors.length - 1]);
    setError("");
    setData(undefined);
    fetch(endpoint + "?" + params, { signal: abort.signal, cache: "no-store" })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw Error(body.message);
        if (!abort.signal.aborted) setData(body);
      })
      .catch((e) => {
        if (!abort.signal.aborted)
          setError(
            e instanceof TypeError
              ? "Check your connection."
              : e.message || "Could not load reviews.",
          );
      });
    return () => abort.abort();
  }, [section, reload, cursors]);
  const rows =
    data?.rows.filter(
      (r) =>
        (r.state === "done") === done &&
        [r.title, r.context, caption(r)]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    ) || [];
  const history = section === "history";
  return (
    <section
      className="ir"
      tabIndex={-1}
      ref={anchor}
      aria-label="Data review centre"
    >
      <div className="ir-line">
        {section ? (
          <button
            className="ir-btn"
            onClick={() =>
              selected ? (setSelected(undefined), focus()) : open("")
            }
          >
            ‹ {selected ? "Back to list" : "All reviews"}
          </button>
        ) : (
          <span className="ir-eyebrow">December 2026 import</span>
        )}
        {!selected && (
          <button className="ir-btn" onClick={refresh}>
            Refresh
          </button>
        )}
      </div>
      <h2>{section ? groups[section][0] : "Data review & reconciliation"}</h2>
      {notice && (
        <p className="ir-good" role="status">
          {notice}
        </p>
      )}
      {error ? (
        <p role="alert" className="ir-warn">
          {error}
        </p>
      ) : !data ? (
        <p role="status">Loading records…</p>
      ) : !section ? (
        <>
          <div className="ir-hero">
            <div>
              <small>Review decisions completed</small>
              <strong>{data.done}</strong>
            </div>
            {onProgress && (
              <button className="ir-btn" onClick={onProgress}>
                Verification progress ›
              </button>
            )}
          </div>
          <p>
            Start with Home cells. Records stay on hold until you confirm them.
          </p>
          <div className="ir-grid">
            {Object.entries(groups).map(([key, [title, hint, path]]) => (
              <button className="ir-card" key={key} onClick={() => open(key)}>
                <span className="ir-symbol">{icon(path)}</span>
                <span>
                  <b>{title}</b>
                  <small>{hint}</small>
                </span>
                <strong>{data.counts[key] || 0}</strong>
              </button>
            ))}
          </div>
        </>
      ) : selected ? (
        <ReviewForm
          key={selected.id}
          row={selected}
          data={data}
          roster={roster}
          refresh={refresh}
          saved={(msg) => {
            setNotice(msg);
            refresh();
            void onChange();
          }}
        />
      ) : (
        <>
          {history ? (
            <>
              {data.rows.map((r) => (
                <article className="ir-panel" key={r.id}>
                  <small>
                    {new Date(r.info.at).toLocaleString("en-GB", {
                      timeZone: "Africa/Lagos",
                    })}{" "}
                    WAT · {r.info.by}
                  </small>
                  <b>
                    {r.title} · {r.context}
                  </b>
                  <span>
                    {verbs[r.info.action]} · {summary(r.info.result)}
                  </span>
                  <p>{r.info.reason}</p>
                </article>
              ))}
              {!data.rows.length && <p>No further decisions recorded.</p>}
              <div className="ir-line">
                {cursors.length > 0 && (
                  <button
                    className="ir-btn"
                    onClick={() => {
                      setCursors(cursors.slice(0, -1));
                      focus();
                    }}
                  >
                    Newer decisions
                  </button>
                )}
                {data.rows.length === 50 && (
                  <button
                    className="ir-btn"
                    onClick={() => {
                      setCursors([...cursors, data.rows[49].id]);
                      focus();
                    }}
                  >
                    Older decisions
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              {section === "contacts" && (
                <>
                  <p>
                    Cell Leaders can add a personal number or birthday in My
                    people. Refresh after an update.
                  </p>
                  {onProgress && (
                    <button className="ir-btn" onClick={onProgress}>
                      View verification by cell
                    </button>
                  )}
                </>
              )}
              <label>
                Search this list
                <input
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setLimit(15);
                  }}
                  placeholder="Name, cell, date or reference"
                />
              </label>
              <div className="ir-line">
                <b>
                  {rows.length} {done ? "completed" : "to check"}
                </b>
                {section !== "contacts" && (
                  <button
                    className="ir-btn"
                    onClick={() => {
                      setDone(!done);
                      setLimit(15);
                    }}
                  >
                    {done ? "Show pending" : "Show completed"}
                  </button>
                )}
              </div>
              <div className="ir-grid">
                {rows.slice(0, limit).map((r) => {
                  const content = (
                    <>
                      <b>{r.title}</b>
                      <small>
                        {r.context} · {caption(r)}
                      </small>
                      {r.state === "waiting" && (
                        <small>On hold · {r.lastNote}</small>
                      )}
                      {done && (
                        <>
                          <span>{summary(r.result)}</span>
                          <small>{r.lastNote}</small>
                        </>
                      )}
                    </>
                  );
                  return section === "contacts" || done ? (
                    <article className="ir-panel" key={r.id}>
                      {content}
                    </article>
                  ) : (
                    <button
                      key={r.id}
                      className="ir-card ir-entry"
                      onClick={() => {
                        setNotice("");
                        setSelected(r);
                        focus();
                      }}
                    >
                      <span>{content}</span>
                      <span aria-hidden>›</span>
                    </button>
                  );
                })}
              </div>
              {!rows.length && (
                <p>
                  {query
                    ? "No records match your search."
                    : "No records in this list."}
                </p>
              )}
              {rows.length > limit && (
                <button className="ir-btn" onClick={() => setLimit(limit + 20)}>
                  Show more
                </button>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

function ReviewForm({
  row: r,
  data,
  roster,
  refresh,
  saved,
}: {
  row: Row;
  data: ResponseData;
  roster: Membership[];
  refresh: () => void;
  saved: (s: string) => void;
}) {
  const i = r.info,
    section = r.section;
  const [action, setAction] = useState(""),
    [existing, setExisting] = useState(""),
    [pending, setPending] = useState(false);
  const [error, setError] = useState(""),
    [stale, setStale] = useState(false);
  const [confirm, setConfirm] = useState<Record<string, string> | null>(null);
  const choose: string[] = r.prerequisite
    ? []
    : section === "cells"
      ? [i.type]
      : section === "attendance"
        ? [i.type === "release" ? "release" : "mark"]
        : section === "finance"
          ? ["reconcile"]
          : section === "duplicates"
            ? i.second === 45
              ? ["same", "distinct"]
              : ["same"]
            : section === "visits"
              ? ["visit", "archive"]
              : i.n === 124
                ? ["archive"]
                : ["place", "archive"];
  const candidates = roster.filter(
    (x) =>
      x.cell_id === r.destination &&
      x.care_members &&
      x.care_members.status !== "visitor",
  );
  const match = candidates.find((x) => x.member_id === existing)?.care_members;
  const selectedCell = data.cells.find((x) => x.id === r.destination)?.name;
  const field = (key: string, label: string, max = 100, initial = "") => (
    <label>
      {label}
      <input name={key} required maxLength={max} defaultValue={initial} />
    </label>
  );
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    if (values.reason.trim().length < 6) {
      setError("Give a reason of at least six characters.");
      return;
    }
    if (action === "place" && r.destination) values.cell = r.destination;
    if (action === "place" && !existing) delete values.existing;
    setConfirm(values);
    setError("");
    e.currentTarget.scrollIntoView({ block: "start" });
  }
  async function save() {
    if (!confirm || pending) return;
    setPending(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...confirm,
          id: r.id,
          revision: r.revision,
          action,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.message);
        setStale(!!body.stale);
        setConfirm(null);
        return;
      }
      saved(
        action === "wait"
          ? "Kept on hold."
          : action === "reconcile"
            ? "Review saved. No money posted."
            : "Saved to review history.",
      );
    } catch {
      setStale(true);
      setConfirm(null);
      setError("Could not confirm the save. Refresh to check the result.");
    } finally {
      setPending(false);
    }
  }
  return (
    <form className="ir-panel ir-form" onSubmit={submit}>
      <h3>{r.title}</h3>
      <small>
        {r.context} · {caption(r)}
      </small>
      {r.lastNote && <p>Last note: {r.lastNote}</p>}
      {r.prerequisite && <p className="ir-warn">{r.prerequisite}</p>}
      {section === "people" && (
        <p>
          {i.count} historical marks.{" "}
          {i.n === 124
            ? "Recorded as a non-member. Keep membership separate."
            : selectedCell
              ? "Verified destination: " +
                selectedCell +
                ". Historical attendance is reviewed separately."
              : "Check the destination before placement."}
        </p>
      )}
      {section === "duplicates" && (
        <>
          <p>
            First #{i.first}: {r.title}
            <br />
            Second #{i.second}: {i.second_name}
          </p>
          <p>
            {i.same_phone == null
              ? "Phone missing"
              : i.same_phone
                ? "Same phone"
                : "Phone numbers differ"}{" "}
            ·{" "}
            {i.same_birthday == null
              ? "Birthday missing"
              : i.same_birthday
                ? "Same birthday"
                : "Birthdays differ"}
          </p>
          <small>
            {i.second === 45
              ? "Confirm whether these are one person before placing either record."
              : "The second profile is archived. If these are different people, keep on hold for administrator review."}{" "}
            No attendance is decided here.
          </small>
        </>
      )}
      {section === "attendance" &&
        (i.type === "release" ? (
          <>
            <p>
              Check these dates before releasing the register. This can add a
              historical door-to-door date if the month has none.
            </p>
            <details>
              <summary>Show all {i.count} marks</summary>
              {i.marks.map((m) => (
                <p key={m.date + m.service}>
                  {day(m.date)} · {services[m.service]} · {attended(m.mark)}
                </p>
              ))}
            </details>
          </>
        ) : (
          <>
            <p className="ir-warn">
              #{i.first}: {attended(i.left)} · #{i.second}: {attended(i.right)}
            </p>
            <p>
              Use the original register. Neither profile takes priority for
              attendance.
            </p>
          </>
        ))}
      {section === "finance" && (
        <>
          <dl>
            {(
              [
                ["Offerings", i.income],
                ["Expenses", i.expenses],
                ["Excess", i.sent],
                ["Calculated", i.income - i.expenses - i.sent],
                ["Recorded balance", i.retained],
                ["Difference", i.variance],
              ] as [string, number][]
            ).map(([key, v]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{naira(v)}</dd>
              </div>
            ))}
          </dl>
          <p className={i.balanced ? "ir-good" : "ir-warn"}>
            {i.balanced
              ? "Source figures balance."
              : "Figures need reconciliation."}{" "}
            Confirm with the treasurer. This never posts to the ledger.
          </p>
        </>
      )}
      <fieldset hidden={!!confirm} disabled={pending || stale}>
        <label>
          Decision
          <select
            required
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setExisting("");
              setError("");
            }}
          >
            <option value="">Choose what to do</option>
            {[...choose, "wait"].map((k) => (
              <option key={k} value={k}>
                {verbs[k]}
              </option>
            ))}
          </select>
        </label>
        {action === "map" && (
          <label>
            Verified current cell
            <select name="cell" required defaultValue="">
              <option value="">Choose area and cell</option>
              {data.cells.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <small>
              Only match the same historical cell. Placement is a separate step.
            </small>
          </label>
        )}
        {action === "restore" && (
          <>
            {field("address", "Verified meeting address", 500, r.address || "")}
            {field("leader", "Confirmed leader name", 150, r.leader || "")}
            <small>
              Confirm the cell is meeting. Restoration updates its directory
              entry. Manage sign-in separately in Leaders &amp; access.
            </small>
          </>
        )}
        {action === "place" && (
          <label>
            Member record
            <select
              name="existing"
              value={existing}
              onChange={(e) => setExisting(e.target.value)}
            >
              <option value="">
                Create a profile after checking for duplicates
              </option>
              {candidates.map((c) => (
                <option key={c.member_id} value={c.member_id}>
                  Link {c.care_members?.other_names} {c.care_members?.surname} ·{" "}
                  {c.member_id.slice(0, 6)}
                </option>
              ))}
            </select>
            <small>
              Link only a verified person in this cell. Shared phone numbers
              stay blank on new profiles.
            </small>
          </label>
        )}
        {(action === "place" || action === "visit") && (
          <div key={existing} className="ir-fields">
            {field("given", "Verified other names", 120, match?.other_names)}
            {field("surname", "Verified surname", 100, match?.surname)}
          </div>
        )}
        {action === "visit" && (
          <>
            <label>
              Verified phone number
              <input
                type="tel"
                inputMode="tel"
                name="phone"
                maxLength={32}
                required
              />
            </label>
            <label className="ir-check">
              <input name="verified" type="checkbox" required value="yes" />I
              verified this visit and the contact with the guest or their
              guardian.
            </label>
            <small>
              No messaging consent or church membership will be added.
            </small>
          </>
        )}
        {action === "mark" && (
          <label>
            Verified attendance
            <select name="value" required defaultValue="">
              <option value="">Choose a mark</option>
              <option value="present">Came</option>
              <option value="absent">Absent</option>
            </select>
          </label>
        )}
        {action === "reconcile" && (
          <>
            <label>
              Verified retained amount (₦)
              <input
                name="amount"
                required
                inputMode="decimal"
                pattern="[0-9]{1,10}([.][0-9]{1,2})?"
                placeholder="Enter an amount without commas"
              />
            </label>
            {field("reference", "Treasurer’s reference", 120)}
          </>
        )}
        {action === "archive" && (
          <p>
            Keep this source record in the archive without adding it to the live
            list.
          </p>
        )}
        <label>
          Reason or evidence
          <textarea
            required
            name="reason"
            minLength={6}
            maxLength={400}
            rows={3}
            placeholder="What did you verify? Leave out personal numbers."
          />
        </label>
        <button className="ir-btn primary" type="submit">
          Check decision
        </button>
      </fieldset>
      {error && (
        <p className="ir-warn" role="alert">
          {error}
        </p>
      )}
      {stale && (
        <button type="button" className="ir-btn" onClick={refresh}>
          Refresh list
        </button>
      )}
      {confirm && (
        <div className="ir-fields" role="group" aria-label="Check decision">
          <b>
            {verbs[action]} · {r.title}
          </b>
          {action === "place" && (
            <p>{existing ? "Link existing member" : "Create a new profile"}</p>
          )}
          {Object.entries(confirm)
            .filter(([k]) => !["verified", "existing"].includes(k))
            .map(([k, v]) => (
              <p key={k}>
                {k === "cell"
                  ? data.cells.find((c) => c.id === v)?.name
                  : k === "value"
                    ? attended(v)
                    : k === "amount"
                      ? naira(Number(v))
                      : v}
              </p>
            ))}
          <small>
            {action === "wait"
              ? "This record will stay open."
              : "This will complete this decision."}{" "}
            Your account and reason will be recorded.
          </small>
          <button
            type="button"
            disabled={pending}
            onClick={save}
            className="ir-btn primary"
          >
            {pending ? "Saving…" : "Confirm and save"}
          </button>
          <button
            type="button"
            className="ir-btn"
            disabled={pending}
            onClick={() => setConfirm(null)}
          >
            Change decision
          </button>
        </div>
      )}
    </form>
  );
}
