"use client";

import { useTheme } from "./useTheme";
import MobileDock from "./mobile/MobileDock";
import { useEffect, useState } from "react";
import "./home-cell/leader-app.css";
import "./cfc.css";
import { usePhone, OIcon, OfficeTheme } from "./office/OfficePhone";
import { FollowDock, FollowHello, FollowBar, FollowTag } from "./journey/FollowPhone";
import { switchAccount } from "@/lib/auth/switch-account";
import "./cfc-phone.css";
type Cohort = { id: string; name: string; starts_on: string };
type Session = {
  id: string;
  cohort_id: string;
  lesson: number;
  held_on: string;
  topic: string;
  venue: string;
};
type Attendance = {
  session_id: string;
  lesson: number;
  date: string;
  status: string;
  cohort_id: string;
  cohort_name?: string;
};
type Certificate = {
  certificate_number?: string;
  certificate_awarded_on?: string;
  certificate_ready_on?: string;
  certificate_collected_on?: string;
  certificate_collected_by_name?: string;
};
type Baptism = Certificate & {
  member_id: string;
  name: string;
  scheduled_on?: string;
  baptised_on?: string;
};
type Person = Certificate & {
  id: string;
  name: string;
  phone?: string;
  cohorts: string[];
  attendance: Attendance[];
  completed_on?: string;
  review?: { submitted_at?: string; approved_at?: string };
};
export type CfcData = {
  manager: boolean;
  canOrganize: boolean;
  name: string;
  cohorts: Cohort[];
  sessions: Session[];
  people: Person[];
  leaders: { user_id: string; name: string; active: boolean }[];
  baptisms?: Baptism[];
  candidates: { id: string; name: string }[];
  waiting?: {
    id: string;
    name: string;
    joined_on: string | null;
    added_on?: string;
    legacy?: boolean;
    source?: string;
    phone?: string | null;
    cell?: string | null;
  }[];
  teaching: { cohort_id: string; user_id: string }[];
};
const lessons = [1, 2, 3, 4, 5, 6, 7];
export const completedLessons = (p: Person) => [
  ...new Set(
    p.attendance.filter((a) => a.status === "present").map((a) => a.lesson),
  ),
];
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const labelDate = (s: string) =>
  new Date(s + "T12:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export default function CfcDashboard({
  initial,
  embedded = false,
}: {
  initial?: CfcData;
  embedded?: boolean;
}) {
  const [data, setData] = useState<CfcData | undefined>(initial),
    [tab, setTab] = useState("Classes"),
    [dark, setDark] = useTheme(),
    [search, setSearch] = useState(""),
    [adding, setAdding] = useState(false),
    [waitAdding, setWaitAdding] = useState(false),
    [memberSearch, setMemberSearch] = useState(""),
    [matches, setMatches] = useState<CfcData["candidates"]>([]),
    [lookupBusy, setLookupBusy] = useState(false),
    [attendanceSearch, setAttendanceSearch] = useState(""),
    [baptismFilter,setBaptismFilter] = useState("all"),
    [filter, setFilter] = useState("all"),
    [cohort, setCohort] = useState(""),
    [session, setSession] = useState(""),
    [person, setPerson] = useState<Person | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [attendanceBack, setAttendanceBack] = useState("Classes"),
    [marks, setMarks] = useState<Record<string, "present" | "absent">>({}),
    [correction, setCorrection] = useState(""),
    /* v4.25 phone design (board "Foundational Class · phone") */
    [planCohort, setPlanCohort] = useState(""),
    [newGroup, setNewGroup] = useState(false),
    [dates, setDates] = useState<{ first: string; venue: string; topics: Record<number, string> } | null>(null),
    [certTab, setCertTab] = useState<"cert" | "baptism">("cert"),
    [certFilter, setCertFilter] = useState<"ready" | "approve" | "collected">("ready"),
    [reminders, setReminders] = useState<{ name: string; phone: string; text: string }[]>([]);
  const phone = usePhone() && !embedded;
  async function load(query = "") {
    const r = await fetch("/api/cfc?search=" + encodeURIComponent(query), {
      cache: "no-store",
    });
    const d = await r.json();
    if (!r.ok) throw Error(d.message);
    setData(d);
    return d as CfcData;
  }
  useEffect(() => {
    void load().catch((e) => setError(e.message));
  }, []);
  async function write(action: string, values: Record<string, unknown>) {
    const r = await fetch("/api/cfc", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, data: values }),
    });
    const d = await r.json();
    if (!r.ok) throw Error(d.message);
  }
  async function save(action: string, values: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await write(action, values);
      await load();
      setNotice("Saved successfully.");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  function form(action: string, fields: React.ReactNode) {
    return (
      <form
        className="cfc-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = e.currentTarget;
          if (await save(action, Object.fromEntries(new FormData(f))))
            f.reset();
        }}
      >
        {fields}
        <button disabled={busy}>
          {(
            {
              enrol: "Enrol participant",
              waitlist_add: "Add to waiting list",
              baptism_register: "Register member",
              baptism_schedule: "Save schedule",
              baptism_complete: "Confirm baptism",
              certificate_issue: "Record issue",
              certificate_ready: "Mark ready",
              certificate_collect: "Confirm collection",
            } as Record<string, string>
          )[action] || "Save"}
        </button>
      </form>
    );
  }
  function matchesPerson(
    p: { name: string; phone?: string | null },
    query: string,
  ) {
    const digits = query.replace(/\D/g, "").replace(/^0/, "");
    return (
      p.name.toLowerCase().includes(query.trim().toLowerCase()) ||
      (/^[+0-9 ()-]+$/.test(query) &&
        digits.length >= 3 &&
        !!p.phone?.replace(/\D/g, "").includes(digits))
    );
  }
  function memberLookup(action: "enrol" | "baptism_register" | "waitlist_add") {
    return (
      <section className="cfc-card">
        <p>
          Choose an existing church member. A joining date is not required for
          confirmed long-standing members.
        </p>
        <form
          className="cfc-search"
          onSubmit={async (e) => {
            e.preventDefault();
            setLookupBusy(true);
            setError("");
            setMatches([]);
            try {
              const r = await fetch(
                "/api/cfc?search=" + encodeURIComponent(memberSearch.trim()),
                { cache: "no-store" },
              );
              const result = await r.json();
              if (!r.ok) throw Error(result.message);
              setMatches(result.candidates);
              if (!result.candidates.length)
                setNotice("No confirmed members found.");
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "Member search failed.",
              );
            } finally {
              setLookupBusy(false);
            }
          }}
        >
          <input
            aria-label="Search church members"
            placeholder="Name or phone number"
            required
            minLength={2}
            maxLength={120}
            value={memberSearch}
            onChange={(e) => {
              setMemberSearch(e.target.value);
              setMatches([]);
              setNotice("");
            }}
          />
          <button disabled={lookupBusy}>
            {lookupBusy ? "Searching…" : "Find member"}
          </button>
        </form>
        {matches.length > 0 &&
          form(
            action,
            <>
              <label>
                Member
                <select name="member" required>
                  <option value="">Choose member</option>
                  {matches.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              {action === "waitlist_add" && (
                  <label>
                    Note (optional)
                    <input name="note" maxLength={500} placeholder="For example: delayed CFC because of work" />
                  </label>
              )}
              {action === "enrol" && (
                <label>
                  Cohort
                  <select name="cohort" required defaultValue={cohort}>
                    <option value="">Choose cohort</option>
                    {cohortOptions()}
                  </select>
                </label>
              )}
            </>,
          )}
      </section>
    );
  }
  function certificate(
    p: Certificate,
    id: string,
    kind: "cfc" | "baptism",
    milestone?: string,
  ) {
    const action = !p.certificate_number
      ? "certificate_issue"
      : !p.certificate_ready_on
        ? "certificate_ready"
        : "certificate_collect";
    return (
      <section className="cfc-card">
        <h3>{kind === "cfc" ? "CFC certificate" : "Baptism certificate"}</h3>
        {!milestone ? (
          <p>
            Record{" "}
            {kind === "cfc" ? "approved CFC completion" : "actual baptism"}{" "}
            first.
          </p>
        ) : (
          <>
            <p>
              {p.certificate_collected_on
                ? "Collected"
                : p.certificate_ready_on
                  ? "Ready for collection"
                  : p.certificate_number
                    ? "Issued"
                    : "Not issued"}
              {p.certificate_number && " · " + p.certificate_number}
            </p>
            {p.certificate_awarded_on && (
              <p>Issued: {labelDate(p.certificate_awarded_on)}</p>
            )}
            {p.certificate_collected_on ? (
              <p>
                Collected {labelDate(p.certificate_collected_on)}
                {p.certificate_collected_by_name &&
                  " · handed over by " + p.certificate_collected_by_name}
              </p>
            ) : (
              form(
                action,
                <>
                  <input type="hidden" name="member" value={id} />
                  <input type="hidden" name="kind" value={kind} />
                  {action === "certificate_issue" && (
                    <label>
                      Certificate number
                      <input name="number" required maxLength={100} />
                    </label>
                  )}
                  <label>
                    {action === "certificate_issue"
                      ? "Issue date"
                      : action === "certificate_ready"
                        ? "Ready for collection date"
                        : "Collection date"}
                    <input
                      type="date"
                      name="date"
                      required
                      defaultValue={today()}
                      min={
                        p.certificate_ready_on ||
                        p.certificate_awarded_on ||
                        milestone
                      }
                      max={today()}
                    />
                  </label>
                </>,
              )
            )}
          </>
        )}
      </section>
    );
  }
  const current = data?.people.find((p) => p.id === person?.id) || person;
  const visiblePeople = (data?.people || []).filter(
    (p) =>
      (!cohort || p.cohorts.includes(cohort)) &&
      matchesPerson(p, search) &&
      (filter === "all" ||
        (filter === "certificate" ? !!p.completed_on && !p.certificate_collected_on :
          filter.startsWith("lesson:") ? !completedLessons(p).includes(Number(filter.split(":")[1])) :
          filter === "complete"
          ? completedLessons(p).length === 7
          : completedLessons(p).length < 7)),
  );
  const sessions = (data?.sessions || []).filter(
    (s) => !cohort || s.cohort_id === cohort,
  );
  function cohortOptions() {
    return data?.cohorts.map((c) => (
      <option key={c.id} value={c.id}>
        {c.name}
      </option>
    ));
  }
  function exportCsv() {
    const rows = [
      ["Name", "Completed classes", "Missing classes", "Completed on"],
      ...visiblePeople.map((p) => [
        p.name,
        completedLessons(p).join(" / "),
        lessons.filter((n) => !completedLessons(p).includes(n)).join(" / "),
        p.completed_on || "",
      ]),
    ];
    const csv = rows
      .map((r) =>
        r
          .map(
            (v) =>
              '"' +
              (/^[=+@\-\t\r]/.test(v) ? "'" : "") +
              v.replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "CFC_Class_Progress.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const orderedSessions = [...(data?.sessions || [])].sort((a, b) =>
    a.held_on.localeCompare(b.held_on),
  );
  const next = orderedSessions.find((s) => s.held_on >= today());
  const selected = orderedSessions.find((s) => s.id === session);
  const roster = selected
    ? (data?.people || []).filter((p) => p.cohorts.includes(selected.cohort_id))
    : [];
  const saved = (p: Person) =>
    p.attendance.find((a) => a.session_id === session)?.status;
  const changes = roster.filter(
    (p) => !p.completed_on && marks[p.id] && marks[p.id] !== saved(p),
  );
  const corrections = changes.filter(saved);
  const missed = (p: Person) =>
    [
      ...new Set(
        p.attendance
          .filter(
            (a) =>
              a.status === "absent" && !completedLessons(p).includes(a.lesson),
          )
          .map((a) => a.lesson),
      ),
    ].sort();
  const missing = current
    ? lessons.filter((n) => !completedLessons(current).includes(n))
    : [];
  const makeups = orderedSessions.filter(
    (s) => missing.includes(s.lesson) && s.held_on >= today(),
  );
  const firstMakeup = makeups[0];
  const scheduledBaptisms = (data?.baptisms || [])
    .filter((p) => p.scheduled_on && !p.baptised_on)
    .sort((a, b) => a.scheduled_on!.localeCompare(b.scheduled_on!));
  const personBaptism = data?.baptisms?.find(
    (p) => p.member_id === current?.id,
  );
  const classDate = (s: Session) =>
    new Date(s.held_on + "T12:00:00Z").toLocaleDateString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  const baptismStatus = (p?: Baptism) =>
    p?.baptised_on
      ? "Baptised · " + labelDate(p.baptised_on)
      : p?.scheduled_on
        ? "Scheduled · " + labelDate(p.scheduled_on)
        : p
          ? "Registered"
          : "Not registered";
  const avatar = (name: string) =>
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((n) => n[0])
      .join("")
      .toUpperCase();
  function go(screen: string) {
    if (!embedded && typeof window.scrollTo === "function" && window.scrollY)
      window.scrollTo(0, 0);
    setTab(screen);
    setAdding(false);
    setSearch("");
    setMemberSearch("");
    setMatches([]);
    setNotice("");
    setError("");
  }
  function openPerson(p: Person) {
    go("Person");
    setPerson(p);
  }
  function openAttendance(s: Session) {
    setAttendanceBack(tab === "Plan" ? "Plan" : "Classes");
    go("Attendance");
    setSession(s.id);
    setMarks({});
    setCorrection("");
    setAttendanceSearch("");
  }
  function makeUpButton(s: Session, p: Person, label: string) {
    return p.cohorts.includes(s.cohort_id) ? (
      <span>Enrolled</span>
    ) : data?.canOrganize ? (
      <button
        className="lx-btn lx-primary"
        disabled={busy}
        onClick={() =>
          void save("enrol", { member: p.id, cohort: s.cohort_id })
        }
      >
        {label}
      </button>
    ) : (
      <span>Ask the coordinator to add this participant.</span>
    );
  }
  async function saveAttendance() {
    if (
      !selected ||
      busy ||
      !changes.length ||
      selected.held_on > today() ||
      (corrections.length && correction.trim().length < 5)
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    setReminders([]);
    let count = 0;
    const absentNow = changes.filter((p) => marks[p.id] === "absent" && p.phone);
    try {
      for (const p of changes) {
        const status = marks[p.id];
        await write("attendance", {
          member: p.id,
          session: selected.id,
          status,
          note: saved(p) ? correction.trim() : "",
        });
        count++;
        setData(
          (prev) =>
            prev && {
              ...prev,
              people: prev.people.map((row) =>
                row.id !== p.id
                  ? row
                  : {
                      ...row,
                      attendance: [
                        ...row.attendance.filter(
                          (a) => a.session_id !== selected.id,
                        ),
                        {
                          session_id: selected.id,
                          cohort_id: selected.cohort_id,
                          lesson: selected.lesson,
                          date: selected.held_on,
                          status,
                          cohort_name: prev.cohorts.find(
                            (c) => c.id === selected.cohort_id,
                          )?.name,
                        },
                      ],
                    },
              ),
            },
        );
        setMarks((prev) => {
          const rest = { ...prev };
          delete rest[p.id];
          return rest;
        });
      }
      setCorrection("");
      setNotice("Attendance saved.");
      /* v4.25: WhatsApp make-up reminders for the people marked absent (the leader presses send). */
      const nextSame = orderedSessions.find((x) => x.lesson === selected.lesson && x.held_on > selected.held_on);
      setReminders(
        absentNow.map((p) => ({
          name: p.name,
          phone: p.phone!,
          text: `Hello ${p.name.split(" ")[0]}, we missed you at Foundational Class ${selected.lesson} (${selected.topic}) today.${nextSame ? ` You can make it up on ${classDate(nextSame)}${nextSame.venue ? " at " + nextSame.venue : ""}.` : " We'll let you know when Class " + selected.lesson + " runs again."} God bless you.`,
        })),
      );
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Could not save attendance.";
      setError(
        (count ? count + " saved. " : "") +
          message +
          " Unsaved marks are still here.",
      );
    } finally {
      setBusy(false);
    }
  }
  function baptismCard(p: Baptism) {
    return (
      <article className="cfc-card" key={p.member_id}>
        <h2>{p.name}</h2>
        <p>
          {p.baptised_on
            ? "Baptised · " + labelDate(p.baptised_on)
            : p.scheduled_on
              ? "Scheduled · " + labelDate(p.scheduled_on)
              : "Registered"}
        </p>
        {!p.baptised_on && (
          <>
            {form(
              "baptism_schedule",
              <>
                <input type="hidden" name="member" value={p.member_id} />
                <label>
                  Schedule baptism
                  <input type="date" name="date" required min={today()} />
                </label>
              </>,
            )}
            {form(
              "baptism_complete",
              <>
                <input type="hidden" name="member" value={p.member_id} />
                <label>
                  Actual baptism date
                  <input type="date" name="date" required max={today()} />
                </label>
              </>,
            )}
          </>
        )}
        {certificate(p, p.member_id, "baptism", p.baptised_on)}
      </article>
    );
  }
  const back =
    tab === "Person"
      ? "People"
      : tab === "Attendance"
        ? attendanceBack
        : ["Plan", "Baptism"].includes(tab)
          ? "Classes"
          : "";
  const active =
    tab === "Person"
      ? "People"
      : ["Plan", "Baptism"].includes(tab)
        ? "Classes"
        : tab;
  /* ---------- v4.25 phone design (board "Foundational Class · phone") ---------- */
  const wa = (phoneNo: string, text?: string) =>
    "https://wa.me/" + phoneNo.replace(/\D/g, "").replace(/^0/, "234") + (text ? "?text=" + encodeURIComponent(text) : "");
  const cohortName = (id: string) => data?.cohorts.find((c) => c.id === id)?.name || "Group";
  const missedFor = (p: Person) => missed(p);
  function Dots({ p, size = 24 }: { p: Person; size?: number }) {
    const done = completedLessons(p);
    const miss = missedFor(p);
    return (
      <span className="kx-dots" role="img" aria-label={`${done.length} of 7 classes done${miss.length ? ", missed " + miss.map((n) => "Class " + n).join(", ") : ""}`}>
        {lessons.map((n) => (
          <span key={n} className={done.includes(n) ? "d" : miss.includes(n) ? "m" : ""} style={{ width: size, height: size }}>{n}</span>
        ))}
      </span>
    );
  }
  const personTag = (p: Person): [string, "red" | "amber" | "green" | "violet" | "grey"] =>
    missedFor(p).length && !p.completed_on
      ? ["MAKE-UP", "red"]
      : p.certificate_collected_on
        ? ["CERTIFICATE COLLECTED", "green"]
        : p.certificate_ready_on
          ? ["CERTIFICATE READY", "amber"]
          : p.completed_on
            ? ["APPROVED", "green"]
            : completedLessons(p).length === 7
              ? [p.review?.submitted_at ? "WAITING FOR APPROVAL" : "SEND FOR APPROVAL", "violet"]
              : ["ON TRACK", "green"];
  const task = (tone: string, icon: string, title: string, sub: string, n: number, kind: "red" | "amber" | "green" | "violet", on: () => void, key: string) => (
    <button key={key} type="button" className="kx-task" onClick={on}>
      <span className={"kx-ic " + tone}><OIcon n={icon} s={22} /></span>
      <span className="kx-tt"><b>{title}</b><small>{sub}</small></span>
      <FollowTag tone={kind}>{n}</FollowTag>
      <OIcon n="next" s={18} />
    </button>
  );
  function phoneView() {
    const d = data;
    const makeups = (d?.people || []).filter((p) => !p.completed_on && missedFor(p).length);
    const toSubmit = (d?.people || []).filter((p) => !p.completed_on && completedLessons(p).length === 7 && !p.review?.submitted_at);
    const toApprove = (d?.people || []).filter((p) => !p.completed_on && p.review?.submitted_at && !p.review?.approved_at);
    const ready = (d?.people || []).filter((p) => p.certificate_ready_on && !p.certificate_collected_on);
    const waitingN = d?.waiting?.length || 0;
    const nextCohortPeople = next ? (d?.people || []).filter((p) => p.cohorts.includes(next.cohort_id)) : [];
    const groupLessons = (cid: string) => {
      const ss = orderedSessions.filter((x) => x.cohort_id === cid);
      const done = new Set(ss.filter((x) => x.held_on < today()).map((x) => x.lesson));
      return { ss, done };
    };
    const bar = (title: string, back: string, onBack: () => void, right?: React.ReactNode) => (
      <FollowBar title={title} backLabel={back} onBack={onBack} right={right} />
    );
    const signOut = () => {
      setBusy(true);
      void switchAccount("cfc").then((ok) => {
        if (!ok) {
          setError("Sign-out failed. Try again.");
          setBusy(false);
        }
      });
    };
    const alerts = (
      <>
        {error && <p className="lx-alert" role="alert">{error}</p>}
        {notice && <p className="lx-notice" role="status">{notice}</p>}
      </>
    );
    let body: React.ReactNode;
    if (!d) {
      body = (
        <>
          {bar("Classes", "Back", () => location.assign("/access?switch=1&from=cfc"))}
          {error ? (
            <>
              <p className="lx-alert" role="alert">Classes are unavailable right now. Try again in a minute.</p>
              <button className="lx-btn" onClick={() => void load().then(() => setError("")).catch((e) => setError(e.message))}>Try again</button>
            </>
          ) : (
            <p className="kx-muted" role="status">Loading your classes…</p>
          )}
        </>
      );
    } else if (tab === "Classes") {
      const { done } = next ? groupLessons(next.cohort_id) : { done: new Set<number>() };
      body = (
        <>
          <FollowHello name={d.name || "Leader"} role={d.manager ? "Follow Through Coordinator · CFC" : "CFC leader"} onSearch={() => go("People")} nameClass="kx-hello-h" />
          {alerts}
          <section className="kx-next" aria-label="Next class">
            <div className="kx-next-top">
              <span>{next ? (next.held_on === today() ? "NEXT CLASS · TODAY" : "NEXT CLASS") : "NO CLASS PLANNED"}</span>
              {next && <em>{cohortName(next.cohort_id)}</em>}
            </div>
            {next ? (
              <>
                <h2>Class {next.lesson} · {next.topic}</h2>
                <p className="kx-next-meta"><span>{classDate(next)}</span>{next.venue && <span>{next.venue}</span>}</p>
                <div className="kx-strip" aria-hidden="true">
                  {lessons.map((n) => <span key={n} className={done.has(n) ? "d" : n === next.lesson ? "n" : ""} />)}
                </div>
                <div className="kx-next-foot"><span>Class {next.lesson} of 7</span><span>{nextCohortPeople.length} {nextCohortPeople.length === 1 ? "person" : "people"}</span></div>
                <button type="button" className="kx-next-go" onClick={() => openAttendance(next)}><OIcon n="check" s={18} /> Take attendance</button>
              </>
            ) : (
              <>
                <h2>Set the next class date</h2>
                <button type="button" className="kx-next-go" onClick={() => go("Plan")}><OIcon n="cal" s={18} /> Plan classes</button>
              </>
            )}
          </section>
          {(makeups.length || waitingN || toSubmit.length || toApprove.length || ready.length) ? <h2 className="kx-h2">Needs you</h2> : null}
          <div className="kx-tasks">
            {makeups.length > 0 && task("p", "phone", "Needs a make-up class", makeups.slice(0, 2).map((p) => `${p.name} missed ${missedFor(p).map((n) => "Class " + n).join(", ")}`).join(" · "), makeups.length, "red", () => { setFilter("missing"); go("People"); }, "mk")}
            {waitingN > 0 && task("a", "people", "Waiting to start a class", "Joined the church · not in a group yet", waitingN, "amber", () => go("Waiting"), "wt")}
            {toSubmit.length > 0 && task("g", "check", "Finished all 7 · send for approval", "Ready for the Coordinator", toSubmit.length, "green", () => { setFilter("complete"); go("People"); }, "sb")}
            {d.manager && toApprove.length > 0 && task("v", "task", "Completions to approve", "Sent by the class leaders", toApprove.length, "violet", () => { setFilter("complete"); go("People"); }, "ap")}
            {ready.length > 0 && task("v", "card", "Certificates to hand out", "Ready at the church office", ready.length, "violet", () => { setCertTab("cert"); setCertFilter("ready"); go("Baptism"); }, "ct")}
          </div>
          {d.cohorts.length > 0 && (
            <>
              <div className="kx-sec"><h2 className="kx-h2">Your groups</h2><button type="button" className="kx-seeall" onClick={() => go("Plan")}>See all <OIcon n="next" s={14} /></button></div>
              {[...d.cohorts].sort((a, b) => b.starts_on.localeCompare(a.starts_on)).slice(0, 4).map((c) => {
                const g = groupLessons(c.id);
                const n = d.people.filter((p) => p.cohorts.includes(c.id)).length;
                const nx = g.ss.find((x) => x.held_on >= today());
                return (
                  <button key={c.id} type="button" className="kx-group" onClick={() => { setPlanCohort(c.id); go("Plan"); }}>
                    <span className="kx-group-top"><span><b>{c.name}</b><small>{n} {n === 1 ? "person" : "people"} · {nx ? `next: Class ${nx.lesson} ${nx.held_on === today() ? "today" : labelDate(nx.held_on)}` : g.done.size === 7 ? "finished" : "no date set"}</small></span><em>{g.done.size}/7</em></span>
                    <span className="kx-bar"><span className={g.done.size === 7 ? "full" : ""} style={{ width: `${(g.done.size / 7) * 100}%` }} /></span>
                  </button>
                );
              })}
            </>
          )}
        </>
      );
    } else if (tab === "Attendance" && selected) {
      const nOk = roster.filter((p) => (marks[p.id] ?? saved(p)) === "present").length;
      const nNo = roster.filter((p) => (marks[p.id] ?? saved(p)) === "absent").length;
      const isMakeup = (p: Person) => p.cohorts.length > 1 && p.attendance.some((a) => a.lesson === selected.lesson && a.session_id !== selected.id);
      const row = (p: Person) => (
        <div className="kx-mark" key={p.id}>
          <span className="kx-av">{avatar(p.name)}</span>
          <span className="kx-tt"><b>{p.name}</b><small>{p.completed_on ? "Completion confirmed" : isMakeup(p) ? "Make-up" : `${completedLessons(p).length} of 7 done`}</small></span>
          <span className="kx-seg" role="group" aria-label={"Attendance for " + p.name}>
            {(["present", "absent"] as const).map((st) => {
              const on = (marks[p.id] ?? saved(p)) === st;
              return (
                <button key={st} type="button" aria-pressed={on} className={on ? (st === "present" ? "c" : "a") : ""} disabled={busy || selected.held_on > today() || !!p.completed_on}
                  onClick={() => { setError(""); setNotice(""); setMarks((prev) => ({ ...prev, [p.id]: st })); }}>
                  {on && <span aria-hidden>✓ </span>}{st === "present" ? "Came" : "Absent"}
                </button>
              );
            })}
          </span>
        </div>
      );
      const own = roster.filter((p) => !isMakeup(p));
      const extra = roster.filter(isMakeup);
      body = (
        <>
          {bar("Who came?", attendanceBack, () => go(attendanceBack))}
          <div className="kx-center"><b>Class {selected.lesson} · {selected.topic}</b><small>{cohortName(selected.cohort_id)} · {classDate(selected)}{selected.venue ? " · " + selected.venue : ""}</small></div>
          {alerts}
          {selected.held_on > today() ? (
            <p className="lx-notice">Attendance opens on the class date.</p>
          ) : (
            <section className="kx-card kx-counts">
              <span><b className="ok">{nOk}</b><small>Came</small></span>
              <span><b className="bad">{nNo}</b><small>Absent</small></span>
              <span><b>{roster.length - nOk - nNo}</b><small>Not marked</small></span>
              <button type="button" className="kx-soft" disabled={busy || !roster.some((p) => !p.completed_on)}
                onClick={() => setMarks(Object.fromEntries(roster.filter((p) => !p.completed_on).map((p) => [p.id, "present"])))}>✓ Everyone came</button>
            </section>
          )}
          <section className="kx-card"><h3>{cohortName(selected.cohort_id)} · {own.length}</h3>{own.map(row)}{!own.length && <p className="kx-muted">Nobody in this group yet.</p>}</section>
          {extra.length > 0 && <section className="kx-card"><h3>Make-up for Class {selected.lesson} · {extra.length}</h3>{extra.map(row)}</section>}
          {d.canOrganize && (
            <button type="button" className="kx-link" onClick={() => { setCohort(""); setFilter("lesson:" + selected.lesson); go("People"); }}>
              <OIcon n="plus" s={18} /> Add someone from another group
            </button>
          )}
          {!!corrections.length && (
            <label className="lx-field">
              Reason for changing a saved mark
              <input value={correction} disabled={busy} maxLength={1000} onChange={(e) => setCorrection(e.target.value)} placeholder="At least 5 characters" />
            </label>
          )}
          {reminders.length > 0 && (
            <section className="kx-card">
              <h3>Send make-up reminders</h3>
              <p className="kx-muted">WhatsApp opens with the message ready. You press send there.</p>
              {reminders.map((r) => (
                <a key={r.phone} className="kx-wa" href={wa(r.phone, r.text)} target="_blank" rel="noopener noreferrer"><OIcon n="wa" s={18} /> {r.name}</a>
              ))}
            </section>
          )}
          {selected.held_on <= today() && (
            <>
              <p className="kx-hint">After you save, WhatsApp opens with a make-up reminder ready for each absent person.</p>
              <div className="lx-stick">
                <button className="lx-btn lx-primary" disabled={busy || !changes.length || (!!corrections.length && correction.trim().length < 5)} onClick={() => void saveAttendance()}>
                  {busy ? "Saving…" : changes.length ? `Save attendance · ${nOk} came` : "Save attendance"}
                </button>
              </div>
            </>
          )}
        </>
      );
    } else if (tab === "People") {
      const chips: [string, string][] = [["all", `All · ${d.people.length}`], ["missing", `Missed a class · ${makeups.length}`], ["complete", "Finished"], ["certificate", "Certificate due"]];
      const list = visiblePeople.filter((p) => filter !== "missing" || (missedFor(p).length && !p.completed_on));
      body = (
        <>
          {bar("People", "Classes", () => go("Classes"), <span className="kx-acts">{d.canOrganize && <button type="button" className="kx-plus" aria-label="Add a participant" onClick={() => setAdding(!adding)}><OIcon n="plus" s={22} /></button>}<OfficeTheme /></span>)}
          {alerts}
          {adding && memberLookup("enrol")}
          <div className="kx-search">
            <label><OIcon n="search" s={20} /><input aria-label="Search participants" placeholder="Search name or phone" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
            <select aria-label="Choose a group" value={cohort} onChange={(e) => setCohort(e.target.value)}>
              <option value="">All groups</option>
              {cohortOptions()}
            </select>
          </div>
          <div className="kx-chips" role="group" aria-label="Show participants">
            {chips.map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k || (k === "all" && filter.startsWith("lesson:"))} onClick={() => setFilter(k)}>{l}</button>)}
          </div>
          {filter.startsWith("lesson:") && <p className="kx-hint">Showing people who still need Class {filter.split(":")[1]}. Open a person to add them to a class.</p>}
          {list.map((p) => {
            const [tg, tk] = personTag(p);
            return (
              <button key={p.id} type="button" className="kx-prow" onClick={() => openPerson(p)}>
                <span className="kx-row"><span className="kx-av">{avatar(p.name)}</span><span className="kx-tt"><b>{p.name}</b><small>{p.cohorts.map(cohortName).join(", ")}{missedFor(p).length && !p.completed_on ? " · missed " + missedFor(p).map((n) => "Class " + n).join(", ") : ""}</small></span><FollowTag tone={tk}>{tg}</FollowTag></span>
                <span className="kx-row"><Dots p={p} /><em className="kx-of">{completedLessons(p).length}/7</em></span>
              </button>
            );
          })}
          {!list.length && <p className="kx-muted kx-card">No matching participants.</p>}
          <button type="button" className="lx-btn" onClick={exportCsv}><OIcon n="upload" s={18} /> Download progress (CSV)</button>
        </>
      );
    } else if (tab === "Person" && current) {
      body = (
        <>
          <section className="kx-hero">
            <div className="kx-hero-bar">
              <button type="button" className="kx-glass" aria-label="People" onClick={() => go("People")}><OIcon n="back" s={20} /></button>
              <OfficeTheme glass />
            </div>
            <div className="kx-row"><span className="op-photo kx-photo">{avatar(current.name)}</span><span className="kx-tt"><b className="kx-hero-name">{current.name}</b><small>{current.cohorts.map(cohortName).join(", ")}{current.phone ? " · " + current.phone : ""}</small></span></div>
            <div className="kx-hero-box">
              <div className="kx-row"><b>{completedLessons(current).length} of 7 classes done</b>{missing.length > 0 && !current.completed_on && <span className="kx-hero-warn">{missedFor(current).length ? "Missed " + missedFor(current).map((n) => "Class " + n).join(", ") : "Still to do: " + missing.join(", ")}</span>}</div>
              <Dots p={current} size={34} />
            </div>
          </section>
          {alerts}
          {missing.length > 0 && !current.completed_on && (
            <section className="kx-warn">
              <p><b>{firstMakeup ? `Make-up: Class ${firstMakeup.lesson} is ${firstMakeup.held_on === today() ? "today" : classDate(firstMakeup)}` : `No date yet for Class ${missing[0]}`}</b>{firstMakeup && <><br />{cohortName(firstMakeup.cohort_id)} · {classDate(firstMakeup)}{firstMakeup.venue ? " · " + firstMakeup.venue : ""}</>}</p>
              {firstMakeup && makeUpButton(firstMakeup, current, `Add ${current.name.split(" ")[0]} to that class`)}
            </section>
          )}
          {current.phone && (
            <div className="lx-two">
              <a className="lx-btn" href={"tel:" + current.phone}><OIcon n="phone" s={18} /> Call</a>
              <a className="lx-btn lx-wabtn" href={wa(current.phone)} target="_blank" rel="noreferrer"><OIcon n="wa" s={18} /> WhatsApp</a>
            </div>
          )}
          <section className="kx-card">
            <h3>After the 7 classes</h3>
            <div className="kx-line"><span className="kx-ic s"><OIcon n="check" s={18} /></span><span className="kx-tt"><b>Send for approval</b><small>{current.completed_on ? "Approved " + labelDate(current.completed_on) : current.review?.submitted_at ? "Sent · waiting for the Coordinator" : "When all 7 are done"}</small></span>
              {current.completed_on ? <FollowTag tone="green">APPROVED</FollowTag> : current.review?.submitted_at ? <FollowTag tone="violet">WAITING</FollowTag> : !missing.length ? <FollowTag tone="violet">READY</FollowTag> : <FollowTag tone="grey">LATER</FollowTag>}</div>
            {!current.completed_on && !missing.length && (
              <div className="lx-two">
                <button className="lx-btn lx-primary" disabled={busy} onClick={() => void save("submit", { member: current.id })}>{current.review?.submitted_at ? "Send again" : "Send for approval"}</button>
                {d.manager && current.review?.submitted_at && <button className="lx-btn" disabled={busy} onClick={() => void save("approve", { member: current.id })}>Approve</button>}
              </div>
            )}
            <details className="cfc-details">
              <summary>Certificate <strong>{current.certificate_collected_on ? "Collected" : current.certificate_ready_on ? "Ready to collect" : current.certificate_number ? "Issued" : current.completed_on ? "Not issued" : "Not yet"}</strong></summary>
              {certificate(current, current.id, "cfc", current.completed_on)}
            </details>
            <details className="cfc-details">
              <summary>Water baptism <strong>{baptismStatus(personBaptism)}</strong></summary>
              {personBaptism ? baptismCard(personBaptism) : (
                <button className="lx-btn" disabled={busy} onClick={() => void save("baptism_register", { member: current.id })}>Register for baptism</button>
              )}
            </details>
          </section>
          <section className="kx-card">
            <h3>Attendance</h3>
            {[...current.attendance].sort((a, b) => b.date.localeCompare(a.date)).map((a) => (
              <div className="kx-line" key={a.session_id}><span className="kx-tt"><b>Class {a.lesson} · {labelDate(a.date)}</b><small>{a.cohort_name || "Earlier group"}</small></span><FollowTag tone={a.status === "present" ? "green" : "red"}>{a.status === "present" ? "CAME" : "ABSENT"}</FollowTag></div>
            ))}
            {!current.attendance.length && <p className="kx-muted">No attendance recorded yet.</p>}
          </section>
          {makeups.length > 1 && (
            <details className="kx-card cfc-details">
              <summary>More make-up classes</summary>
              {orderedSessions.filter((x) => missing.includes(x.lesson) && x.held_on >= today()).slice(1).map((x) => (
                <div key={x.id}><p>Class {x.lesson} · {classDate(x)} · {cohortName(x.cohort_id)}</p>{makeUpButton(x, current, "Add to this class")}</div>
              ))}
            </details>
          )}
        </>
      );
    } else if (tab === "Plan") {
      const cid = planCohort && d.cohorts.some((c) => c.id === planCohort) ? planCohort : [...d.cohorts].sort((a, b) => b.starts_on.localeCompare(a.starts_on))[0]?.id || "";
      const co = d.cohorts.find((c) => c.id === cid);
      const g = groupLessons(cid);
      const nPeople = d.people.filter((p) => p.cohorts.includes(cid)).length;
      const unscheduled = lessons.filter((n) => !g.ss.some((x) => x.lesson === n));
      const knownTopic = (n: number) => orderedSessions.find((x) => x.lesson === n)?.topic || "";
      const lastVenue = [...g.ss].reverse().find((x) => x.venue)?.venue || "";
      async function setNextDates() {
        if (!dates || !cid) return;
        setBusy(true);
        setError("");
        setNotice("");
        let n = 0;
        try {
          for (const [i, lesson] of unscheduled.entries()) {
            const date = new Date(Date.parse(dates.first + "T12:00:00Z") + i * 7 * 864e5).toISOString().slice(0, 10);
            await write("session", { cohort: cid, lesson: String(lesson), topic: (dates.topics[lesson] || knownTopic(lesson) || `Class ${lesson}`).slice(0, 160), date, venue: dates.venue });
            n++;
          }
          await load();
          setDates(null);
          setNotice(`${n} class${n === 1 ? "" : "es"} given dates.`);
        } catch (e) {
          await load().catch(() => undefined);
          setError((n ? `${n} saved. ` : "") + (e instanceof Error ? e.message : "Could not set the dates."));
        } finally {
          setBusy(false);
        }
      }
      body = (
        <>
          {bar("Plan classes", "Classes", () => go("Classes"))}
          {alerts}
          <div className="kx-chips" role="group" aria-label="Choose a group">
            {[...d.cohorts].sort((a, b) => b.starts_on.localeCompare(a.starts_on)).map((c) => (
              <button key={c.id} type="button" aria-pressed={c.id === cid && !newGroup} onClick={() => { setPlanCohort(c.id); setNewGroup(false); setDates(null); }}>{c.name}</button>
            ))}
            {d.canOrganize && <button type="button" aria-pressed={newGroup} onClick={() => setNewGroup(true)}>＋ New group</button>}
          </div>
          {newGroup && d.canOrganize ? (
            <section className="kx-card">
              <h3>New group</h3>
              {form("cohort", <><label>Name<input name="name" required maxLength={120} placeholder="For example: January group" /></label><label>Start date<input name="date" type="date" required /></label></>)}
            </section>
          ) : co ? (
            <section className="kx-card">
              <div className="kx-row"><span className="kx-tt"><b className="kx-big">{co.name}</b><small>Started {labelDate(co.starts_on)} · {nPeople} {nPeople === 1 ? "person" : "people"}</small></span></div>
              {lessons.map((n) => {
                const x = g.ss.filter((y) => y.lesson === n).sort((a, b) => b.held_on.localeCompare(a.held_on))[0];
                const st: [string, "green" | "violet" | "grey" | "amber"] = !x ? ["SET DATE", "amber"] : x.held_on < today() ? ["DONE", "green"] : x.held_on === today() ? ["TODAY", "violet"] : ["PLANNED", "grey"];
                const came = x ? d.people.filter((p) => p.attendance.some((a) => a.session_id === x.id && a.status === "present")).length : 0;
                return (
                  <button key={n} type="button" className="kx-lesson" disabled={!x} onClick={() => x && openAttendance(x)}>
                    <span className={"kx-num " + (st[1] === "green" ? "d" : st[1] === "violet" ? "n" : "")}>{n}</span>
                    <span className="kx-tt"><b>{x?.topic || knownTopic(n) || `Class ${n}`}</b><small>{x ? `${labelDate(x.held_on)}${x.held_on < today() ? ` · ${came} came` : x.venue ? " · " + x.venue : ""}` : "No date yet"}</small></span>
                    <FollowTag tone={st[1]}>{st[0]}</FollowTag>
                  </button>
                );
              })}
            </section>
          ) : (
            <p className="kx-muted kx-card">No groups yet.{d.canOrganize ? " Tap “New group” to start one." : ""}</p>
          )}
          {co && !newGroup && d.canOrganize && unscheduled.length > 0 && (
            dates ? (
              <section className="kx-card">
                <h3>Dates for Classes {unscheduled.join(", ")}</h3>
                <label className="lx-field">First of these classes on<input type="date" value={dates.first} min={today()} onChange={(e) => setDates({ ...dates, first: e.target.value })} /></label>
                <p className="kx-hint">Then the same day each week.</p>
                <label className="lx-field">Venue<input value={dates.venue} maxLength={200} onChange={(e) => setDates({ ...dates, venue: e.target.value })} /></label>
                {unscheduled.map((n) => (
                  <label className="lx-field" key={n}>Class {n} topic<input value={dates.topics[n] ?? knownTopic(n)} maxLength={160} onChange={(e) => setDates({ ...dates, topics: { ...dates.topics, [n]: e.target.value } })} /></label>
                ))}
                <div className="lx-two">
                  <button className="lx-btn" disabled={busy} onClick={() => setDates(null)}>Cancel</button>
                  <button className="lx-btn lx-primary" disabled={busy || !dates.first} onClick={() => void setNextDates()}>{busy ? "Saving…" : "Save dates"}</button>
                </div>
              </section>
            ) : (
              <>
                <button className="lx-btn lx-primary" disabled={busy} onClick={() => setDates({ first: today(), venue: lastVenue, topics: {} })}><OIcon n="cal" s={18} /> Set the next dates</button>
                <p className="kx-hint">Set a weekly day once and the remaining classes get dates. You can still schedule any class on its own below.</p>
              </>
            )
          )}
          {d.canOrganize && !newGroup && (
            <details className="kx-card cfc-details">
              <summary>Schedule one class</summary>
              {form("session", <>
                <label>Group<select name="cohort" required defaultValue={cid}><option value="">Choose group</option>{cohortOptions()}</select></label>
                <label>Class number<select name="lesson">{lessons.map((n) => <option key={n}>{n}</option>)}</select></label>
                <label>Topic<input name="topic" required maxLength={160} /></label>
                <label>Date<input name="date" type="date" required /></label>
                <label>Venue<input name="venue" maxLength={200} defaultValue={lastVenue} /></label>
              </>)}
            </details>
          )}
        </>
      );
    } else if (tab === "Waiting") {
      const latest = [...d.cohorts].sort((a, b) => b.starts_on.localeCompare(a.starts_on))[0];
      body = (
        <>
          {bar("Waiting list", "Classes", () => go("Classes"), <span className="kx-acts">{d.canOrganize && <button type="button" className="kx-plus" aria-label="Add someone to the waiting list" onClick={() => setWaitAdding(!waitAdding)}><OIcon n="plus" s={22} /></button>}<OfficeTheme /></span>)}
          {alerts}
          {waitAdding && memberLookup("waitlist_add")}
          <p className="kx-hint">People who joined the church and haven&rsquo;t started a Foundational Class. Longest waiting first.</p>
          {[...(d.waiting || [])].sort((a, b) => String(a.joined_on || a.added_on || "").localeCompare(String(b.joined_on || b.added_on || ""))).map((w) => (
            <section className="kx-card" key={w.id}>
              <div className="kx-row"><span className="kx-av">{avatar(w.name)}</span><span className="kx-tt"><b>{w.name}</b><small>{w.joined_on ? "Joined " + labelDate(w.joined_on) : "Long-standing member"}{w.cell ? " · " + w.cell : " · no Home Cell yet"}</small></span>{w.source && <FollowTag tone="violet">{w.source === "official_joining" ? "FOLLOW THROUGH" : "MEMBERS DESK"}</FollowTag>}</div>
              {d.canOrganize && (
                <form className="kx-waitform" onSubmit={(e) => { e.preventDefault(); const c = (e.currentTarget.elements.namedItem("cohort") as HTMLSelectElement).value; if (c) void save("enrol", { member: w.id, cohort: c }); }}>
                  {w.phone && <a className="kx-round" href={"tel:" + w.phone} aria-label={"Call " + w.name}><OIcon n="phone" s={18} /></a>}
                  {w.phone && <a className="kx-round wa" href={wa(w.phone)} target="_blank" rel="noreferrer" aria-label={"WhatsApp " + w.name}><OIcon n="wa" s={18} /></a>}
                  <select name="cohort" aria-label={"Group for " + w.name} defaultValue={latest?.id || ""}>{cohortOptions()}</select>
                  <button className="lx-btn lx-primary" disabled={busy || !latest}>Add</button>
                </form>
              )}
            </section>
          ))}
          {!waitingN && <p className="kx-muted kx-card">Nobody is waiting. New members appear here when they join the church.</p>}
        </>
      );
    } else if (tab === "Baptism") {
      const certList = d.people.filter((p) =>
        certFilter === "ready" ? p.certificate_ready_on && !p.certificate_collected_on : certFilter === "collected" ? !!p.certificate_collected_on : !!p.completed_on && !p.certificate_ready_on,
      );
      body = (
        <>
          {bar("Baptism & certificates", "Classes", () => go("Classes"))}
          {alerts}
          <div className="kx-chips" role="group" aria-label="Choose">
            <button type="button" aria-pressed={certTab === "cert"} onClick={() => setCertTab("cert")}>Certificates</button>
            <button type="button" aria-pressed={certTab === "baptism"} onClick={() => setCertTab("baptism")}>Baptism</button>
          </div>
          {certTab === "cert" ? (
            <>
              <div className="kx-chips sm" role="group" aria-label="Certificates">
                {([["ready", `Ready · ${ready.length}`], ["approve", "To print"], ["collected", "Collected"]] as const).map(([k, l]) => (
                  <button key={k} type="button" aria-pressed={certFilter === k} onClick={() => setCertFilter(k)}>{l}</button>
                ))}
              </div>
              <p className="kx-hint">{certFilter === "ready" ? "Printed and waiting at the church office. Open a name to record that the certificate was handed over." : certFilter === "approve" ? "Approved completions that still need a certificate." : "Certificates already handed over."}</p>
              {certList.map((p) => (
                <button key={p.id} type="button" className="kx-prow" onClick={() => openPerson(p)}>
                  <span className="kx-row"><span className="kx-av">{avatar(p.name)}</span><span className="kx-tt"><b>{p.name}</b><small>{p.completed_on ? "Approved " + labelDate(p.completed_on) : ""}{p.certificate_number ? " · " + p.certificate_number : ""}</small></span><FollowTag tone={p.certificate_collected_on ? "green" : p.certificate_ready_on ? "amber" : "grey"}>{p.certificate_collected_on ? "COLLECTED" : p.certificate_ready_on ? "READY" : "TO PRINT"}</FollowTag></span>
                </button>
              ))}
              {!certList.length && <p className="kx-muted kx-card">Nobody here.</p>}
            </>
          ) : (
            <>
              <button className="lx-btn lx-primary" aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? "Close" : "Register someone for baptism"}</button>
              {adding && memberLookup("baptism_register")}
              <div className="kx-chips sm" role="group" aria-label="Baptism status">
                {([["all", "Everyone"], ["pending", "Waiting"], ["certificate", "Certificate due"]] as const).map(([k, l]) => (
                  <button key={k} type="button" aria-pressed={baptismFilter === k} onClick={() => setBaptismFilter(k)}>{l}</button>
                ))}
              </div>
              {(d.baptisms || []).filter((p) => baptismFilter === "all" || (baptismFilter === "pending" ? !p.baptised_on : !!p.baptised_on && !p.certificate_collected_on)).map((p) => baptismCard(p))}
              {!(d.baptisms || []).length && <p className="kx-muted kx-card">Nobody is registered for baptism yet.</p>}
            </>
          )}
        </>
      );
    } else {
      body = (
        <>
          {bar("Help", "Classes", () => go("Classes"))}
          <section className="kx-card">
            <h3>How the Foundational Class works</h3>
            <p className="kx-muted">Everyone takes Classes 1 to 7. A missed class can be made up with another group: open the person and tap “Add to that class”. When all 7 are done, send them for approval; the Coordinator approves, then the office prints the certificate.</p>
            <p className="kx-muted">Need help? Call your Follow Through Coordinator.</p>
          </section>
        </>
      );
    }
    const latestCohort = [...(d?.cohorts || [])].sort((a, b) => b.starts_on.localeCompare(a.starts_on))[0];
    return (
      <main className={`lx-app cfc-app ft-lx ft-kx ${dark ? "lx-dark" : ""}`}>
        <div className="lx-screen">{body}</div>
        {tab !== "Attendance" && (
          <FollowDock
            label="CFC dashboard"
            className="kx-dock"
            name={d?.name || "Leader"}
            role={d?.manager ? "Follow Through Coordinator" : "CFC leader"}
            onSignOut={signOut}
            onSwitch={signOut}
            disabled={busy}
            tabs={[
              { key: "classes", icon: "home", label: "Classes", on: tab === "Classes", onClick: () => go("Classes") },
              { key: "people", icon: "people", label: "People", on: tab === "People" || tab === "Person", onClick: () => { setFilter("all"); go("People"); } },
              { key: "plan", icon: "cal", label: "Plan", on: tab === "Plan", onClick: () => go("Plan") },
            ]}
            actions={[
              ...(next ? [{ key: "att", tone: "t-violet", icon: "check", label: <>Take<br />attendance</>, onClick: () => openAttendance(next) }] : []),
              ...(d?.canOrganize ? [{ key: "add", tone: "t-green", icon: "plus", label: <>Add a<br />participant</>, onClick: () => { go("People"); setAdding(true); } }] : []),
              { key: "wait", tone: "t-amber", icon: "people", label: <>Waiting<br />list</>, onClick: () => go("Waiting") },
              ...(d?.canOrganize ? [{ key: "dates", tone: "t-blue", icon: "cal", label: <>Set class<br />dates</>, onClick: () => { if (latestCohort) setPlanCohort(latestCohort.id); go("Plan"); } }] : []),
              { key: "bap", tone: "t-pink", icon: "check", label: <>Register for<br />baptism</>, onClick: () => { setCertTab("baptism"); go("Baptism"); setAdding(true); } },
              { key: "cert", tone: "t-grey", icon: "card", label: <>Hand out a<br />certificate</>, onClick: () => { setCertTab("cert"); setCertFilter("ready"); go("Baptism"); } },
            ]}
            groups={[
              { title: "Classes", items: [
                { key: "classes", tone: "t-violet", icon: "home", label: "Classes", on: tab === "Classes", onClick: () => go("Classes") },
                { key: "plan", tone: "t-blue", icon: "cal", label: "Plan classes", on: tab === "Plan", onClick: () => go("Plan") },
                { key: "wait", tone: "t-amber", icon: "people", label: "Waiting list", badge: waitingNOrUndefined(), on: tab === "Waiting", onClick: () => go("Waiting") },
              ] },
              { title: "People", items: [
                { key: "people", tone: "t-green", icon: "people", label: "People", on: tab === "People", onClick: () => { setFilter("all"); go("People"); } },
                { key: "bap", tone: "t-pink", icon: "card", label: "Baptism & certificates", on: tab === "Baptism", onClick: () => go("Baptism") },
                { key: "csv", tone: "t-grey", icon: "upload", label: "Download progress (CSV)", onClick: exportCsv },
              ] },
              { title: "Help", items: [
                { key: "help", tone: "t-violet", icon: "help", label: "How it works", on: tab === "Help", onClick: () => go("Help") },
              ] },
            ]}
          />
        )}
      </main>
    );
  }
  function waitingNOrUndefined() {
    return data?.waiting?.length || undefined;
  }
  const helpBar = (
    <button className="lx-helpbar" onClick={() => go("Help")}>
      ☎ Need help? <strong>Call your Coordinator</strong>
    </button>
  );
  if (phone) return phoneView();
  return (
    <main
      className={`lx-app cfc-app ${dark ? "lx-dark" : ""} ${embedded ? "cfc-embedded" : ""}`}
    >
      <div className="lx-screen">
        <header className="lx-top">
          {back && (
            <button
              type="button"
              className="lx-back"
              disabled={busy}
              onClick={() => go(back)}
            >
              ‹ {back === "Plan" ? "Plan classes" : back}
            </button>
          )}
          <div className="lx-brand">
            {!back && <img src="/assets/image-7d4e31b34082.png" alt="" />}
            <span>
              <small>
                {tab === "Attendance" && selected
                  ? "Class " + selected.lesson + " · " + classDate(selected)
                  : "Foundational Class"}
              </small>
              <b>Vine Branch Church</b>
            </span>
          </div>
          <button
            type="button"
            className="lx-theme"
            aria-label={"Switch to " + (dark ? "light" : "dark") + " mode"}
            onClick={() => setDark(!dark)}
          >
            {dark ? "☀" : "☾"}
          </button>
        </header>
        <h1 className="lx-title">
          {tab === "Person"
            ? current?.name
            : tab === "Attendance"
              ? "Who came?"
              : tab === "Plan"
                ? "Plan classes"
                : tab}
        </h1>
        {error && (
          <p className="lx-alert" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="lx-notice" role="status">
            {notice}
          </p>
        )}
        {!data ? (
          <>
            <p>Loading your classes…</p>
            {error && (
              <button
                className="lx-btn"
                onClick={() =>
                  void load()
                    .then(() => setError(""))
                    .catch((e) => setError(e.message))
                }
              >
                Retry loading
              </button>
            )}
          </>
        ) : (
          <>
            {tab === "Classes" && (
              <>
                <section className="lx-card lx-plain cfc-next">
                  <span className="lx-label">NEXT CLASS</span>
                  <h2>
                    {next
                      ? "Class " + next.lesson + " · " + next.topic
                      : "No upcoming class scheduled"}
                  </h2>
                  {next && (
                    <>
                      <p className="lx-muted">
                        {[
                          data.cohorts.find((c) => c.id === next.cohort_id)
                            ?.name,
                          classDate(next),
                          next.venue || "Venue to be confirmed",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      <button
                        className="lx-btn lx-primary"
                        onClick={() => openAttendance(next)}
                      >
                        ✓ Take attendance
                      </button>
                    </>
                  )}
                </section>
                <section className="lx-card lx-soft">
                  <h2>Needs a make-up class</h2>
                  {data.people
                    .filter((p) => !p.completed_on && missed(p).length)
                    .slice(0, 5)
                    .map((p) => (
                      <div className="lx-person" key={p.id}>
                        <span className="lx-av" aria-hidden>
                          {avatar(p.name)}
                        </span>
                        <button
                          className="cfc-text-button lx-pt"
                          onClick={() => openPerson(p)}
                        >
                          <b>{p.name}</b>
                          <small className="lx-warn-text">
                            Missed{" "}
                            {missed(p)
                              .map((n) => "Class " + n)
                              .join(", ")}
                          </small>
                        </button>
                        {p.phone && (
                          <a
                            className="lx-sq"
                            href={"tel:" + p.phone}
                            aria-label={"Call " + p.name}
                          >
                            ☎
                          </a>
                        )}
                      </div>
                    ))}
                  {!data.people.some(
                    (p) => !p.completed_on && missed(p).length,
                  ) && (
                    <p className="lx-muted">No missed classes to make up.</p>
                  )}
                </section>
                <section className="lx-card lx-list">
                  <button className="lx-task" onClick={() => go("Plan")}>
                    <span aria-hidden>▣</span>
                    <span className="lx-tt">
                      <b>Plan classes</b>
                      <small>Groups, dates and topics</small>
                    </span>
                    <span aria-hidden>›</span>
                  </button>
                </section>
                <section className="lx-card lx-list">
                  <button className="lx-task" onClick={() => go("Baptism")}>
                    <span aria-hidden>◇</span>
                    <span className="lx-tt">
                      <b>Baptism</b>
                      <small>
                        {scheduledBaptisms.length
                          ? scheduledBaptisms.length +
                            " scheduled · " +
                            labelDate(scheduledBaptisms[0].scheduled_on!)
                          : "Register and schedule"}
                      </small>
                    </span>
                    <span aria-hidden>›</span>
                  </button>
                </section>
                {helpBar}
              </>
            )}
            {(tab === "Plan" || tab === "People") && (
              <label className="lx-field">
                Cohort
                <select
                  value={cohort}
                  onChange={(e) => setCohort(e.target.value)}
                >
                  <option value="">All cohorts</option>
                  {cohortOptions()}
                </select>
              </label>
            )}
            {tab === "People" && (
              <>
                <button
                  className="cfc-primary"
                  onClick={() => setAdding(!adding)}
                  aria-expanded={adding}
                >
                  {adding ? "Close enrolment" : "Add participant"}
                </button>
                {adding && memberLookup("enrol")}
                <button
                  className="cfc-secondary"
                  onClick={() => setWaitAdding(!waitAdding)}
                  aria-expanded={waitAdding}
                >
                  {waitAdding ? "Close" : "Add an existing member to the waiting list"}
                </button>
                {waitAdding && memberLookup("waitlist_add")}
                {!!data?.waiting?.length && (
                  <section className="cfc-card cfc-waiting" aria-label="Waiting for a class">
                    <h3>Waiting for a class ({data.waiting.length})</h3>
                    <p>
                      Official members not in a CFC class yet, including
                      long-standing members added by staff. Choose a cohort for
                      each one.
                    </p>
                    {data.waiting.map((w) => (
                      <form
                        key={w.id}
                        className="cfc-waiting-row"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const co = (
                            e.currentTarget.elements.namedItem("cohort") as HTMLSelectElement | null
                          )?.value;
                          if (co) void save("enrol", { member: w.id, cohort: co });
                        }}
                      >
                        <span>
                          <strong>{w.name}</strong>
                          <small>
                            {w.joined_on
                              ? "Joined " + labelDate(w.joined_on)
                              : "Long-standing member · joining date not recorded"}
                            {w.cell ? " · " + w.cell + " Home Cell" : " · No Home Cell yet"}
                          </small>
                        </span>
                        <label>
                          Cohort for {w.name}
                          <select name="cohort" required defaultValue={cohort}>
                            <option value="">Choose cohort</option>
                            {cohortOptions()}
                          </select>
                        </label>
                        <button disabled={busy}>Put in class</button>
                      </form>
                    ))}
                  </section>
                )}
                <label>
                  Search participants
                  <input
                    placeholder="Name or phone number"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                <div className="cfc-pills">
                  {[
                    ["all", "All"],
                    ["missing", "In progress"],
                    ["complete", "7 of 7"],
                    ["certificate","Certificate outstanding"],
                  ].map(([key, name]) => (
                    <button
                      key={key}
                      aria-pressed={filter === key}
                      onClick={() => setFilter(key)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
                <label>Find a missing class<select value={filter.startsWith("lesson:") ? filter : ""} onChange={e=>setFilter(e.target.value || "all")}>
                <option value="">Any class</option>{lessons.map(n=><option key={n} value={"lesson:"+n}>Missing class {n}</option>)}</select></label>
                <button className="cfc-secondary" onClick={exportCsv}>
                  Export visible progress
                </button>
                {visiblePeople.map((p) => (
                  <article className="cfc-card" key={p.id}>
                    <h2>{p.name}</h2>
                    <p>
                      {completedLessons(p).length} of 7 distinct classes
                      completed
                    </p>
                    <div className="cfc-actions">
                      <button onClick={() => openPerson(p)}>
                        View progress
                      </button>
                      {p.phone && <a href={"tel:" + p.phone}>Call</a>}
                    </div>
                  </article>
                ))}
                {!visiblePeople.length && <p>No matching participants.</p>}
              </>
            )}
            {tab === "Person" && current && (
              <>
                <section
                  className="lx-card lx-plain"
                  aria-label="Participant progress"
                >
                  <h2>{completedLessons(current).length} of 7 classes done</h2>
                  <div
                    className="cfc-progress"
                    role="list"
                    aria-label="Class progress"
                  >
                    {lessons.map((n) => {
                      const done = !missing.includes(n);
                      return (
                        <span
                          key={n}
                          role="listitem"
                          aria-label={`Class ${n}: ${done ? "done" : "missing"}`}
                          className={done ? "done" : "missed"}
                        >
                          {n}
                        </span>
                      );
                    })}
                  </div>
                  {missing.length > 0 && (
                    <p className="lx-notice lx-warn">
                      <span>▣</span>
                      <span>
                        <strong>
                          Missing {missing.map((n) => "Class " + n).join(", ")}.
                        </strong>{" "}
                        {firstMakeup
                          ? "Next Class " +
                            firstMakeup.lesson +
                            " is " +
                            classDate(firstMakeup) +
                            "."
                          : "No make-up class is scheduled yet."}
                      </span>
                    </p>
                  )}
                  {firstMakeup &&
                    makeUpButton(firstMakeup, current, "Add to that class")}
                  {current.completed_on && (
                    <p>Completed {labelDate(current.completed_on)}</p>
                  )}
                </section>
                <section className="lx-card lx-list">
                  <details className="cfc-details">
                    <summary>
                      Certificate{" "}
                      <strong>
                        {current.certificate_collected_on
                          ? "Collected"
                          : current.certificate_ready_on
                            ? "Ready for collection"
                            : current.certificate_number
                              ? "Issued"
                              : current.completed_on
                                ? "Not issued"
                                : missing.length
                                  ? "After 7 of 7"
                                  : "Awaiting approval"}
                      </strong>
                    </summary>
                    {certificate(
                      current,
                      current.id,
                      "cfc",
                      current.completed_on,
                    )}
                  </details>
                  <details className="cfc-details">
                    <summary>
                      Baptism <strong>{baptismStatus(personBaptism)}</strong>
                    </summary>
                    {personBaptism ? (
                      baptismCard(personBaptism)
                    ) : (
                      <button
                        className="lx-btn"
                        disabled={busy}
                        onClick={() =>
                          void save("baptism_register", { member: current.id })
                        }
                      >
                        Register for baptism
                      </button>
                    )}
                  </details>
                </section>
                {current.phone && (
                  <div className="lx-two">
                    <a className="lx-btn" href={"tel:" + current.phone}>
                      ☎ Call
                    </a>
                    <a
                      className="lx-btn lx-wabtn"
                      href={
                        "https://wa.me/" +
                        current.phone.replace(/\D/g, "").replace(/^0/, "234")
                      }
                      target="_blank"
                      rel="noreferrer"
                    >
                      WhatsApp
                    </a>
                  </div>
                )}
                {!current.completed_on && !missing.length && (
                  <>
                    <button
                      className="lx-btn lx-primary"
                      disabled={busy}
                      onClick={() =>
                        void save("submit", { member: current.id })
                      }
                    >
                      {current.review?.submitted_at
                        ? "Resubmit for review"
                        : "Submit completion for review"}
                    </button>
                    {data.manager && current.review?.submitted_at && (
                      <button
                        className="lx-btn"
                        disabled={busy}
                        onClick={() =>
                          void save("approve", { member: current.id })
                        }
                      >
                        Approve completion
                      </button>
                    )}
                  </>
                )}
                {makeups.length > 1 && (
                  <details className="lx-card cfc-details">
                    <summary>More make-up opportunities</summary>
                    {makeups.slice(1).map((s) => (
                      <div key={s.id}>
                        <p>
                          Class {s.lesson} · {classDate(s)} ·{" "}
                          {data.cohorts.find((c) => c.id === s.cohort_id)?.name}
                        </p>
                        {makeUpButton(s, current, "Schedule make-up")}
                      </div>
                    ))}
                  </details>
                )}
                <details className="lx-card cfc-details">
                  <summary>Attendance history</summary>
                  {current.attendance.length ? (
                    current.attendance.map((a) => (
                      <p key={a.session_id}>
                        Class {a.lesson} · {a.status} · {labelDate(a.date)} ·{" "}
                        {a.cohort_name || "Earlier cohort"}
                      </p>
                    ))
                  ) : (
                    <p>No attendance recorded yet.</p>
                  )}
                </details>
              </>
            )}
            {tab === "Plan" && (
              <>
                <button
                  className="lx-btn"
                  onClick={() => {
                    setCohort("");
                    go("People");
                  }}
                >
                  Find attendance by participant
                </button>
                <section
                  className="lx-card lx-list"
                  aria-label="Attendance by cohort"
                >
                  <h2 className="lx-pad">Attendance by cohort</h2>
                  {[...sessions]
                    .sort((a, b) => b.held_on.localeCompare(a.held_on))
                    .map((s) => (
                      <button
                        key={s.id}
                        className="lx-task"
                        onClick={() => openAttendance(s)}
                      >
                        <span className="lx-tt">
                          <b>
                            Class {s.lesson} · {s.topic}
                          </b>
                          <small>
                            {labelDate(s.held_on)} ·{" "}
                            {
                              data.cohorts.find((c) => c.id === s.cohort_id)
                                ?.name
                            }
                          </small>
                        </span>
                        <span aria-hidden>›</span>
                      </button>
                    ))}
                  {!sessions.length && (
                    <p className="lx-pad">No classes scheduled.</p>
                  )}
                </section>
                {data.canOrganize && (
                  <>
                    <h2>Schedule a class</h2>
                    {form(
                      "session",
                      <>
                        <label>
                          Cohort
                          <select name="cohort" required>
                            <option value="">Choose cohort</option>
                            {cohortOptions()}
                          </select>
                        </label>
                        <label>
                          Class number
                          <select name="lesson">
                            {lessons.map((n) => (
                              <option key={n}>{n}</option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Topic
                          <input name="topic" required maxLength={160} />
                        </label>
                        <label>
                          Date
                          <input name="date" type="date" required />
                        </label>
                        <label>
                          Venue
                          <input name="venue" maxLength={200} />
                        </label>
                      </>,
                    )}
                    <h2>Create cohort</h2>
                    {form(
                      "cohort",
                      <>
                        <label>
                          Name
                          <input name="name" required maxLength={120} />
                        </label>
                        <label>
                          Start date
                          <input name="date" type="date" required />
                        </label>
                      </>,
                    )}
                    <button
                      className="cfc-secondary"
                      onClick={() => {
                        go("People");
                        setAdding(true);
                      }}
                    >
                      Add participant or arrange a make-up
                    </button>
                  </>
                )}
              </>
            )}
            {tab === "Attendance" && selected && (
              <>
                {selected.held_on > today() ? (
                  <p className="lx-notice">
                    Attendance opens on the class date.
                  </p>
                ) : (
                  <button
                    className="lx-btn"
                    disabled={busy || !roster.some((p) => !p.completed_on)}
                    onClick={() =>
                      setMarks(
                        Object.fromEntries(
                          roster
                            .filter((p) => !p.completed_on)
                            .map((p) => [p.id, "present"]),
                        ),
                      )
                    }
                  >
                    ✓ Everyone came
                  </button>
                )}
                <p className="lx-count lx-center">
                  <b>
                    {
                      roster.filter(
                        (p) => (marks[p.id] ?? saved(p)) === "present",
                      ).length
                    }
                  </b>{" "}
                  came ·{" "}
                  <b>
                    {
                      roster.filter(
                        (p) => (marks[p.id] ?? saved(p)) === "absent",
                      ).length
                    }
                  </b>{" "}
                  absent
                </p>
                <section className="lx-card lx-list">
                  {roster
                    .filter((p) => matchesPerson(p, attendanceSearch))
                    .map((p) => (
                      <div className="lx-att" key={p.id}>
                        <span className="lx-av" aria-hidden>
                          {avatar(p.name)}
                        </span>
                        <div>
                          <b>{p.name}</b>
                          {p.completed_on && (
                            <small className="lx-muted cfc-readonly">
                              Completion confirmed
                            </small>
                          )}
                        </div>
                        <div
                          className="lx-seg cfc-seg"
                          aria-label={"Attendance for " + p.name}
                          role="group"
                        >
                          {(["present", "absent"] as const).map((status) => (
                            <button
                              key={status}
                              disabled={
                                busy ||
                                selected.held_on > today() ||
                                !!p.completed_on
                              }
                              aria-pressed={
                                (marks[p.id] ?? saved(p)) === status
                              }
                              className={
                                (marks[p.id] ?? saved(p)) === status
                                  ? "on " + (status === "present" ? "c" : "a")
                                  : undefined
                              }
                              onClick={() => {
                                setError("");
                                setNotice("");
                                setMarks((prev) => ({
                                  ...prev,
                                  [p.id]: status,
                                }));
                              }}
                            >
                              {(marks[p.id] ?? saved(p)) === status && (
                                <span aria-hidden>✓ </span>
                              )}
                              {status === "present" ? "Came" : "Absent"}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  {!roster.some((p) => matchesPerson(p, attendanceSearch)) && (
                    <p className="lx-pad">No matching participants.</p>
                  )}
                </section>
                {roster.length > 0 && (
                  <details className="lx-card cfc-details">
                    <summary>Find participant in this session</summary>
                    <input
                      aria-label="Search session roster"
                      value={attendanceSearch}
                      onChange={(e) => setAttendanceSearch(e.target.value)}
                      placeholder="Name or phone number"
                    />
                  </details>
                )}
                {!!corrections.length && (
                  <label className="lx-field">
                    Reason for changing a saved mark
                    <input
                      value={correction}
                      disabled={busy}
                      maxLength={1000}
                      onChange={(e) => setCorrection(e.target.value)}
                      placeholder="At least 5 characters"
                    />
                  </label>
                )}
                {selected.held_on <= today() && (
                  <div className="lx-stick">
                    <button
                      className="lx-btn lx-primary"
                      disabled={
                        busy ||
                        !changes.length ||
                        (!!corrections.length && correction.trim().length < 5)
                      }
                      onClick={() => void saveAttendance()}
                    >
                      {busy ? "Saving…" : "Save attendance"}
                    </button>
                  </div>
                )}
              </>
            )}
            {tab === "Baptism" && (
              <>
                <p>Register water baptism separately from CFC completion.</p>
                <button
                  className="cfc-primary"
                  aria-expanded={adding}
                  onClick={() => setAdding(!adding)}
                >
                  {adding ? "Close registration" : "Register for baptism"}
                </button>
                {adding && memberLookup("baptism_register")}
                <label>
                  Search baptism register
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search by name"
                  />
                </label>
                <label>Baptism status<select value={baptismFilter} onChange={e=>setBaptismFilter(e.target.value)}>
                <option value="all">Everyone</option><option value="pending">Awaiting baptism</option><option value="certificate">Baptised · certificate outstanding</option></select></label>
                {(data.baptisms || [])
                  .filter((p) => matchesPerson(p, search) && (baptismFilter==="all" || (baptismFilter==="pending" ? !p.baptised_on : !!p.baptised_on && !p.certificate_collected_on)))
                  .map((p) => baptismCard(p))}
              </>
            )}
            {tab === "Help" && (
              <>
                <p className="lx-notice">
                  Need help? Call your Follow Through Coordinator.
                </p>
                <section className="cfc-card">
                  <h2>{data.name}</h2>
                  <p>
                    {data.manager
                      ? "Follow Through coordinator"
                      : "CFC leader"}
                  </p>
                  <p>
                    Your dashboard contains CFC classes and participants.
                    Completed classes carry across cohorts.
                  </p>
                  <button
                    className="cfc-primary"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const r = await fetch("/api/auth/logout", {
                          method: "POST",
                        });
                        if (!r.ok) throw Error("Log out failed. Try again.");
                        window.location.replace("/access?switch=1&from=cfc");
                      } catch (e) {
                        setError((e as Error).message);
                        setBusy(false);
                      }
                    }}
                  >
                    Log out
                  </button>
                </section>
              </>
            )}
          </>
        )}
      </div>
      {tab !== "Attendance" && <MobileDock label="CFC dashboard" disabled={busy} items={[
        {key:"Classes",label:"Classes",icon:"book",active:active==="Classes"&&tab!=="Baptism",onSelect:()=>go("Classes")},
        {key:"People",label:"People",icon:"people",active:active==="People",onSelect:()=>go("People")},
        {key:"Baptism",label:"Baptism",icon:"history",active:tab==="Baptism",onSelect:()=>go("Baptism")},
        {key:"Help",label:"Help",icon:"help",active:active==="Help",onSelect:()=>go("Help")},
      ]} actions={[
        {key:"attendance",label:next?"Take attendance for the next class":"No upcoming class scheduled",icon:"people",disabled:!next,onSelect:()=>{if(next)openAttendance(next)}},
        {key:"plan",label:"Plan classes & cohorts",icon:"book",onSelect:()=>go("Plan")},
        {key:"people",label:"Find a participant",icon:"people",onSelect:()=>go("People")},
        {key:"baptism",label:"Baptism & certificates",icon:"history",onSelect:()=>go("Baptism")},
      ]}/>}

    </main>
  );
}
