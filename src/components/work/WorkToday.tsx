"use client";
import { useEffect, useState, type ReactNode } from "react";
import type { StaffIdentity } from "@/lib/auth/types";
import MobileDock, { CareIcon } from "../mobile/MobileDock";
import CareActions from "./CareActions";
import OfficePhone, { OfficeBar, OIcon, WorkRing, usePhone, workParts } from "../office/OfficePhone";
import "./work.css";

const labels: Record<string, string> = {
  home: "My work today",
  actions: "Care actions",
  people: "People",
  visitors: "Visitation · Follow Up",
  ihf: "Follow Through · IHFs",
  converts: "Recent converts",
  metrics: "Leadership reports",
  security: "Access & recovery",
  messages: "Communications",
  profiles: "Household review",
  imports: "Import review",
  more: "Workspaces",
  person: "Care timeline",
};
const lanes = ["visitors", "ihf", "converts"];
const stamp = (s?: string) =>
  s
    ? new Date(s.length === 10 ? s + "T12:00:00Z" : s).toLocaleDateString(
        "en-GB",
        {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "Africa/Lagos",
        },
      )
    : "Not recorded";
const icon: Record<string, string> = {
  home: "home",
  actions: "book",
  people: "people",
  visitors: "phone",
  ihf: "people",
  converts: "book",
  messages: "phone",
  metrics: "history",
  security: "help",
  profiles: "cells",
  more: "more",
  imports: "history",
};
const href = (view: string) => "/today?view=" + view;
const jump = (id: string) => "/today?view=person&person=" + id;
type Row = {
  label: string;
  person: string;
  lane: string;
  ref: string;
  owner?: string;
  due?: string;
  state?: string;
  next_step?: string;
  title?: string;
  done?: string;
  visit?: string;
  progress?: string;
  last_contact?: string;
  can_contact?: boolean;
};
type Home = {
  today: string;
  care: boolean;
  office: boolean;
  admin: boolean;
  coordinator: boolean;
  guestQueue: number;
  counts: Record<string, number> | null;
  operations?: Record<string, number>;
  birthdays?: { id: string; name: string; occasion: string }[];
  tasks: Row[];
  total: number;
  overdue: number;
};
type Profile = {
  name: string;
  status?: string;
  cases: Row[];
  family?: { id: string; name: string }[];
  potential?: string[];
  timeline: { event: string; stamp: string; kind: string }[];
  legacy?: boolean;
  official?: string;
};
type Comms = {
  live: boolean;
  manual: number;
  week: string;
  targets: {
    role: string;
    ending: string;
    outstanding: number;
    opted: string;
  }[];
  dispatch: {
    sunday: string;
    state: string;
    recipients: number;
    slot: number;
  }[];
  jobs: { channel: string; purpose: string; status: string; jobs: number }[];
  whatsapp: { mode: string; state: string; jobs: number }[];
  greetings: number;
};
type Safety = {
  staff: number;
  admins: string[];
  locked: number;
  held: number;
  photos: number;
  ledger: number;
  attendance: number;
  members: number;
  reminders: boolean;
  reviews: Record<string, number>;
};
type Page = { rows: Row[]; total: number };
type Measures = Record<string, [number, number]>;
type ImportData = {
  available: boolean;
  total: number;
  imported: number;
  rows: {
    n: number;
    label: string;
    reason: string[];
    related: number[];
    matches: number;
  }[];
};
function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="wk-card">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
function Line({
  link,
  title,
  sub,
  end,
  mark = "history",
}: {
  link: string;
  title: string;
  sub?: string;
  end?: ReactNode;
  mark?: string;
}) {
  return (
    <a className="wk-line" href={link}>
      <span className="wk-square">
        <CareIcon name={mark} />
      </span>
      <span>
        {title}
        {sub && <small>{sub}</small>}
      </span>
      {end !== undefined ? <b>{end}</b> : <span aria-hidden>›</span>}
    </a>
  );
}
function Empty({ children }: { children: ReactNode }) {
  return <p className="wk-empty">{children}</p>;
}
function Person({
  data,
  office,
  admin,
  id,
}: {
  data: Profile;
  office: boolean;
  admin: boolean;
  id: string;
}) {
  const [type, setType] = useState("");
  return (
    <div className="wk-columns">
      <div className="wk-pile">
        <Card title={data.name}>
          {data.status && (
            <p>
              {data.status.replaceAll("_", " ")}
              {data.legacy ? " · Existing member" : ""}
              {data.official ? " · Joined " + stamp(data.official) : ""}
            </p>
          )}
          {office && (
            <Line
              title="Open original profile"
              link={"/profile/" + id}
              mark="people"
            />
          )}
          {data.cases.map((c) => (
            <article key={c.lane + c.ref}>
              <h3>{labels[c.lane]}</h3>
              <small>
                {c.owner || "Unassigned"} · {c.state?.replaceAll("_", " ")}
              </small>
              <p>
                {c.next_step}
                {c.due ? " · " + stamp(c.due) : ""}
              </p>
              <small>Last check-in: {stamp(c.last_contact)}</small>
              {c.lane === "visitors" ? (
                <small>
                  Home visit permission: {c.visit || "Confirm before visiting"}
                </small>
              ) : (
                <small>See Record care for New Life Basics.</small>
              )}
              {!c.can_contact && (
                <p className="wk-warn">
                  Check permission and any guardian requirements before contact.
                </p>
              )}
              <Line
                link={
                  c.lane === "converts"
                    ? "/converts?case=" + c.ref
                    : "/followups?person=" + id
                }
                title={
                  c.lane === "converts"
                    ? "Open convert checklist"
                    : "Open care record"
                }
                mark={icon[c.lane]}
              />
            </article>
          ))}
        </Card>
        {admin && (
          <Card title="Household review">
            <small>
              Same address only. A shared address does not confirm a family
              relationship.
            </small>
            {data.family?.map((x) => (
              <Line
                key={x.id}
                link={jump(x.id)}
                title={x.name}
                sub="Address match"
                mark="cells"
              />
            ))}
            {!data.family?.length && (
              <Empty>No other matching address found.</Empty>
            )}
            {data.potential?.map((x) => (
              <Line
                key={x}
                link={jump(x)}
                title="Review same-name profile"
                sub="Kept separate"
              />
            ))}
          </Card>
        )}
      </div>
      <Card title="Activity timeline">
        <div className="wk-tabs">
          {["", ...new Set(data.timeline.map((x) => x.kind))].map((k) => (
            <button
              key={k}
              aria-pressed={k === type}
              onClick={() => setType(k)}
            >
              {k || "All"}
            </button>
          ))}
        </div>
        {data.timeline
          .filter((x) => !type || x.kind === type)
          .map((x, i) => (
            <article key={i}>
              <small>
                {stamp(x.stamp)} · {x.kind}
              </small>
              {x.event}
            </article>
          ))}
        {!data.timeline.length && (
          <Empty>No dated activity in your scope.</Empty>
        )}
      </Card>
    </div>
  );
}
function Messages({ d }: { d: Comms }) {
  return (
    <div className="wk-columns">
      <div className="wk-pile">
        <Card title="Report reminders">
          <p>
            Database switch: <strong>{d.live ? "On" : "Off"}</strong>
          </p>
          <small>
            Week ending {stamp(d.week)} · Eligible now. Delivery also needs the
            provider and scheduler.
          </small>
          <p>
            Cell Leaders: Sun 7 pm, Mon 10 am, Tue 5 pm. Area Leaders: Wed 8 am.
            Lagos time.
          </p>
          {d.targets.map((t, i) => (
            <article key={i}>
              {t.role} · •••• {t.ending}
              <small>
                {t.outstanding} outstanding · opted in {stamp(t.opted)}
              </small>
            </article>
          ))}
          {!d.targets.length && (
            <Empty>No opted-in recipients currently due.</Empty>
          )}
          <Line
            title="Review handoffs or pause reminders"
            link="/today?view=actions&filter=handoffs"
          />
          <Line
            title="Call list & report status"
            link="/home-cell#reports"
            mark="phone"
          />
          <Line
            title="Manual placement notices"
            end={d.manual}
            link="/home-cell#placing"
          />
        </Card>
        <Card title="Reminder history">
          {d.dispatch.map((t, i) => (
            <article key={i}>
              {t.recipients} · {t.state}
              <small>
                {stamp(t.sunday)} ·{" "}
                {["Sunday", "Monday", "Tuesday", "Wednesday"][t.slot]}
              </small>
            </article>
          ))}
          {!d.dispatch.length && <Empty>No recorded attempts.</Empty>}
        </Card>
      </div>
      <Card title="Communications · 30 days">
        <p>
          Provider acceptance does not confirm delivery. Check unknown attempts
          before resending.
        </p>
        {d.jobs.map((x, i) => (
          <article key={i}>
            {x.channel} · {x.purpose}
            <small>
              {x.jobs} ·{" "}
              {x.status === "sent" ? "Sent, delivery unconfirmed" : x.status}
            </small>
          </article>
        ))}
        {d.whatsapp.map((x, i) => (
          <article key={i}>
            WhatsApp · {x.mode}
            <small>
              {x.jobs} · {x.state}
            </small>
          </article>
        ))}
        <article>Greetings recorded: {d.greetings}</article>
        {!d.jobs.length && !d.whatsapp.length && (
          <Empty>No message jobs or WhatsApp records in this period.</Empty>
        )}
      </Card>
    </div>
  );
}

