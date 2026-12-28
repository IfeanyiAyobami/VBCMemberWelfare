"use client";
import { useState, useEffect } from "react";
import ScreenTheme from "../ScreenTheme";
import { Verify } from "../work/CareActions";
import {
  LinkWorker,
  Modal,
  Search,
  type Member,
  query,
  title,
  account,
  type Roster,
  type Worker,
} from "./WorkerLinks";
type Cell = {
  id: string;
  cell: string;
  area: string;
  name: string;
  placement: string;
  phone?: string;
  email?: string;
  provisional: boolean;
  version: string;
  current_member: boolean;
  possible_duplicate: boolean;
};
function conflict(w: Worker) {
  const m = w.member;
  return (
    !!w.person &&
    (!m ||
      !w.syncing ||
      (!!m.phone &&
        [w.auth_phone, w.team_phone].some((p) => p && m.phone !== p)) ||
      (!!m.email && [w.auth_mail, w.team_mail].some((p) => p && m.email !== p)))
  );
}
const filters = [
  "All",
  "Unlinked",
  "Linked",
  "Possible duplicates",
  "Conflicts",
  "On hold",
  "Home Cell members",
];
export default function Centre({ user }: { user: string }) {
  const [d, set] = useState<Roster>(),
    [cells, save] = useState<Cell[]>(),
    [err, error] = useState(""),
    [revision, refresh] = useState(0),
    [q, search] = useState(""),
    [tab, select] = useState("All"),
    [limit, more] = useState(30);
  const [correction, correct] = useState<Cell>();
  const home = tab === "Home Cell members";
  useEffect(() => {
    let active = true;
    error("");
    set(undefined);
    save(undefined);
    query<Roster>("list", "office")
      .then(async (data) => {
        if (!active) return;
        set(data);
        if (!data.verify && home) {
          const list = await query<Cell[]>("cells", "office");
          if (active) save(list);
        }
      })
      .catch((e) => {
        if (active) error(e.message);
      });
    return () => {
      active = false;
    };
  }, [revision, home]);
  const check = (w: Worker, t: string) =>
    t === "All" ||
    (t === "Unlinked" && !w.person && !w.held) ||
    (t === "Linked" && w.person) ||
    (t === "Possible duplicates" &&
      (w.matches.length > 1 ||
        w.matches.some((x) => x.linked > 0) ||
        (w.member?.linked || 0) > 1)) ||
    (t === "Conflicts" && conflict(w)) ||
    (t === "On hold" && w.held);
  const matches = (text: string) =>
    text.toLowerCase().includes(q.trim().toLowerCase());
  const accounts =
    d?.rows?.filter(
      (w) =>
        check(w, tab) &&
        matches(
          [
            title(w),
            account(w),
            w.member?.name,
            w.member?.phone,
            w.member?.email,
            w.duties?.join(" "),
          ].join(" "),
        ),
    ) || [];
  const list =
    cells?.filter((c) => matches([c.name, c.cell, c.area].join(" "))) || [];
  const reload = () => refresh((n) => n + 1);
  const total = home ? list.length : accounts.length;
  return (
    <main className="rl rl-page">
      <div className="rl-stack">
        <div className="rl-head">
          <a href="/overview">← Church Office</a>
          <ScreenTheme />
        </div>
        <header>
          <small>CHURCH OFFICE</small>
          <h1>Data reconciliation</h1>
          <p>
            Connect each account to its church member. One person can serve in
            several roles.
          </p>
        </header>
        {err && (
          <p role="alert">
            {err} <button onClick={reload}>Try again</button>
          </p>
        )}
        {d?.verify ? (
          <Verify user={user} refresh={reload} />
        ) : !d ? (
          !err && <p role="status">Checking access…</p>
        ) : (
          <>
            {!d.enabled && <p>Changes are disabled.</p>}
            <div className="rl-actions">
              {filters.map((t) => (
                <button
                  key={t}
                  aria-pressed={tab === t}
                  onClick={() => {
                    select(t);
                    more(30);
                    search("");
                  }}
                >
                  {t}{" "}
                  {t !== "Home Cell members" &&
                    d.rows.filter((w) => check(w, t)).length}
                </button>
              ))}
            </div>
            <label>
              Search{" "}
              {home ? "by member, cell or area" : "accounts, members or teams"}
              <input
                value={q}
                type="search"
                onChange={(e) => {
                  search(e.target.value);
                  more(30);
                }}
              />
            </label>
            {home ? (
              <p>
                Home Cell assignments use the Church Office member record. Check
                flagged profiles before making changes.{" "}
                <a href="/home-cell#people">Manage placements</a>
              </p>
            ) : tab === "Conflicts" ? (
              <p>
                Review different contact details, inactive member profiles and
                links awaiting name sync. Login contacts stay separate.
              </p>
            ) : tab === "Possible duplicates" ? (
              <p>
                Shared links and multiple possible matches need a human check.
                Multiple roles can be correct. Records are never merged
                automatically.
              </p>
            ) : null}
            {home && !cells ? (
              !err && <p>Checking placements…</p>
            ) : (
              <>
                <strong role="status">
                  {total} {home ? "placement" : "account"}{total===1?"":"s"}
                </strong>
                <div className="rl-grid">
                  {home
                    ? list.slice(0, limit).map((c, i) => (
                        <article className="rl-panel" key={i}>
                          <small>
                            {!c.current_member
                              ? "Review membership"
                              : c.possible_duplicate
                                ? "Possible duplicate"
                                : "Linked"}
                          </small>
                          <h3>{c.name}</h3>
                          <p>
                            {c.cell} · {c.area}
                          </p>
                          <a href={"/profile/" + c.id}>
                            Open directory record →
                          </a>
                          {d.enabled && c.provisional && (
                            <button onClick={() => correct(c)}>
                              Link to Church Member
                            </button>
                          )}
                        </article>
                      ))
                    : accounts.slice(0, limit).map((w) => (
                        <article key={w.worker} className="rl-panel">
                          <small>
                            {w.held
                              ? "On hold"
                              : w.person
                                ? "Linked"
                                : "Unlinked"}
                            {w.paused ? " · Paused" : ""}
                            {conflict(w) ? " · Check details" : ""}
                          </small>
                          <h3>{title(w)}</h3>
                          <p>{account(w)}</p>
                          <p>{w.duties?.join(" / ")}</p>
                          <p>
                            <b>
                              {w.member?.name ||
                                (!w.person
                                  ? w.matches.length + " possible matches"
                                  : "Inactive profile")}
                            </b>
                          </p>
                          <LinkWorker
                            label={
                              w.person || w.held
                                ? "Review link"
                                : "Link to Church Member"
                            }
                            scope="office"
                            worker={w.worker}
                            onSaved={reload}
                          />
                        </article>
                      ))}
                </div>
                {total > limit && (
                  <button onClick={() => more(limit + 30)}>Show more</button>
                )}
              </>
            )}
          </>
        )}
      </div>
      {correction && (
        <CellCorrection
          cell={correction}
          close={() => correct(undefined)}
          saved={() => {
            correct(undefined);
            reload();
          }}
        />
      )}
    </main>
  );
}
function CellCorrection({
  cell,
  close,
  saved,
}: {
  cell: Cell;
  close: () => void;
  saved: () => void;
}) {
  const [member, choose] = useState<Member>(),
    [reason, set] = useState(""),
    [busy, wait] = useState(false),
    [error, msg] = useState("");
  async function confirm() {
    if (!member || busy) return;
    wait(true);
    try {
      await query("correct_cell", "office", {
        source: cell.id,
        placement: cell.placement,
        version: cell.version,
        person: member.id,
        memberVersion: member.version,
        reason,
        request: crypto.randomUUID(),
      });
      saved();
    } catch (e) {
      msg(
        e instanceof Error
          ? e.message
          : "Could not confirm. Check the current assignment.",
      );
      wait(false);
    }
  }
  return (
    <Modal heading="Check Home Cell placement" close={close} locked={busy}>
      <div className="rl-stack">
        <p>
          <b>
            {cell.name} · {cell.cell}
          </b>
          <br />
          {cell.phone} {cell.email}
        </p>
        {!member ? (
          <Search scope="office" choose={choose} />
        ) : (
          <>
            <section className="rl-panel">
              <small>Official directory member</small>
              <h3>{member.name}</h3>
              <p>
                {member.phone} {member.email}
              </p>
            </section>
            <p>
              Confirm these are the same person. This ends the provisional
              placement and lists the official member in {cell.cell} from today.
              Both profiles and all past attendance stay on file. A member
              already placed elsewhere needs a transfer.
            </p>
            <label>
              How did you verify the match?
              <textarea
                maxLength={400}
                value={reason}
                onChange={(e) => set(e.target.value)}
              />
            </label>
            <button
              className="rl-primary"
              disabled={busy || reason.trim().length < 5}
              onClick={confirm}
            >
              Confirm placement correction
            </button>
            <button
              disabled={busy}
              onClick={() => {
                choose(undefined);
                set("");
                msg("");
              }}
            >
              Choose another member
            </button>
            {error && <p role="alert">{error}</p>}
          </>
        )}
      </div>
    </Modal>
  );
}