function Security({ d }: { d: Safety }) {
  return (
    <div className="wk-columns">
      <div className="wk-pile">
        <Card title="Access review">
          <p>
            {d.staff} active staff · {d.admins?.length || 0} administrators
          </p>
          {d.admins?.map((x, i) => (
            <article key={i}>{x}</article>
          ))}
          <p>
            Member portal: {d.locked} PIN locks · {d.held} holds
          </p>
          <Line title="Home Cell leadership audit" link="/home-cell#audit" />
        </Card>
        <Card title="Unresolved data checks">
          {Object.entries(d.reviews).map(([k, n]) => (
            <article key={k}>
              {k.replaceAll("_", " ")} · {n}
            </article>
          ))}
          <Line title="Open Data Review" link="/home-cell#data-review" />
        </Card>
      </div>
      <Card title="Recovery checks">
        <p>
          Backup and restore status: <strong>Not verified</strong>
        </p>
        <small>
          Use these live counts to check a separate restored copy. A row count
          alone cannot prove a backup is complete.
        </small>
        {Object.entries({
          "Current profiles": d.members,
          "Home Cell marks": d.attendance,
          "Cell ledger entries": d.ledger,
          "Photo records": d.photos,
        }).map(([k, n]) => (
          <article key={k}>
            {k} · {n}
          </article>
        ))}
        <p>Report reminders here: {d.reminders ? "On" : "Off"}</p>
        <ol>
          <li>
            Restore the database and private files to a separate test project
            with sending disabled.
          </li>
          <li>Compare totals and open a sample photo.</li>
          <li>
            Check restricted and admin logins. Keep a dated recovery record with
            the office.
          </li>
        </ol>
      </Card>
    </div>
  );
}
function Reports({
  d,
  days,
  set,
}: {
  d: Measures;
  days: number;
  set: (n: number) => void;
}) {
  return (
    <Card title="Connection and participation">
      <div className="wk-tabs">
        {[30, 90, 365].map((n) => (
          <button key={n} aria-pressed={days === n} onClick={() => set(n)}>
            {n} days
          </button>
        ))}
      </div>
      <p>
        First six measures: reviewed guests, new members and assigned converts
        whose observation period has ended. The other measures use the last
        closed report week or current totals.
      </p>
      <div className="wk-measures">
        {Object.entries(d).map(([k, [a, b]]) => (
          <article key={k}>
            {k}
            <strong>{b ? Math.round((100 * a) / b) + "%" : "—"}</strong>
            <small>{b ? a + " of " + b : "No eligible records"}</small>
            {b > 0 && <progress value={a} max={b} />}
          </article>
        ))}
      </div>
      <p>
        Missing evidence is not a confirmed absence. Report deadlines use the
        latest submission timestamp.
      </p>
      <button className="wk-button" onClick={() => window.print()}>
        Print report
      </button>
    </Card>
  );
}
const sections: Record<string, string> = {
  "New members to place": "/home-cell#placing",
  "Reports awaiting review": "/home-cell#reports",
  "CFC waiting list": "/followups#cfc",
  "Cell balance alerts": "/home-cell#balances",
  "Data review": "/home-cell#data-review",
};
export default function WorkToday({ staff }: { staff: StaffIdentity }) {
  const [view, V] = useState(""),
    [id, I] = useState(""),
    [filter, F] = useState(""),
    [page, P] = useState(0),
    [search, S] = useState(""),
    [days, D] = useState(30),
    [error, E] = useState(""),
    [rev, R] = useState(0),
    [dark, T] = useState(true);
  const [data, B] = useState<{ h: Home; body: unknown; time: string } | null>(
    null,
  );
  const retry = () => R((x) => x + 1);
  useEffect(() => {
    const q = new URLSearchParams(location.search),
      v = q.get("view") || "home";
    T(document.documentElement.dataset.theme === "dark");
    V(Object.hasOwn(labels, v) ? v : "home");
    I(q.get("person") || "");
    F(q.get("filter") || "");
    const recheck = () => {
      if (!document.hidden) {
        retry();
      }
    };
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) recheck();
    };
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("pageshow", restore);
    window.addEventListener("online", recheck);
    const timer = setInterval(recheck, 180000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", recheck);
      window.removeEventListener("pageshow", restore);
      document.removeEventListener("visibilitychange", recheck);
    };
  }, []);
  useEffect(() => {
    if (!view) return;
    const controller = new AbortController();
    const read = async (action: string) => {
      const r = await fetch("/api/work", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          viewer: staff.user_id,
          person: id || undefined,
          view,
          filter,
          page,
          search,
          days,
        }),
        cache: "no-store",
        signal: controller.signal,
      });
      const x = await r.json();
      if (!r.ok && [401, 403].includes(r.status) && !controller.signal.aborted)
        B(null);
      if (!r.ok) throw Error(x.message || "Could not load your work.");
      return x;
    };
    if (view !== "person") B(null);
    E("");
    const timer = setTimeout(
      () => {
        void Promise.all([
          read("home"),
          ["home", "more", "actions"].includes(view)
            ? null
            : read(
                lanes.includes(view) || view === "people" || view === "profiles"
                  ? "people"
                  : view,
              ),
        ])
          .then(([h, body]) => {
            if (!controller.signal.aborted)
              B({
                h,
                body,
                time: new Date().toLocaleTimeString("en-GB", {
                  timeZone: "Africa/Lagos",
                  hour: "2-digit",
                  minute: "2-digit",
                }),
              });
          })
          .catch((e) => {
            if (!controller.signal.aborted)
              E(
                e instanceof TypeError
                  ? "Check your connection and retry."
                  : e.message,
              );
          });
      },
      search ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [view, id, filter, page, search, days, rev, staff.user_id]);
  const h = data?.h,
    body = data?.body,
    people = body as Page,
    imports = body as ImportData;
  const go = (k: string) => location.assign(k.startsWith("/") ? k : href(k));
  const nav = [
    "home",
    "people",
    ...(h?.admin || h?.care ? ["actions"] : []),
    ...(h?.care ? lanes : []),
    ...(h?.admin
      ? ["profiles", "imports", "messages", "metrics", "security"]
      : []),
    "more",
  ];
  const filters = (values: Record<string, string>) => (
    <div className="wk-tabs">
      {Object.entries(values).map(([k, t]) => (
        <button
          key={k}
          aria-pressed={filter === k}
          onClick={() => {
            F(k);
            P(0);
            const u = new URL(location.href);
            u.searchParams.set("filter", k);
            history.replaceState(null, "", u);
          }}
        >
          {t}
        </button>
      ))}
    </div>
  );
  const pager = (n: number) =>
    n > 30 && (
      <div className="wk-between">
        <button
          className="wk-button"
          disabled={!page}
          onClick={() => P(page - 1)}
        >
          Previous
        </button>
        <small>
          {page + 1} / {Math.ceil(n / 30)}
        </small>
        <button
          className="wk-button"
          disabled={(page + 1) * 30 >= n}
          onClick={() => P(page + 1)}
        >
          Next
        </button>
      </div>
    );
  const directory =
    lanes.includes(view) || view === "people" || view === "profiles";
  const list = (rows: Row[]) =>
    rows.map((r, i) => (
      <Line
        key={i}
        link={jump(r.person)}
        title={r.label}
        mark={icon[r.lane] || "people"}
        sub={[
          r.title || r.next_step || r.state?.replaceAll("_", " "),
          r.owner || (lanes.includes(r.lane) ? "Unassigned" : ""),
          r.due ? stamp(r.due) : "",
        ]
          .filter(Boolean)
          .join(" · ")}
        end={
          r.done ? (
            "Done"
          ) : r.due && h && r.due < h.today ? (
            <span className="wk-late">Overdue</span>
          ) : undefined
        }
      />
    ));
  const n = h?.counts || {},
    sum = lanes.reduce((a, k) => a + (n[k] || 0), 0);
  // v4.19: Church Office staff without care work get the approved office phone design.
  const phone = usePhone();
  const officePhone = phone && !!h?.office && !h?.care;
  const links: [string, string][] = [
    ...(h?.office
      ? ([
          ["Church Office overview", "/overview"],
          ["Members", "/members"],
          ["Guest cards", "/guests"],
        ] as [string, string][])
      : []),
    ...(h?.care || !h?.office
      ? ([
          ["Follow Through", "/followups"],
          ["Convert care", "/converts"],
        ] as [string, string][])
      : []),
    ...(h?.coordinator
      ? ([
          ["Care teams", "/care-teams"],
          ["CFC", "/followups#cfc"],
        ] as [string, string][])
      : []),
    ...(h?.admin
      ? ([["Home Cell Office", "/home-cell"]] as [string, string][])
      : []),
  ];
  const dock = [
    "home",
    "people",
    h?.care ? "visitors" : "more",
    h?.admin ? "metrics" : h?.care ? "converts" : "/guests",
  ];
  return (
    <div className={"wk-app" + (officePhone ? " op-wk" : "")}>
      <aside>
        <a className="wk-brand" href="/today">
          <img
            width="44"
            height="44"
            src="/assets/image-7d4e31b34082.png"
            alt=""
          />
          Vine Branch
          <br />
          Member Care
        </a>
        <nav>
          {nav.map((k) => (
            <a
              key={k}
              href={href(k)}
              aria-current={view === k ? "page" : undefined}
            >
              <CareIcon name={icon[k]} />
              {labels[k]}
            </a>
          ))}
        </nav>
      </aside>
      <main>
        <header className="wk-between">
          <h1>{labels[view] || "Member Care"}</h1>
          <button
            className="wk-button"
            onClick={() => {
              const mode = dark ? "light" : "dark";
              T(!dark);
              document.documentElement.dataset.theme = mode;
              try {
                localStorage.setItem("vbc-care-theme", mode);
              } catch {}
            }}
          >
            {dark ? "Light" : "Dark"} mode
          </button>
        </header>
        {officePhone && (
          <div className="op-wk-top">
            <OfficeBar
              title={labels[view] || "My work"}
              back={view === "home" ? "/overview" : "/today"}
              backLabel={view === "home" ? "Overview" : "My work today"}
            />
            {view === "home" && h && (
              <>
                {(() => {
                  const parts = workParts({ total: h.total || 0, overdue: h.overdue || 0, guestQueue: h.guestQueue || 0, counts: h.counts, operations: h.operations || {}, care: h.care });
                  const [lead, ...rest] = parts;
                  return (
                    <section className="op-wk-ring" aria-label="What is waiting today">
                      <WorkRing parts={parts} />
                      <span>
                        <small>Waiting for you</small>
                        <strong>{lead ? `${lead.n} ${lead.label}` : "All clear"}</strong>
                        {rest.map((p) => (
                          <a key={p.key} href={p.href} className="op-wk-part">
                            <i style={{ background: p.color }} aria-hidden="true" />
                            {p.n} {p.label}
                          </a>
                        ))}
                        {!lead && <em>Every queue is empty</em>}
                        {!!h.overdue && <em className="late">{h.overdue} care {h.overdue === 1 ? "task" : "tasks"} overdue</em>}
                      </span>
                    </section>
                  );
                })()}
                <p className="op-wk-date">
                  {stamp(h.today)} · Ibadan
                </p>
              </>
            )}
          </div>
        )}
        {view === "actions" && (
          <CareActions
            user={staff.user_id}
            start={["rows", "handoffs"].includes(filter) ? filter : "work"}
          />
        )}
        {view === "person" && id && (h?.admin || h?.care) && (
          <CareActions
            key={id}
            user={staff.user_id}
            person={id}
            cases={(body as Profile | undefined)?.cases || []}
          />
        )}
        {view === "person" && (
          <a href={href("people")} className="wk-button">
            All people
          </a>
        )}
        {directory && (
          <div className="wk-card">
            <input
              aria-label="Search people"
              type="search"
              placeholder="Search by name"
              value={search}
              maxLength={100}
              onChange={(e) => {
                S(e.target.value);
                P(0);
              }}
            />
            {lanes.includes(view) &&
              filters({
                "": "Active",
                mine: "Mine",
                unassigned: "Unassigned",
                overdue: "Overdue",
                all: "All",
              })}
          </div>
        )}
        {error ? (
          <Card title="Could not refresh">
            <p role="alert">{error}</p>
            <button className="wk-button" onClick={retry}>
              Retry
            </button>{" "}
            <a className="wk-button" href="/today">
              Today
            </a>
          </Card>
        ) : !data || !h ? (
          <p role="status">Checking records…</p>
        ) : (
          <>
            {view === "home" && (
              <>
                <div className="wk-hero">
                  <small>{stamp(h.today)} · Ibadan</small>
                  <h2>Hello, {staff.display_name.split(/[@\s]/)[0]}</h2>
                  <p>
                    {h.care
                      ? h.overdue
                        ? h.overdue + " overdue · Check what needs attention."
                        : "No overdue care tasks."
                      : "Review guest cards and church records."}
                  </p>
                </div>
                <div className="wk-columns">
                  <div className="wk-pile">
                    {h.care && (
                      <Card title="Care tasks">
                        <Line
                          mark="book"
                          link="/today?view=actions"
                          title="Care actions"
                          sub="Open tasks and reviews"
                        />
                        {filters({
                          "": "Open",
                          mine: "Mine",
                          waiting: "Waiting on others",
                          overdue: "Overdue",
                          completed: "Completed today",
                        })}
                        <small>
                          {h.total}{" "}
                          {filter === "completed"
                            ? "check-ins today"
                            : "next steps · including upcoming work"}
                        </small>
                        {list(h.tasks)}
                        {!h.tasks.length && (
                          <Empty>Nothing in this list.</Empty>
                        )}
                        {pager(h.total)}
                      </Card>
                    )}
                    {h.office && (
                      <Card title="Church Office">
                        <Line
                          link="/guests"
                          title="Guest cards to review"
                          end={h.guestQueue}
                          mark="people"
                        />
                        {Object.entries(h.operations || {}).map(([k, x]) => (
                          <Line
                            key={k}
                            link={sections[k] || "/home-cell"}
                            title={k}
                            end={x}
                          />
                        ))}
                      </Card>
                    )}
                  </div>
                  <div className="wk-pile">
                    {h.care && (
                      <Card title="Active care">
                        <div
                          className="wk-ring"
                          style={{
                            background: sum
                              ? "conic-gradient(#6656eb " +
                                (100 * (n.visitors || 0)) / sum +
                                "%,#18ac90 0 " +
                                (100 * ((n.visitors || 0) + (n.ihf || 0))) /
                                  sum +
                                "%,#faac53 0)"
                              : "var(--edge)",
                          }}
                        >
                          <strong>
                            {sum}
                            <small>Journeys</small>
                          </strong>
                        </div>
                        {lanes.map((k) => (
                          <Line
                            key={k}
                            link={href(k)}
                            title={labels[k]}
                            mark={icon[k]}
                            end={n[k] || 0}
                          />
                        ))}
                        <small>
                          One person may have more than one journey.
                        </small>
                      </Card>
                    )}
                    {h.office && (
                      <Card title="Celebrations today">
                        {h.birthdays?.map((x) => (
                          <Line
                            key={x.id}
                            link={jump(x.id)}
                            title={x.name}
                            sub={x.occasion}
                          />
                        ))}
                        {!h.birthdays?.length && (
                          <Empty>No dates recorded for today.</Empty>
                        )}
                      </Card>
                    )}
                  </div>
                </div>
              </>
            )}
            {directory && (
              <Card title={people.total + " records"}>
                {view === "profiles" && (
                  <p>
                    Shared addresses are leads for review, not verified
                    relationships.
                  </p>
                )}
                {list(people.rows)}
                {!people.rows.length && <Empty>No matches in this view.</Empty>}
                {pager(people.total)}
              </Card>
            )}
            {view === "person" && (
              <Person
                data={body as Profile}
                id={id}
                admin={h.admin}
                office={h.office}
              />
            )}
            {view === "security" && <Security d={body as Safety} />}
            {view === "messages" && <Messages d={body as Comms} />}
            {view === "metrics" && (
              <Reports d={body as Measures} days={days} set={D} />
            )}
            {view === "imports" && (
              <Card title="December membership workbook">
                <Line
                  title="Resolve pending rows"
                  sub="The original batch totals below are preserved for the audit."
                  link="/today?view=actions&filter=rows"
                />
                {!imports.available ? (
                  <Empty>Private batch not installed in this project.</Empty>
                ) : (
                  <>
                    <p>
                      {imports.imported} imported · {imports.total} held at
                      import
                    </p>
                    {imports.rows.map((x) => (
                      <article key={x.n}>
                        <strong>
                          Row {x.n} · {x.label || "No name"}
                        </strong>
                        <small>{x.reason.join(" · ")}</small>
                        {!!x.related.length && (
                          <p>Compare rows {x.related.join(", ")}</p>
                        )}
                        {!!x.matches && (
                          <small>
                            {x.matches} possible register or guest matches
                          </small>
                        )}
                      </article>
                    ))}
                    {pager(imports.total)}
                  </>
                )}
              </Card>
            )}
            {view === "more" && (
              <Card title="Open a workspace">
                {links.map(([title, path]) => (
                  <Line key={title} title={title} link={path} />
                ))}
                {nav
                  .filter((k) => k !== "more")
                  .map((k) => (
                    <Line
                      key={k}
                      title={labels[k]}
                      link={href(k)}
                      mark={icon[k]}
                    />
                  ))}
              </Card>
            )}
            <footer className="wk-between">
              <small>Updated {data.time} WAT</small>
              <button className="wk-button" onClick={retry}>
                Refresh
              </button>
              <button
                className="wk-button"
                onClick={async () => {
                  try {
                    const r = await fetch("/api/auth/logout", {
                      method: "POST",
                    });
                    if (!r.ok) throw Error();
                    location.replace("/access");
                  } catch {
                    E("Could not sign out. Check your connection and retry.");
                  }
                }}
              >
                Sign out
              </button>
            </footer>
            {officePhone && view === "home" && (
              <a className="op-wk-more" href={href("more")}>
                <OIcon n="grid" s={20} />
                <span>All My work views</span>
                <OIcon n="next" s={18} />
              </a>
            )}
            {officePhone ? (
              <OfficePhone staff={staff} where="other" />
            ) : (
            <MobileDock
              items={dock.map((k, i) => ({
                key: k,
                label: [
                  "Today",
                  "People",
                  h.care ? "Visitors" : "More",
                  h.admin ? "Reports" : h.care ? "Converts" : "Guests",
                ][i],
                icon: icon[k],
                onSelect: () => go(k),
                active: view === k,
              }))}
              actions={nav.map((k) => ({
                key: k,
                label: labels[k],
                icon: icon[k],
                onSelect: () => go(k),
              }))}
            />
            )}
          </>
        )}
      </main>
    </div>
  );
}
