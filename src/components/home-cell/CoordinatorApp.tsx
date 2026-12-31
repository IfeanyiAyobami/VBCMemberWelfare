"use client";
import { switchUrl } from "@/lib/auth/switch-account";

import ScreenTheme from "../ScreenTheme";
import { useTheme } from "../useTheme";
import LeaderInbox from "./LeaderInbox";
import LeaderReach from "./LeaderReach";
import { normalizeLoginPhone } from "@/lib/home-cell/identity";
import { greetingName } from "@/lib/home-cell/greeting-name";
import { useMonthlyReport } from "./useMonthlyReport";
/* v4.14 — Coordinator app: every Home Cell Office feature in one simpler layout.
 * Hierarchy: Coordinator → Area Leaders → Cell Leaders. Cell reports are approved by Area Leaders;
 * Area Leaders send a monthly report to the Coordinator. The server enforces every permission;
 * this screen only hides actions a person cannot take. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  Cell,
  Meeting,
  Membership,
  WorkspaceData,
} from "@/lib/home-cell/model";
import {
  addDays,
  came,
  holders,
  initials,
  lastCame,
  lastMeetingDate,
  longDate,
  missedTwo,
  naira,
  personName,
  plainError,
  shortDate,
  timeRange,
  todayIso,
  total,
  visitName,
  weekStart,
  weekView,
} from "@/lib/home-cell/leader-week";
import {
  EMPTY_EXTRAS,
  REPORT_STATUS,
  directionsUrl,
  monthLabel,
  previousMonth,
  reportDue,
  waShare,
  type AreaReport,
  type Extras,
} from "@/lib/home-cell/extras";
import { numbersFor, weeklySplit, weeklyTotals } from "@/lib/home-cell/stats";
import HomeCellWorkspace from "./HomeCellWorkspace";
import LeadershipAccounts from "./LeadershipAccounts";
import { AssignmentQueue, PlacingPreview, TellLeaders } from "./AssignmentQueue";
import "./hcc-screens.css";
import CoordinatorServices from "./CoordinatorServices";
import AttendanceReports from "./AttendanceReports";
import CellMoney, { BalanceAlerts } from "./CellMoney";
import LeaderContacts from "./LeaderContacts";
import MemberOnboarding from "./MemberOnboarding";
import MemberTransfers from "./MemberTransfers";
import AuditHistory from "./AuditHistory";
import "./workspace.css";
import "./coordinator.css";
import "./import-review.css";
import dynamic from "next/dynamic";
import { VerificationProgress } from "./MemberVerification";
import MobileDock from "../mobile/MobileDock";
import { usePhone, OfficeTheme } from "../office/OfficePhone";
import { FollowDock, FollowHello, FollowBar, FollowTag } from "../journey/FollowPhone";
import "./coordinator-phone.css";
import { AreaReportsView } from "./AreaMonth";
import Performance from "./Performance";

const ImportReview = dynamic(() => import("./ImportReview"), { loading: () => <p role="status">Opening data review…</p> });

export type View =
  | "home"
  | "reports"
  | "cells"
  | "people"
  | "data-review"
  | "money"
  | "leaders"
  | "announce"
  | "photos"
  | "activity"
  | "settings"
  | "attendance"
  | "finances"
  | "visitors"
  | "placing"
  | "services"
  | "sheets"
  | "balances"
  | "area-visits"
  | "performance";
/** v4.14.3 — screens that reuse the tested classic forms inside this layout. */
const RECORD: View[] = ["attendance", "finances", "visitors"];
type Sheet =
  | null
  | { kind: "weekly"; cellId: string; date: string }
  | { kind: "area"; areaId: string; month: string }
  | { kind: "cell"; cellId: string }
  | { kind: "reach"; cellId: string; message: string; action: "call" | "message"; back: Sheet }
  | { kind: "editCell"; cellId?: string }
  | { kind: "member"; id: string }
  | { kind: "new" }
  | { kind: "more" }
  | { kind: "notify" }
  | { kind: "remind" }
  | { kind: "install" }
  | { kind: "announce" }
  | { kind: "onboard" };

const P: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  review: "M9 5H5v16h14V5h-4M9 3h6v4H9zM8.5 14l2.5 2.5 5-5",
  report: "M6 3h12v18H6zM9 8h6M9 12h6M9 16h4",
  cells:
    "M12 21s-7-6-7-11.5a7 7 0 0 1 14 0C19 15 12 21 12 21zM12 7.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  people:
    "M9 4.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6 6 0 0 1 3.5 5.5",
  money: "M2.5 6h19v12h-19zM12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5",
  shield: "M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6zM9 12l2 2 4-4",
  mega: "M3 10v4h3l6 4V6L6 10zM16 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12",
  photo: "M3 6h18v14H3zM8.5 11a1.5 1.5 0 1 0 0-.01M21 16l-5-5-9 9",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M19 12l2-1-1-3-2 .3-1.5-1.5L17 4l-3-1-1 2h-2L10 3 7 4l.5 2.8L6 8.3 4 8 3 11l2 1v0l-2 1 1 3 2-.3 1.5 1.5L7 20l3 1 1-2h2l1 2 3-1-.5-2.8 1.5-1.5 2 .3 1-3z",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-3.5-3.5",
  bell: "M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2 2 0 0 0 4 0",
  plus: "M12 5v14M5 12h14",
  next: "m9 5 7 7-7 7",
  back: "m15 5-7 7 7 7",
  arrow: "M7 17 17 7M9 7h8v8",
  check: "M5 12.5l4.5 4.5L19 7",
  send: "m3 11 18-8-8 18-2-8z",
  phone:
    "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  wa: "M3.5 20.5 5 16a8.5 8.5 0 1 1 3.2 3.1Z",
  edit: "M4 20h4L19 9l-4-4L4 16v4z",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  x: "M6 6l12 12M18 6 6 18",
  alert: "M12 3 2 20h20zM12 10v4M12 17h.01",
  swap: "M4 8h13l-3-3M20 16H7l3 3",
  download: "M12 4v11M7 10l5 5 5-5M4 20h16",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z",
  sun: "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
};
const Icon = ({ n, s = 22 }: { n: string; s?: number }) => (
  <svg
    aria-hidden="true"
    width={s}
    height={s}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d={P[n]} />
  </svg>
);
const LOGIN = "https://welfarevbc.netlify.app/home-cell/login";
const SIGN = "\n\n– Home Cell Coordinator, Vine Branch Church";
const NAV: { group: string; items: [View, string, string][] }[] = [
  {
    group: "Daily",
    items: [
      ["home", "Overview", "home"],
      ["reports", "Reports", "report"],
      ["cells", "Home cells", "cells"],
      ["people", "People", "people"],
      ["data-review", "Data review", "review"],
      ["placing", "New members to place", "plus"],
      ["sheets", "Attendance sheets", "report"],
      ["performance", "Cell performance", "report"],
      ["money", "Money", "money"],
      ["balances", "Balances & remittances", "money"],
    ],
  },
  {
    group: "Record",
    items: [
      ["attendance", "Take attendance", "check"],
      ["finances", "Record money", "money"],
      ["visitors", "Register a visitor", "plus"],
    ],
  },
  {
    group: "Manage",
    items: [
      ["area-visits", "Area Leader reports", "report"],
      ["services", "Church services", "check"],
      ["leaders", "Leaders & access", "shield"],
      ["announce", "Announcements", "mega"],
      ["photos", "Photos", "photo"],
      ["activity", "Activity history", "clock"],
      ["settings", "Settings", "gear"],
    ],
  },
];
/** v4.24 phone top bars use short uppercase titles (board: Home Cell Coordinator · phone). */
const SHORT: Record<string, string> = {
  "Balances & remittances": "Cell money",
  "Meeting photos": "Photos",
  "New members to place": "New members",
  "Attendance sheets": "Attendance",
  "Church services": "Services",
  "Leaders & access": "Leaders",
  "Activity history": "Activity",
  "Home cells": "Cells",
  "Take attendance": "Attendance",
  "Register a visitor": "Visitor",
  "Area Leader reports": "Area reports",
  "Cell performance": "Performance",
};
/** v4.26 — the awards prompt shows from the 25th to the 3rd (Lagos time). */
function awardsTime(now = new Date()) {
  const d = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric" }).format(now));
  return d >= 25 || d <= 3;
}
const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function useCount(value: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return setV(value);
    let raf = 0;
    const start = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 900);
      setV(Math.round(value * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return v;
}
const Count = ({
  value,
  money = false,
}: {
  value: number;
  money?: boolean;
}) => {
  const v = useCount(value);
  return <>{money ? naira(v) : v.toLocaleString("en-NG")}</>;
};

export default function CoordinatorApp({
  initialView = "home",
}: {
  initialView?: View;
}) {
  const [data, setData] = useState<WorkspaceData | null>(null),
    [extras, setExtras] = useState<Extras>(EMPTY_EXTRAS),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [view, setView] = useState<View>(initialView),
    [ovFilter, setOvFilter] = useState<"all" | "wait" | "notsent">("all"),
    [sheet, setSheet] = useState<Sheet>(null),
    [dark, setDark] = useTheme(),
    [q, setQ] = useState(""),
    [revision, setRevision] = useState(0),
    [reportTab, setReportTab] = useState<"weekly" | "monthly">("weekly"),
    [reportFilter, filterReports] = useState("all"),
    [handover, setHandover] = useState<Cell | null>(null),
    [unlinked, setUnlinked] = useState(false),
    [weekPick, setWeekPick] = useState(""),
    [monthPick, setMonthPick] = useState(() => previousMonth(todayIso())),
    [areaFilter, setAreaFilter] = useState("all"),
    [cellQ, setCellQ] = useState(""),
    [memberQ, setMemberQ] = useState(""),
    [memberFilter, setMemberFilter] = useState("all"),
    [memberCell, setMemberCell] = useState(""),
    [memberLimit, setMemberLimit] = useState(60),
    [peopleTab, setPeopleTab] = useState<"members" | "visitors" | "moves" | "verification">(
      "members",
    ),
    [visitFilter, setVisitFilter] = useState("all"),
    [moneyRange, setMoneyRange] = useState("month"),
    [moneyLimit, setMoneyLimit] = useState(50);
  const today = todayIso();
  const prevMonth = previousMonth(today);
  /* v4.24: phone design (board: Home Cell Coordinator · phone). Desktop is unchanged. */
  const phone = usePhone();
  const [searching, setSearching] = useState(false);
  const [tellTab, setTellTab] = useState<"ann" | "placed">("ann");
  const [photoWeek, setPhotoWeek] = useState<"this" | "last" | "all">("this");
  const [photoArea, setPhotoArea] = useState("all");
  const [annSent, setAnnSent] = useState<Record<string, string[]>>(() => {
    const out: Record<string, string[]> = {};
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i) || ""; if (k.startsWith("hs-ann-sent:")) out[k] = JSON.parse(localStorage.getItem(k) || "[]"); } } catch {}
    return out;
  });
  const [placing, setPlacing] = useState(0);
  const [holdingOnly, setHoldingOnly] = useState(false);
  const [bal, setBal] = useState<Record<string, { balance: number; over: number | null }>>({});
  const selectedMonth =
    sheet?.kind === "area"
      ? sheet.month
      : view === "reports" && reportTab === "monthly"
        ? monthPick
        : null;
  const monthly = useMonthlyReport(selectedMonth, revision);
  const MonthLoading = () =>
    monthly.error ? (
      <>
        <p className="cx-alert" role="alert">
          {monthly.error}
        </p>
        <button className="cx-btn" onClick={monthly.retry}>
          Retry loading month
        </button>
      </>
    ) : (
      <p role="status">Loading the complete month…</p>
    );

  useEffect(() => {
    try {
      const h = location.hash.slice(1) as View;
      if (NAV.some((g) => g.items.some(([v]) => v === h))) setView(h);
    } catch {
      /* defaults */
    }
  }, []);
  const toggleTheme = () => setDark(!dark);

  const load = useCallback(async () => {
    const from = [addDays(today, -70), prevMonth].sort()[0];
    const params = new URLSearchParams({ from, to: today });
    try {
      const r = await fetch("/api/home-cell/workspace?" + params, {
        cache: "no-store",
      });
      const x = await r.json();
      if (r.status === 403) {
        location.assign("/home-cell/login");
        return;
      }
      if (!r.ok) throw Error(x.message);
      const e = await fetch("/api/home-cell/extras?" + params, {
        cache: "no-store",
      })
        .then((res) => (res.ok ? res.json() : EMPTY_EXTRAS))
        .catch(() => EMPTY_EXTRAS);
      setExtras(e && typeof e === "object" && "ready" in e ? e : EMPTY_EXTRAS);
      setData(x);
      setError("");
      setRevision((n) => n + 1);
    } catch (e) {
      setError(
        e instanceof Error && e.message
          ? e.message
          : "Couldn't load. Check your network and try again.",
      );
    } finally {
      setLoading(false);
    }
  }, [today, prevMonth]);
  useEffect(() => {
    void load();
  }, [load]);
  /* Phone: counts for "Needs you today" and the held money on cell pages. */
  useEffect(() => {
    if (!phone || !revision) return;
    let live = true;
    fetch("/api/home-cell/assignment-queue?status=open", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d) => live && setPlacing(Array.isArray(d.items) ? d.items.filter((x: { status?: string }) => x.status === "awaiting").length : 0))
      .catch(() => live && setPlacing(0));
    fetch("/api/home-cell/balances", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { cells: [] }))
      .then((d) => {
        if (!live) return;
        const m: Record<string, { balance: number; over: number | null }> = {};
        for (const c of d.cells || []) m[c.cell_id] = { balance: Number(c.balance || 0), over: c.over ?? null };
        setBal(m);
      })
      .catch(() => live && setBal({}));
    return () => {
      live = false;
    };
  }, [phone, revision]);

  const go = (v: View) => {
    if ((RECORD.includes(view) && !RECORD.includes(v)) || view === "leaders") void load();
    setHandover(null);
    setView(v);
    setSheet(null);
    setQ("");
    try {
      history.replaceState(null, "", "#" + v);
    } catch {
      /* hash is a convenience */
    }
    window.scrollTo({ top: 0 });
  };
  async function call(url: string, body: Record<string, unknown>) {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(plainError(String(x.message || "")));
    return x.result;
  }
  async function run(fn: () => Promise<void>, done?: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
      await load();
      if (done) setNotice(done);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message === "Failed to fetch"
            ? "No network. Please try again when you're connected."
            : e.message
          : "Something went wrong.",
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 3200);
    return () => clearTimeout(t);
  }, [notice]);

  /* ----- derived data ----- */
  const cells = useMemo(() => data?.cells || [], [data]);
  const areas = useMemo(() => data?.areas || [], [data]);
  const areaOf = (id: string) => areas.find((a) => a.id === id);
  const cellOf = (id: string) => cells.find((c) => c.id === id);
  const leaderOf = (cellId: string) =>
    data
      ? holders(data, "cell_leader", (r) => r.cell_id === cellId)[0]
      : undefined;
  const areaLeader = (areaId: string) =>
    data
      ? holders(data, "area_leader", (r) => r.area_id === areaId)[0]
      : undefined;
  const admin = !!data?.churchAdmin;
  const coordinator = !!data?.assignments.some(a => a.role === "coordinator");
  const canReviewImports = !!data && !data.leaderLoginOnly && (admin || coordinator);
  const myAreaRoles = new Set(
    (data?.assignments || [])
      .filter((a) => a.role === "area_leader" && a.area_id)
      .map((a) => a.area_id as string),
  );
  const weeks = useMemo(
    () =>
      Array.from({ length: 8 }, (_, i) =>
        addDays(weekStart(lastMeetingDate({meeting_day:0}, today)), -7 * (7 - i)),
      ),
    [today],
  );
  const reportDate = (c: Cell) => addDays(weeks[7], (c.meeting_day + 6) % 7);
  const thisWeek = (c: Cell) => weekView(data!, c, reportDate(c));
  function openReports(filter: string) {
    setWeekPick(""); setAreaFilter("all"); setReportTab("weekly"); filterReports(filter); go("reports");
  }
  const cellStatus = (c: Cell, date?: string): [string, string, string] => {
    const w = date ? weekView(data!, c, date) : thisWeek(c);
    const m = w.meeting;
    if (!m || m.status === "draft") return ["notsent", "Not sent", "bad"];
    if (m.status === "no_meeting") return ["none", "No meeting", "plain"];
    if (m.status === "correction_requested")
      return ["back", "Sent back", "info"];
    if (m.status === "approved") return ["ok", "Approved", "ok"];
    return ["wait", "Waiting for Area Leader", "warn"];
  };
  const reportFor = (areaId: string, month: string): AreaReport | undefined =>
    extras.areaReports.find(
      (r) => r.area_id === areaId && r.report_month === month,
    );
  const reportStatus = (areaId: string, month: string): [string, string] => {
    const r =
      selectedMonth === month
        ? monthly.value?.extras.areaReports.find(
            (r) => r.area_id === areaId && r.report_month === month,
          )
        : reportFor(areaId, month);
    if (r?.status === "submitted") return ["Waiting for you", "warn"];
    return REPORT_STATUS[r?.status || "none"];
  };
  const photoCaption = (meetingId: string) => {
    const m = data?.meetings.find((x) => x.id === meetingId);
    return m
      ? `${cellOf(m.cell_id)?.name || "Cell"} · ${shortDate(m.meeting_date)}`
      : "Meeting photo";
  };
  const photosFor = (cellIds: string[]) => {
    const ids = new Set(
      data?.meetings
        .filter((m) => cellIds.includes(m.cell_id))
        .map((m) => m.id),
    );
    return extras.photos.filter((p) => p.url && ids.has(p.meeting_id));
  };

  if (loading)
    return (
      <div className={"cx-app" + (dark ? " cx-dark" : "")}>
        <main className="cx-main" style={{ margin: 14 }}>
          <div style={{textAlign:"right"}}><ScreenTheme /></div>
          <p role="status">Loading the Home Cell Office…</p>
        </main>
      </div>
    );
  if (!data)
    return (
      <div className={"cx-app" + (dark ? " cx-dark" : "")}>
        <main className="cx-main" style={{ margin: 14 }}>
          <div style={{textAlign:"right"}}><ScreenTheme /></div>
          <h1 className="cx-title">Home Cell Office</h1>
          <p className="cx-alert" role="alert">
            {error || "Couldn't load."}
          </p>
          <button
            className="cx-btn navy"
            onClick={() => {
              setLoading(true);
              void load();
            }}
          >
            Try again
          </button>
        </main>
      </div>
    );

  const waitingAreas = areas.filter(
    (a) =>
      reportFor(a.id, prevMonth)?.status === "submitted" &&
      !myAreaRoles.has(a.id),
  );
  const waitingWeekly = data.meetings.filter(
    (m) => m.status === "submitted" && sameWeekAsCell(m),
  ).length;
  function sameWeekAsCell(m: Meeting) {
    const c = cellOf(m.cell_id);
    return (
      !!c && weekStart(m.meeting_date) === weekStart(reportDate(c))
    );
  }
  const badge = (v: View) => (v === "reports" ? waitingAreas.length : 0);
  /* Things that need the Coordinator — shared by the right-hand column and the bell sheet. */
  const quiet = cells.filter(
    (c) =>
      !weekView(data, c, reportDate(c)).meeting &&
      !weekView(data, c, addDays(reportDate(c), -7)).meeting,
  );
  const needs: { k: string; t: string; s: string; icon: string; tone: string; on: () => void }[] = [
    ...waitingAreas.map((a) => ({
      k: a.id,
      t: `${a.name} sent its ${monthLabel(prevMonth).split(" ")[0]} report`,
      s: "Waiting for you",
      icon: "report",
      tone: "warn",
      on: () => setSheet({ kind: "area", areaId: a.id, month: prevMonth }),
    })),
    ...(quiet.length > 3
      ? [
          {
            k: "quiet",
            t: `${quiet.length} cells have no report for 2 weeks`,
            s: "Open Home cells to check in",
            icon: "cells",
            tone: "bad",
            on: () => go("cells"),
          },
        ]
      : quiet.map((c) => ({
          k: c.id,
          t: `${c.name} has no report for 2 weeks`,
          s: areaOf(c.area_id)?.name || "",
          icon: "cells",
          tone: "bad",
          on: () => setSheet({ kind: "cell", cellId: c.id }),
        }))),
  ];


  /* ----- shared pieces ----- */
  const Chip = ({ s }: { s: [string, string] | [string, string, string] }) => (
    <span className={"cx-chip " + (s.length === 3 ? s[2] : s[1])}>
      {s.length === 3 ? s[1] : s[0]}
    </span>
  );
  const Wa = ({
    text,
    phone,
    label,
    cls = "",
  }: {
    text: string;
    phone?: string | null;
    label: string;
    cls?: string;
  }) => (
    <a
      className={"cx-btn wa " + cls}
      href={waShare(text, phone)}
      target="_blank"
      rel="noopener noreferrer"
    >
      <Icon n="wa" s={18} /> {label}
    </a>
  );
  const Head = ({
    label,
    title,
    children,
  }: {
    label?: string;
    title: string;
    children?: React.ReactNode;
  }) => phone ? (
    <>
      {children && (
        <div className="cx-row cx-head-actions" style={{ flexWrap: "wrap" }}>
          {children}
        </div>
      )}
    </>
  ) : (
    <div className="cx-head">
      <div>
        {label && <div className="cx-label">{label}</div>}
        <h1 className="cx-title">{title}</h1>
      </div>
      {children && (
        <div className="cx-row" style={{ flexWrap: "wrap" }}>
          {children}
        </div>
      )}
    </div>
  );
  const Addr = ({ c }: { c: Cell }) => {
    const d = extras.directions[c.id];
    return (
      <div className="cx-addr">
        <span className="cx-pin">
          <Icon n="cells" s={18} />
        </span>
        <div>
          <p>
            <b>{c.address || "No address yet"}</b>
          </p>
          {d?.landmark && <p className="lm">{d.landmark}</p>}
          <p style={{ fontSize: 13, color: "var(--muted)" }}>
            {DAYS[c.meeting_day]}s · {timeRange(c.meeting_start, c.meeting_end)}
          </p>
        </div>
      </div>
    );
  };
  const Directions = ({ c }: { c: Cell }) => {
    const url = directionsUrl(c.address, extras.directions[c.id]);
    return url ? (
      <a
        className="cx-btn sm"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
      >
        <Icon n="cells" s={18} /> Directions
      </a>
    ) : null;
  };
  const Ring = ({ done, all }: { done: number; all: number }) => {
    const r = 24,
      c = 2 * Math.PI * r;
    return (
      <svg
        className="cx-ring"
        viewBox="0 0 56 56"
        role="img"
        aria-label={`${done} of ${all} cells sent`}
      >
        <circle className="bg" cx="28" cy="28" r={r} />
        <circle
          className="fg"
          cx="28"
          cy="28"
          r={r}
          strokeDasharray={c.toFixed(1)}
          strokeDashoffset={(c * (1 - (all ? done / all : 0))).toFixed(1)}
        />
        <text x="28" y="33" textAnchor="middle">
          {done}/{all}
        </text>
      </svg>
    );
  };
  const Spark = ({ vals }: { vals: number[] }) => {
    const w = 96,
      h = 34,
      max = Math.max(1, ...vals) * 1.1,
      step = w / Math.max(1, vals.length - 1);
    const pts = vals.map((v, i) => [i * step, h - (v / max) * h]);
    const d = pts
      .map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1))
      .join(" ");
    return (
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <path
          d={`${d} L${w} ${h} L0 ${h}Z`}
          fill="var(--chart-soft)"
          opacity=".35"
        />
        <path d={d} fill="none" stroke="var(--chart)" strokeWidth="2" />
      </svg>
    );
  };
  const Photos = ({
    list,
  }: {
    list: {
      id: string;
      url: string | null;
      meeting_id: string;
      caption: string | null;
    }[];
  }) =>
    list.length ? (
      <div className="cx-photos">
        {list.map((p) => (
          <a
            key={p.id}
            className="cx-photo"
            href={p.url!}
            target="_blank"
            rel="noopener noreferrer"
          >
            <img
              src={p.url!}
              alt={p.caption || photoCaption(p.meeting_id)}
              loading="lazy"
            />
            <span>
              {p.caption ? p.caption + " · " : ""}
              {photoCaption(p.meeting_id)}
            </span>
          </a>
        ))}
      </div>
    ) : (
      <p className="cx-empty">No photos yet.</p>
    );

  /* ----- views ----- */
  /* ----- v4.24 phone screens ----- */
  function PhoneHome() {
    const st = (c: Cell) => cellStatus(c)[0];
    const sent = cells.filter((c) => st(c) !== "notsent").length;
    const waiting = cells.filter((c) => st(c) === "wait").length;
    const none = cells.filter((c) => st(c) === "none").length;
    const notSent = cells.length - sent;
    let cameN = 0, visitorsN = 0, offering = 0;
    for (const c of cells) {
      const w = thisWeek(c);
      cameN += came(w.attendance);
      visitorsN += w.visits.length;
      offering += total(w.money.offering);
    }
    const ending = addDays(weeks[7], 6);
    const R = 30, C = 2 * Math.PI * R;
    const me = (data!.roles || []).find((r) => r.user_id === data!.userId)?.name || "";
    const name = (me && !me.includes("@") && !/^\+?[\d\s-]+$/.test(me) ? me : greetingName(me, data!.email)) || "Coordinator";
    const short = (n: number) => (n >= 100000 ? "₦" + Math.round(n / 1000) + "k" : naira(n));
    const task = (tone: string, icon: string, t: string, sub: string, tag: React.ReactNode, on: () => void, key: string) => (
      <button type="button" key={key} className="hcx-task" onClick={on}>
        <span className={"hcx-ic " + tone}><Icon n={icon} s={22} /></span>
        <span className="hcx-tt"><b>{t}</b><small>{sub}</small></span>
        {tag}
        <Icon n="next" s={18} />
      </button>
    );
    const waitingCells = cells.filter((c) => st(c) === "wait").map((c) => c.name);
    const over = cells.filter((c) => bal[c.id]?.over != null);
    return (
      <div className="hcx-home">
        <h1 className="ft-sr">This week</h1>
        <FollowHello name={name} role={admin ? "Church Admin · Home Cells" : "Home Cell Coordinator"} onSearch={() => setSearching(true)} nameClass="hcx-hello-h" />
        <section className="hcx-week" aria-label="This week">
          <div className="hcx-week-top">
            <span>WEEK ENDING {(DAYS[new Date(ending + "T12:00:00").getDay()].slice(0, 3) + " " + shortDate(ending)).toUpperCase()}</span>
            <button type="button" className="hcx-chg" onClick={() => openReports("all")}>Change <Icon n="next" s={14} /></button>
          </div>
          <div className="hcx-week-main">
            <span className="hcx-ring">
              <svg width="76" height="76" viewBox="0 0 76 76" aria-hidden="true">
                <circle cx="38" cy="38" r={R} fill="none" stroke="rgba(255,255,255,.16)" strokeWidth="9" />
                {sent > 0 && <circle cx="38" cy="38" r={R} fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round"
                  strokeDasharray={`${(C * (cells.length ? sent / cells.length : 0)).toFixed(1)} ${C.toFixed(1)}`} transform="rotate(-90 38 38)" />}
              </svg>
              <b>{sent}/{cells.length}</b>
            </span>
            <span>
              <strong>{sent} of {cells.length} cells reported</strong>
              <small>{waiting} waiting for review · {none} no meeting · {notSent} not sent</small>
            </span>
          </div>
          <div className="hcx-week-figs">
            <div><small>Came</small><b>{cameN}</b></div>
            <div><small>Visitors</small><b>{visitorsN}</b></div>
            <div><small>Offering</small><b>{short(offering)}</b></div>
          </div>
          <button type="button" className="hcx-week-go" onClick={() => openReports(waiting ? "wait" : "all")}>
            {waiting ? `Review ${waiting} report${waiting === 1 ? "" : "s"}` : "Open this week's reports"} <Icon n="next" s={18} />
          </button>
        </section>
        <h2 className="hcx-h2">Needs you today</h2>
        <div className="hcx-tasks">
          {waiting > 0 && task("v", "report", "Review reports", waitingCells.slice(0, 3).join(", ") + (waitingCells.length > 3 ? "…" : ""), <FollowTag tone="violet">{waiting}</FollowTag>, () => openReports("wait"), "review")}
          {placing > 0 && task("a", "people", "Place new members", "Joined through Follow Through", <FollowTag tone="amber">{placing}</FollowTag>, () => go("placing"), "place")}
          {over.length > 0 && task("p", "money", "Cells holding over ₦20,000", "Ask for a remittance", <FollowTag tone="red">{over.length}</FollowTag>, () => go("balances"), "money")}
          {notSent > 0 && task("b", "wa", "Remind cells that haven\u2019t sent", "Opens WhatsApp with the message ready", <FollowTag tone="grey">{notSent}</FollowTag>, () => openReports("notsent"), "remind")}
          {!waiting && !placing && !over.length && !notSent && <p className="hcx-muted hcx-clear">Nothing needs you right now.</p>}
          {needs.filter((n) => n.icon === "report").map((n) => task("v", "report", n.t, n.s, <FollowTag tone="amber">AREA</FollowTag>, n.on, n.k))}
          {awardsTime() && task("v", "report", "This month's awards are ready", "Check the winners, then share for the announcement", <FollowTag tone="violet">NEW</FollowTag>, () => go("performance"), "awards")}
        </div>
        {areas.length > 0 && (
          <>
            <div className="hcx-sec">
              <h2 className="hcx-h2">Areas this week</h2>
              <button type="button" className="hcx-seeall" onClick={() => go("cells")}>See all <Icon n="next" s={14} /></button>
            </div>
            <div className="hcx-areas">
              {areas.map((a) => {
                const cs = cells.filter((c) => c.area_id === a.id);
                const done = cs.filter((c) => st(c) !== "notsent").length;
                const nm = cs.filter((c) => st(c) === "none").length;
                return (
                  <button type="button" key={a.id} className="hcx-area" onClick={() => { setAreaFilter(a.id); go("cells"); }}>
                    <span className="hcx-area-top"><b>{a.name}</b><span>{nm > 0 && <FollowTag tone="amber">{nm} NO MEETING</FollowTag>}<em>{done}/{cs.length}</em></span></span>
                    <span className="hcx-bar"><span className={done === cs.length && cs.length ? "full" : ""} style={{ width: (cs.length ? (100 * done) / cs.length : 0) + "%" }} /></span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    );
  }
  function PhoneCell({ c }: { c: Cell }) {
    const d = extras.directions[c.id];
    const url = directionsUrl(c.address, d);
    const w = thisWeek(c);
    const stc = cellStatus(c);
    const members = data!.memberships.filter((m) => m.cell_id === c.id);
    let att = 0, poss = 0;
    for (let i = 4; i <= 7; i++) {
      const x = weekView(data!, c, addDays(weeks[i], (c.meeting_day + 6) % 7));
      att += came(x.attendance);
      poss += x.attendance.length;
    }
    const lead = leaderOf(c.id), al = areaLeader(c.area_id);
    const tone = (k: string) => (k === "ok" ? "green" : k === "wait" ? "amber" : k === "back" ? "violet" : k === "none" ? "grey" : "red");
    const where = [c.address, d?.landmark].filter(Boolean).join(" — ");
    const share = `${c.name} Home Cell\n${where || "Address not added yet"}\n${DAYS[c.meeting_day]}s · ${timeRange(c.meeting_start, c.meeting_end)}${url ? "\nDirections: " + url : ""}`;
    const person = (p: { name: string; phone?: string | null } | undefined, role: string, i: number) =>
      p ? (
        <div className="hcx-line" key={role}>
          <span className={"hcx-av a" + i}>{initials(p.name)}</span>
          <span className="hcx-tt"><b>{p.name}</b><small>{role}{p.phone ? " · " + p.phone : ""}</small></span>
          {p.phone && (
            <span className="hcx-acts">
              <a className="hcx-round" href={"tel:" + p.phone} aria-label={"Call " + p.name}><Icon n="phone" s={18} /></a>
              <a className="hcx-round wa" href={waShare("Hello " + p.name + ",", p.phone)} target="_blank" rel="noopener noreferrer" aria-label={"WhatsApp " + p.name}><Icon n="wa" s={18} /></a>
            </span>
          )}
        </div>
      ) : null;
    return (
      <div className="hcx-cell">
        <section className="hcx-cell-hero">
          <div className="hcx-cell-bar">
            <button type="button" className="hcx-glass" aria-label="Close" onClick={() => setSheet(null)}><Icon n="back" s={20} /></button>
            {manageLeaders && (
              <button type="button" className="hcx-glass" aria-label="Edit this cell" onClick={() => setSheet({ kind: "editCell", cellId: c.id })}><Icon n="edit" s={20} /></button>
            )}
            <OfficeTheme glass />
          </div>
          <small>{(areaOf(c.area_id)?.name || "").toUpperCase()} AREA</small>
          <h2>{c.name}</h2>
          <div className="hcx-tags">
            <FollowTag tone={tone(stc[0])}>{stc[0] === "wait" ? "REPORT IN" : stc[1].toUpperCase()}</FollowTag>
            {bal[c.id] && <FollowTag tone={bal[c.id].over != null ? "amber" : "grey"}>HOLDING {naira(bal[c.id].balance)}</FollowTag>}
          </div>
          <div className="hcx-cell-figs">
            <div><b>{members.length}</b><small>Members</small></div>
            <div><b>{poss ? Math.round((100 * att) / poss) + "%" : "—"}</b><small>Attendance</small></div>
            <div><b>{w.visits.length}</b><small>Visitors</small></div>
          </div>
        </section>
        {url ? (
          <a className="hcx-map" href={url} target="_blank" rel="noopener noreferrer" aria-label={"Open directions to " + c.name + " in Maps"}>
            <svg viewBox="0 0 354 150" preserveAspectRatio="none" aria-hidden="true">
              <path d="M0 105 C70 90 120 120 180 98 S290 70 354 84" className="r1" />
              <path d="M120 0 C130 50 110 100 140 150" className="r2" />
              <path d="M240 0 L250 150" className="r3" />
              <rect x="20" y="20" width="70" height="44" rx="8" className="b" /><rect x="270" y="20" width="62" height="40" rx="8" className="b" />
            </svg>
            <span className="hcx-pin"><span><Icon n="home" s={18} /></span></span>
            <span className="hcx-map-cta"><Icon n="cells" s={16} /> Open in Maps</span>
          </a>
        ) : null}
        <section className="hcx-card">
          <h3>Where and when</h3>
          <div className="hcx-line"><span className="hcx-ic s"><Icon n="home" s={20} /></span><span className="hcx-tt"><b>{c.address || "No address yet"}</b><small>{d?.landmark || (manageLeaders ? "Add a landmark people know" : "")}</small></span></div>
          <div className="hcx-line"><span className="hcx-ic s"><Icon n="clock" s={20} /></span><span className="hcx-tt"><b>{DAYS[c.meeting_day]}s · {timeRange(c.meeting_start, c.meeting_end)}</b><small>This week: {shortDate(w.date)}</small></span></div>
          <div className="hcx-two">
            {url && <a className="hcx-pill primary" href={url} target="_blank" rel="noopener noreferrer"><Icon n="cells" s={18} /> Directions</a>}
            <a className="hcx-pill" href={waShare(share)} target="_blank" rel="noopener noreferrer"><Icon n="wa" s={18} /> Share address</a>
          </div>
          {!c.address && manageLeaders && (
            <button type="button" className="hcx-pill block" onClick={() => setSheet({ kind: "editCell", cellId: c.id })}>Add the address</button>
          )}
        </section>
        <button type="button" className="hcx-task" onClick={() => setSheet({ kind: "weekly", cellId: c.id, date: w.date })}>
          <span className="hcx-ic v"><Icon n="report" s={22} /></span>
          <span className="hcx-tt"><b>This week&rsquo;s report</b><small>{shortDate(w.date)} · {stc[1]}</small></span>
          <Icon n="next" s={18} />
        </button>
        <button type="button" className="hcx-task" onClick={() => go("balances")}>
          <span className="hcx-ic a"><Icon n="money" s={22} /></span>
          <span className="hcx-tt"><b>Cell money</b><small>{bal[c.id] ? "Holding " + naira(bal[c.id].balance) : "Balance, remittances and expenses"}</small></span>
          {bal[c.id]?.over != null && <FollowTag tone="red">REMIT</FollowTag>}
          <Icon n="next" s={18} />
        </button>
        <section className="hcx-card">
          <h3>Leaders</h3>
          {person(lead, "Cell Leader", 0)}
          {person(al, "Area Leader · " + (areaOf(c.area_id)?.name || ""), 4)}
          {!lead && <p className="hcx-muted">No Cell Leader yet.</p>}
          {contactButtons(c, w.date, stc[0]) && <div className="cx-row" style={{ flexWrap: "wrap", marginTop: 8 }}>{contactButtons(c, w.date, stc[0])}</div>}
        </section>
        <section className="hcx-card">
          <div className="hcx-sec"><h3>Members · {members.length}</h3><button type="button" className="hcx-link" onClick={() => { setMemberQ(""); setMemberFilter("all"); setMemberCell(c.id); setPeopleTab("members"); setSheet(null); go("people"); }}>See all</button></div>
          {members.slice(0, 5).map((m, i) => {
            const last = lastCame(data!, m.member_id, m.cell_id);
            return (
              <button type="button" key={m.id} className="hcx-line btn" onClick={() => setSheet({ kind: "member", id: m.id })}>
                <span className={"hcx-av a" + (i % 5)}>{initials(personName(m))}</span>
                <span className="hcx-tt"><b>{personName(m)}</b><small>{last ? "Last came " + shortDate(last) : "No attendance yet"}</small></span>
              </button>
            );
          })}
          {!members.length && <p className="hcx-muted">No members yet.</p>}
        </section>
      </div>
    );
  }
  function Overview() {
    if (phone) return PhoneHome();
    const status = (c: Cell) => cellStatus(c)[0];
    const counted = cells;
    const approved = cells.filter((c) => status(c) === "ok").length;
    const waiting = cells.filter((c) => status(c) === "wait").length;
    const back = cells.filter((c) => status(c) === "back").length;
    const notSentN = cells.filter((c) => status(c) === "notsent").length;
    const sentNow = cells.length - notSentN;
    
    const noMeeting = sentNow - approved - waiting - back;
    const totals = weeklyTotals(data!, cells, weeks);
    const split = weeklySplit(data!, cells, weeks);
    const ppl = totals[7],
      d = ppl - totals[6];
    const month = today.slice(0, 7) + "-01";
    const nowN = numbersFor(data!, cells, month),
      prevN = numbersFor(data!, cells, prevMonth);
    const notContacted = data!.visits.filter(
      (v) => v.visited_at.slice(0, 7) === today.slice(0, 7) && v.followup_status === "pending",
    ).length;
    const pct = counted.length ? Math.round((sentNow / counted.length) * 100) : 0;
    const sentAreas = areas.filter((a) =>
      ["submitted", "approved"].includes(reportFor(a.id, prevMonth)?.status || ""),
    ).length;
    const areaOrder = (a: { id: string }) => {
      const st = reportFor(a.id, prevMonth)?.status || "none";
      return st === "submitted" && !myAreaRoles.has(a.id) ? 0 : st === "correction_requested" ? 1 : st === "approved" ? 3 : 2;
    };
    const areaList = [...areas].sort((x, y) => areaOrder(x) - areaOrder(y));
    const rank: Record<string, number> = { wait: 0, back: 1, notsent: 2, ok: 3, none: 4 };
    const rows = cells
      .filter((c) => ovFilter === "all" || (ovFilter === "wait" ? status(c) === "wait" : status(c) === "notsent"))
      .sort((x, y) => rank[status(x)] - rank[status(y)] || x.name.localeCompare(y.name));
    const max = Math.max(1, ...totals);
    const step = max <= 10 ? 2 : max <= 50 ? 10 : max <= 100 ? 20 : Math.ceil(max / 5 / 50) * 50;
    const top = Math.max(step, Math.ceil(max / step) * step);
    const ticks = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => top - i * step);
    const hour = Number(
      new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", hourCycle: "h23" }).format(new Date()),
    );
    const me = (data!.roles || []).find((r) => r.user_id === data!.userId)?.name || "";
    const first = greetingName(me, data!.email);
    const hello = `Good ${hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}${first ? ", " + first : ""}`;
    const R = 55,
      CIRC = 2 * Math.PI * R;
    const segs: [number, string][] = [
      [approved, "var(--d1)"],
      [waiting, "var(--d2)"],
      [back, "var(--d3)"], [noMeeting, "#7185b0"],
    ];
    let offset = 0;
    const arrow = (
      <span className="cx-arrow" aria-hidden="true">
        <Icon n="arrow" s={16} />
      </span>
    );
    return (
      <div className="cx-ov">
        <div className="cx-ov-main">
          <div className="cx-head">
            <span className="cx-hello-av" aria-hidden="true">
              {(me || first || "HC")
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((x) => x[0]!.toUpperCase())
                .join("")}
            </span>
            <div>
              <div className="cx-label">Dashboard</div>
              <div className="cx-mrole">Home Cell Coordinator</div>
              <h1 className="cx-title">{hello}</h1>
              <p className="cx-sub">Follow up, review and care for every home cell. {longDate(today)}.</p>
            </div>
            <div className="cx-row" style={{ flexWrap: "wrap" }}>
              <button className="cx-btn navy" onClick={() => setSheet({ kind: "new" })}>
                <Icon n="plus" s={20} /> Add new
              </button>
              <button className="cx-btn" onClick={() => go("reports")}>
                Open reports
              </button>
            </div>
          </div>

          <LeaderInbox user={data?.userId||""} coordinator/>
<BalanceAlerts onOpen={() => go("balances")} />
          <div className="cx-mob" aria-label="Overview on phone">
            <div className="cx-mhead">
              <h2>Overview</h2>
              <button className="cx-mpill" onClick={() => go("reports")}>
                Week ending {shortDate(addDays(weeks[7],6))}
                <Icon n="next" s={16} />
              </button>
            </div>
            <div className="cx-mtiles">
              {(
                [
                  [sentNow, "Reports received", "t1", "#5B4CF0", "M2 14 C8 4 12 18 18 10 S28 2 34 12 44 16 54 6", "reports"],
                  [waiting, "Awaiting review", "t2", "#d06a2b", "M2 10 C10 18 14 4 22 12 S34 18 40 8 50 6 54 12", "reports"],
                  [notSentN, "Reports outstanding", "t3", "#b53346", spark(weeks.map(w => cells.filter(c => cellStatus(c,w)[0] === "notsent").length)), "reports"],
                  [noMeeting,"No meeting","t4","#6378ad",spark(weeks.map(w=>cells.filter(c=>cellStatus(c,w)[0]==="none").length)),"reports"],
                  [ppl, "Total attendance", "t4", "#2f6fd6", spark(totals), "cells"],
                  [split[7].visitors, "Visitors present", "t3", "#22995a", spark(split.map((w) => w.visitors)), "people"],
                ] as [number, string, string, string, string, View][]
              ).map(([n, label, t, ink, path, to]) => (
                <button key={label} className={"cx-mtile " + t} onClick={() => to === "reports" ? openReports(label === "Reports received" ? "received" : label === "Awaiting review" ? "wait" : label==="No meeting" ? "none" : "notsent") : go(to)}>
                  <span className="r">
                    <span className="n cx-num">{n}</span>
                    <svg aria-hidden="true" width="56" height="20" viewBox="0 0 56 20" fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round">
                      <path d={path} />
                    </svg>
                  </span>
                  <span className="r l">
                    {label}
                    <Icon n="next" s={16} />
                  </span>
                </button>
              ))}
            </div>
            <div className="cx-row" style={{flexWrap:"wrap"}}><button className="cx-btn" onClick={()=>openReports("met")}>Met · {sentNow-noMeeting}</button><button className="cx-btn" onClick={()=>openReports("back")}>Sent back · {back}</button></div>
            <PlacingPreview onOpen={() => go("placing")} />
          </div>
          <section className="cx-bento" aria-label="This week at a glance">
            <div className="cx-card b4 cx-sum" style={{ ["--i" as string]: 0 }}>
              <div className="cx-row">
                <h2 className="cx-bt" style={{ flex: 1 }}>Reports · {shortDate(addDays(weeks[7],6))}</h2>
                <span className="cx-chip plain">{counted.length} {counted.length === 1 ? "cell" : "cells"}</span>
              </div>
              <div className="cx-donutrow">
                <svg className="cx-donut" viewBox="0 0 140 140" role="img" aria-label={`${pct}% of cells sent this week's report`}>
                  <circle cx="70" cy="70" r={R} className="bg" />
                  {segs.map(([n, col], i) => {
                    const len = counted.length ? (n / counted.length) * CIRC : 0;
                    const el = len > 0 && (
                      <circle key={i} cx="70" cy="70" r={R} className="seg" stroke={col} strokeDasharray={`${len.toFixed(1)} ${CIRC.toFixed(1)}`} strokeDashoffset={(-offset).toFixed(1)} />
                    );
                    offset += len;
                    return el;
                  })}
                  <text x="70" y="73" textAnchor="middle" className="big">{pct}%</text>
                  <text x="70" y="92" textAnchor="middle" className="small">reports in</text>
                </svg>
                <div className="cx-minis">
                  <span className="cx-mini"><i style={{ background: "var(--d1)" }} />Approved<b className="cx-num">{approved}</b></span>
                  <span className="cx-mini"><i style={{ background: "var(--d2)" }} />Awaiting review<b className="cx-num">{waiting}</b></span><span className="cx-mini">No meeting<b className="cx-num">{noMeeting}</b></span>
                  <span className="cx-mini"><i style={{ background: "var(--d3)" }} />Sent back<b className="cx-num">{back}</b></span>
                  <span className="cx-mini"><i className="hatch" />Not sent<b className="cx-num">{notSentN}</b></span>
                </div>
              </div>
              <div className="cx-row cx-sumbtns">
                <button className="cx-btn navy" onClick={() => openReports("wait")}>
                  <Icon n="report" s={18} /> Review
                </button>
                <button className="cx-btn" onClick={() => openReports("notsent")}>
                  <Icon n="send" s={18} /> Outstanding ({notSentN})
                </button>
              </div>
            </div>

            <div className="cx-kpis b4" style={{ ["--i" as string]: 1 }}>
              <button className="cx-card cx-kpi hero" onClick={() => openReports("received")}>
                <span className="r"><span className="t">Reports received</span>{arrow}</span>
                <span className="v cx-num"><Count value={sentNow} /></span>
                <span className="s">{sentNow} of {counted.length} reports in</span>
              </button>
              <button className="cx-card cx-kpi" onClick={() => go("cells")}>
                <span className="r"><span className="t">People this week</span>{arrow}</span>
                <span className="v cx-num"><Count value={ppl} /></span>
                <span className="s"><span className={"cx-trend " + (d >= 0 ? "up" : "down")}>{d >= 0 ? "▲" : "▼"} {Math.abs(d)}</span> on last week</span>
              </button>
              <button className="cx-card cx-kpi" onClick={() => go("people")}>
                <span className="r"><span className="t">Visitors this month</span>{arrow}</span>
                <span className="v cx-num"><Count value={nowN.visitors} /></span>
                <span className="s">{notContacted} not yet contacted</span>
              </button>
              <button className="cx-card cx-kpi" onClick={() => go("money")}>
                <span className="r"><span className="t">Offering this month</span>{arrow}</span>
                <span className="v cx-num"><Count value={nowN.offering} money /></span>
                <span className="s">{naira(prevN.offering)} in {monthLabel(prevMonth).split(" ")[0]}</span>
              </button>
            </div>

            <div className="cx-card b4 cx-chart" style={{ ["--i" as string]: 2 }}>
              <h2 className="cx-bt">People at home cells</h2>
              <p className="cx-sub" style={{ margin: 0, fontSize: 13 }}>Each week, all areas</p>
              <div className="cx-row cx-chartkey">
                <span><i className="m" />Members</span>
                <span><i className="v" />Visitors</span>
              </div>
              <div className="cx-plot">
                <div className="cx-yax" aria-hidden="true">
                  {ticks.map((t) => <span key={t}>{t}</span>)}
                </div>
                <div className="cx-cols" style={{ ["--rows" as string]: ticks.length - 1 }}>
                  {split.map((w, i) => (
                    <div className="cx-col" key={weeks[i]} title={`Week of ${shortDate(weeks[i])}: ${w.members} members, ${w.visitors} visitors`}>
                      <div className="cx-stack" style={{ height: `${((w.members + w.visitors) / top) * 100}%`, ["--i" as string]: i }}>
                        {w.visitors > 0 && <span className="vis" style={{ flex: w.visitors }} />}
                        {w.members > 0 && <span className="mem" style={{ flex: w.members }} />}
                      </div>
                      <span className="cx-plab">
                        {shortDate(weeks[i]).split(" ")[0]}
                        <small>{shortDate(weeks[i]).split(" ")[1]}</small>
                      </span>
                    </div>
                  ))}
                  {!totals.some(Boolean) && <p className="cx-plot-empty">No attendance recorded in the last 8 weeks yet.</p>}
                </div>
              </div>
            </div>

            <div className="cx-card b4 cx-monthly" style={{ ["--i" as string]: 3 }}>
              <div className="cx-row">
                <h2 className="cx-bt" style={{ flex: 1 }}>{monthLabel(prevMonth).split(" ")[0]} area reports</h2>
                <button className="cx-btn sm" onClick={() => setSheet({ kind: "remind" })}>
                  <Icon n="wa" s={16} /> Remind
                </button>
              </div>
              <div className="cx-prog" role="img" aria-label={`${sentAreas} of ${areas.length} area reports sent`}>
                <span style={{ width: `${areas.length ? (sentAreas / areas.length) * 100 : 0}%` }} />
              </div>
              <div className="cx-row" style={{ justifyContent: "space-between", fontSize: 13 }}>
                <span><b className="cx-num">{sentAreas}</b> of {areas.length} sent</span>
                <span className="cx-muted">Due in <Countdown until={reportDue(prevMonth)} /></span>
              </div>
              <div className="cx-list">
                {areaList.slice(0, 5).map((a) => {
                  const s = reportStatus(a.id, prevMonth);
                  return (
                    <button key={a.id} className="cx-item" onClick={() => setSheet({ kind: "area", areaId: a.id, month: prevMonth })}>
                      <span className={"cx-sq " + s[1]}><Icon n="report" s={18} /></span>
                      <span className="g"><b>{a.name}</b><small>{s[0]}</small></span>
                      <Icon n="next" s={18} />
                    </button>
                  );
                })}
              </div>
              {areas.length > 5 && (
                <button className="cx-btn ghost block" onClick={() => { setTab("monthly"); go("reports"); }}>
                  See all {areas.length} areas <Icon n="next" s={18} />
                </button>
              )}
            </div>

            <div className="cx-card b8 cx-recent" style={{ ["--i" as string]: 4 }}>
              <div className="cx-row" style={{ flexWrap: "wrap" }}>
                <h2 className="cx-bt" style={{ flex: 1 }}>Weekly cell reports</h2>
                <div className="cx-filters" role="group" aria-label="Show">
                  {([["all", "All"], ["wait", "Waiting"], ["notsent", "Not sent"]] as const).map(([k, t]) => (
                    <button key={k} className="cx-f" aria-pressed={ovFilter === k} onClick={() => setOvFilter(k)}>{t}</button>
                  ))}
                </div>
              </div>
              <div className="cx-scroll">
                <table className="cx-table cx-rtable">
                  <thead>
                    <tr><th>Home cell</th><th className="cx-hide-sm">Area</th><th className="cx-hide-sm">Meeting</th><th className="n">People</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, 8).map((c) => {
                      const w = thisWeek(c), s = cellStatus(c);
                      return (
                        <tr key={c.id} onClick={() => setSheet({ kind: "cell", cellId: c.id })}>
                          <td>
                            <button className="cx-link" onClick={(e) => { e.stopPropagation(); setSheet({ kind: "cell", cellId: c.id }); }}>
                              <span className="cx-av sm">{initials(c.name)}</span>
                              <span><b>{c.name}</b><small>{leaderOf(c.id)?.name || "No Cell Leader yet"}</small></span>
                            </button>
                          </td>
                          <td className="cx-hide-sm">{areaOf(c.area_id)?.name || ""}</td>
                          <td className="cx-hide-sm">{shortDate(w.date)}</td>
                          <td className="n cx-num">{w.meeting ? came(w.attendance) : "–"}</td>
                          <td><span className={"cx-dotlabel " + s[2]}>{s[1]}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {!rows.length && <p className="cx-empty">Nothing to show here.</p>}
              </div>
              {rows.length > 8 && (
                <button className="cx-btn ghost block" onClick={() => go("reports")}>
                  See all {rows.length} cells <Icon n="next" s={18} />
                </button>
              )}
            </div>
          </section>

          <section>
            <div className="cx-head" style={{ marginBottom: 12 }}>
              <h2 className="cx-bt" style={{ fontSize: 20 }}>Areas</h2>
              <small className="cx-muted">Ring shows cells that sent this week&rsquo;s report</small>
            </div>
            <div className="cx-areas">
              {areas.map((a, i) => {
                const cs = cells.filter((c) => c.area_id === a.id);
                const done = cs.filter((c) => status(c) !== "notsent").length;
                const vals = weeklyTotals(data!, cs, weeks);
                return (
                  <button key={a.id} className="cx-card cx-area" style={{ ["--i" as string]: i }} onClick={() => { setAreaFilter(a.id); go("cells"); }}>
                    <div className="cx-row">
                      <Ring done={done} all={cs.length} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <b style={{ fontSize: 17 }}>{a.name}</b>
                        <div className="cx-muted" style={{ fontSize: 13 }}>{areaLeader(a.id)?.name || "No Area Leader yet"}</div>
                      </div>
                    </div>
                    <div className="cx-row" style={{ justifyContent: "space-between" }}>
                      <div>
                        <div className="cx-muted" style={{ fontSize: 13 }}>People this week</div>
                        <b className="cx-num" style={{ fontSize: 20 }}>{vals[7]}</b>
                      </div>
                      <Spark vals={vals} />
                    </div>
                    <div className="cx-row" style={{ justifyContent: "space-between" }}>
                      <span className="cx-muted" style={{ fontSize: 13 }}>{monthLabel(prevMonth).split(" ")[0]} report</span>
                      <Chip s={reportStatus(a.id, prevMonth)} />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section>
            <div className="cx-head" style={{ marginBottom: 12 }}>
              <h2 className="cx-bt" style={{ fontSize: 20 }}>Latest meeting photos</h2>
              <button className="cx-btn ghost" onClick={() => go("photos")}>See all <Icon n="next" s={18} /></button>
            </div>
            <Photos list={photosFor(cells.map((c) => c.id)).slice(0, 6)} />
          </section>
        </div>
        {Rail()}
      </div>
    );
  }

  /* Right-hand column: what needs the Coordinator, the latest announcement, and Area Leader contacts. */
  function Rail() {
    const ann = data!.announcements[0];
    const noLeader = areas.filter((a) => !areaLeader(a.id));
    const withLeader = areas.filter((a) => areaLeader(a.id));
    return (
      <aside className="cx-rail" aria-label="Needs you and contacts">
        <section className="cx-card cx-railbox">
          <div className="cx-row">
            <h2 className="cx-bt" style={{ flex: 1 }}>Needs you</h2>
            {needs.length > 0 && <span className="cx-badge">{needs.length}</span>}
          </div>
          <div className="cx-feed">
            {needs.slice(0, 5).map((x) => (
              <button key={x.k} className="cx-feeditem" onClick={x.on}>
                <span className={"cx-fi " + x.tone}><Icon n={x.icon} s={16} /></span>
                <span className="g"><b>{x.t}</b><small>{x.s}</small></span>
              </button>
            ))}
            {!needs.length && <p className="cx-empty" style={{ padding: 8 }}>Nothing needs you right now.</p>}
          </div>
          {needs.length > 5 && (
            <button className="cx-btn ghost block sm" onClick={() => setSheet({ kind: "notify" })}>See all {needs.length}</button>
          )}
        </section>

        <section className="cx-card cx-railbox cx-ann">
          <h2 className="cx-bt">Latest announcement</h2>
          {ann ? (
            <>
              <p className="cx-ann-t">{ann.title}</p>
              <p className="cx-ann-b">{ann.body.length > 140 ? ann.body.slice(0, 140) + "…" : ann.body}</p>
              <Wa text={`*${ann.title}*\n${ann.body}${SIGN}`} label="Share on WhatsApp" cls="block" />
              <button className="cx-btn ghost sm block" onClick={() => setSheet({ kind: "announce" })}>Post a new one</button>
            </>
          ) : (
            <>
              <p className="cx-ann-b">No announcement yet. Post one here, then share it with leaders on WhatsApp.</p>
              <button className="cx-btn navy block" onClick={() => setSheet({ kind: "announce" })}>
                <Icon n="mega" s={20} /> Post an announcement
              </button>
            </>
          )}
        </section>

        <section className="cx-card cx-railbox">
          <h2 className="cx-bt">Area Leaders</h2>
          {noLeader.length > 0 && (
            <button className="cx-feeditem cx-gap" onClick={() => go("leaders")}>
              <span className="cx-fi bad"><Icon n="shield" s={16} /></span>
              <span className="g">
                <b>{noLeader.length === areas.length ? "No Area Leaders yet" : `${noLeader.length} ${noLeader.length === 1 ? "area has" : "areas have"} no Area Leader`}</b>
                <small>Tap to give someone access</small>
              </span>
              <Icon n="next" s={16} />
            </button>
          )}
          <div className="cx-contacts">
            {withLeader.map((a) => {
              const l = areaLeader(a.id)!;
              return (
                <div key={a.id} className="cx-contact">
                  <span className="cx-av sm">{initials(l.name)}</span>
                  <span className="g"><b>{l.name}</b><small>{a.name}</small></span>
                  {l.phone && (
                    <>
                      <a className="cx-mini-btn wa" href={waShare(`Hello ${l.name.split(" ")[0]},`, l.phone)} target="_blank" rel="noopener noreferrer" aria-label={"WhatsApp " + l.name}><Icon n="wa" s={18} /></a>
                      <a className="cx-mini-btn" href={"tel:" + l.phone} aria-label={"Call " + l.name}><Icon n="phone" s={18} /></a>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </aside>
    );
  }

  /* Reports */
  const [tab, setTab] = [reportTab, setReportTab];
  function PhoneReports() {
    const st = (c: Cell) => cellStatus(c)[0];
    const tabs: [string, string][] = [["wait", "Waiting"], ["notsent", "Not sent"], ["back", "Sent back"], ["ok", "Approved"], ["all", "All"]];
    const f = tabs.some(([k]) => k === reportFilter) ? reportFilter : "all";
    const count = (k: string) => (k === "all" ? cells.length : cells.filter((c) => st(c) === k).length);
    const list = cells.filter((c) => f === "all" || st(c) === f).sort((x, y) => x.name.localeCompare(y.name));
    const tone = (k: string) => (k === "ok" ? "green" : k === "wait" ? "amber" : k === "back" ? "violet" : k === "none" ? "grey" : "red");
    const label = (k: string, t: string) => (k === "wait" ? "WAITING" : t.toUpperCase());
    const tints = ["a0", "a1", "a2", "a3", "a4"];
    const ending = addDays(weeks[7], 6);
    return (
      <>
        <div className="cx-filters" role="group" aria-label="Show reports">
          {tabs.map(([k, t]) => {
            const n = count(k);
            return <button key={k} type="button" className="cx-f" aria-pressed={f === k} onClick={() => filterReports(k)}>{t}{n && k !== "back" && k !== "ok" ? " · " + n : ""}</button>;
          })}
        </div>
        <p className="hcx-hint"><Icon n="clock" s={16} /><span>Week ending {DAYS[new Date(ending + "T12:00:00").getDay()].slice(0, 3)} {shortDate(ending)}. Tap a report to check and approve it.</span></p>
        <div className="hcx-cells">
          {list.map((c, i) => {
            const w = thisWeek(c);
            const s0 = cellStatus(c);
            const money = total(w.money.offering) + total(w.money.dues);
            return (
              <button key={c.id} type="button" className="hcx-report" onClick={() => setSheet({ kind: "weekly", cellId: c.id, date: w.date })}>
                <span className="hcx-report-top">
                  <span className={"hcx-av " + tints[i % 5]}>{initials(c.name)}</span>
                  <span className="hcx-tt"><b>{c.name}</b><small>{leaderOf(c.id)?.name || "No leader yet"} · {DAYS[new Date(w.date + "T12:00:00").getDay()].slice(0, 3)} {shortDate(w.date)}</small></span>
                  <FollowTag tone={tone(s0[0])}>{label(s0[0], s0[1])}</FollowTag>
                </span>
                {w.meeting?.status === "no_meeting" && w.meeting.notes && (
                  <span className="hcx-report-figs" style={{ gridTemplateColumns: "1fr" }}>
                    <span><small>Why they didn&rsquo;t meet</small><b>{w.meeting.notes}</b></span>
                  </span>
                )}
                {w.meeting && w.attendance.length > 0 && (
                  <span className="hcx-report-figs">
                    <span><small>Came</small><b>{came(w.attendance)} of {w.attendance.length}</b></span>
                    <span><small>Money</small><b>{naira(money)}</b></span>
                  </span>
                )}
              </button>
            );
          })}
          {!list.length && <p className="hcx-muted hcx-clear">No reports here this week.</p>}
        </div>
        <button type="button" className="hcx-task" onClick={() => setReportTab("monthly")}>
          <span className="hcx-ic b"><Icon n="report" s={22} /></span>
          <span className="hcx-tt"><b>Monthly area reports</b><small>From each Area Leader</small></span>
          <Icon n="next" s={18} />
        </button>
      </>
    );
  }
  function Reports() {
    if (phone && reportTab === "weekly") return PhoneReports();
    if (phone && reportTab === "monthly") return PhoneMonthly([prevMonth, previousMonth(prevMonth), today.slice(0, 7) + "-01"]);
    const wk = [addDays(weeks[0],-7),...weeks];
    const chosenWeek = weekPick || wk[wk.length - 1];
    const scoped = cells.filter(c => areaFilter === "all" || c.area_id === areaFilter);
    const dateFor = (c: Cell) => {
      for (let d = chosenWeek, i = 0; i < 7; i++, d = addDays(d, 1))
        if (new Date(d + "T12:00:00Z").getUTCDay() === c.meeting_day) return d;
      return chosenWeek;
    };
    const matches = (c: Cell, f: string) => {
      const key = cellStatus(c,dateFor(c))[0];
      return f === "all" || (f === "received" ? key !== "notsent" : f === "met" ? ["ok","wait","back"].includes(key) : key === f);
    };
    const list = scoped.filter(c => matches(c,reportFilter));
    function exportCsv() {
      const rows = [
        [
          "Cell",
          "Area",
          "Leader",
          "Meeting date",
          "Status",
          "Came",
          "Absent",
          "Visitors",
          "Offering",
          "Dues",
          "Expenses",
        ],
      ];
      for (const c of list) {
        const w = weekView(data!, c, dateFor(c));
        rows.push([
          c.name,
          areaOf(c.area_id)?.name || "",
          leaderOf(c.id)?.name || "",
          w.date,
          cellStatus(c, dateFor(c))[1],
          String(came(w.attendance)),
          String(w.attendance.length - came(w.attendance)),
          String(w.visits.length),
          String(total(w.money.offering)),
          String(total(w.money.dues)),
          String(total(w.money.expense)),
        ]);
      }
      const csv = rows
        .map((r) =>
          r
            .map((v) =>
              /[",\n]/.test(v)
                ? `"${v.replace(/"/g, '""')}"`
                : /^[=+\-@]/.test(v)
                  ? "'" + v
                  : v,
            )
            .join(","),
        )
        .join("\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([csv], { type: "text/csv;charset=utf-8" }),
      );
      a.download = `home-cell-reports-${chosenWeek}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    const months = [
      prevMonth,
      previousMonth(prevMonth),
      today.slice(0, 7) + "-01",
    ];
    return (
      <>
        <Head label="Weekly from cells · monthly from areas" title="Reports" />
        <div className="cx-tabs" role="tablist">
          <button
            role="tab"
            aria-selected={tab === "weekly"}
            onClick={() => setTab("weekly")}
          >
            Weekly cell reports{" "}
            {waitingWeekly ? (
              <span className="cx-badge">{waitingWeekly}</span>
            ) : null}
          </button>
          <button
            role="tab"
            aria-selected={tab === "monthly"}
            onClick={() => setTab("monthly")}
          >
            Monthly area reports{" "}
            {waitingAreas.length ? (
              <span className="cx-badge">{waitingAreas.length}</span>
            ) : null}
          </button>
        </div>
        {tab === "weekly" ? (
          <>
            <select aria-label="Report week" className="cx-input cx-phone-select" value={chosenWeek} onChange={e=>setWeekPick(e.target.value)}>
              {wk.map(w=><option key={w} value={w}>Week ending {longDate(addDays(w,6))}</option>)}
            </select>
            <div className="cx-filters cx-filter-options">
              {wk.map((w) => (
                <button
                  key={w}
                  className="cx-f"
                  aria-pressed={w === chosenWeek}
                  onClick={() => setWeekPick(w)}
                >
                  Week of {shortDate(w)}
                </button>
              ))}
            </div>
            {AreaChips()}
            <div className="cx-filters">
              {Object.entries({all:"All",received:"Reports received",met:"Met",notsent:"Outstanding",wait:"Awaiting review",back:"Sent back",none:"No meeting"}).map(([f,label]) =>
                <button key={f} className="cx-f" style={{minHeight:48}} aria-pressed={reportFilter===f} onClick={()=>filterReports(f)}>{label} · {scoped.filter(c=>matches(c,f)).length}</button>)}
            </div>
            <p className="cx-note">Met means a meeting report was submitted, including returned reports. No meeting counts as received. Outstanding means no submission yet. Drafts are not submissions. Open a cell to contact its leader.</p>
            <div className="cx-row" style={{ flexWrap: "wrap" }}>
              <span style={{ flex: 1, color: "var(--muted)", fontSize: 14 }}>
                {list.length} cells ·{" "}
                {
                  list.filter((c) =>
                    cellStatus(c, dateFor(c))[0] === "notsent",
                  ).length
                }{" "}
                without a report
              </span>
              <button className="cx-btn sm" onClick={exportCsv}>
                <Icon n="download" s={18} /> Export CSV
              </button>
            </div>
            <section className="cx-card cx-list">
              {list.map((c) => {
                const w = weekView(data!, c, dateFor(c));
                return (
                  <button
                    key={c.id}
                    className="cx-item"
                    onClick={() =>
                      setSheet({
                        kind: "weekly",
                        cellId: c.id,
                        date: dateFor(c),
                      })
                    }
                  >
                    <span className="g">
                      <b>{c.name}</b>
                      <small>
                        {areaOf(c.area_id)?.name} ·{" "}
                        {leaderOf(c.id)?.name || "Leader not set"}
                        {w.attendance.length
                          ? ` · ${came(w.attendance)} came · ${w.visits.length} visitors · ${naira(total(w.money.offering))}`
                          : ""}
                      </small>
                    </span>
                    <Chip s={cellStatus(c, dateFor(c))} />
                    <Icon n="next" s={18} />
                  </button>
                );
              })}
              {!list.length && <p className="cx-empty">No home cells here.</p>}
            </section>
          </>
        ) : (
          <>
            <p className="cx-sub" style={{ margin: 0, maxWidth: "62ch" }}>
              Each Area Leader sends one report a month. The numbers fill in
              from the cell reports; the Area Leader adds what you need to know.
            </p>
            {!extras.ready && (
              <p className="cx-note">
                Monthly area reports start working once migration 036 has been
                run.
              </p>
            )}
            <div className="cx-filters">
              {months.map((m) => (
                <button
                  key={m}
                  className="cx-f"
                  aria-pressed={m === monthPick}
                  onClick={() => setMonthPick(m)}
                >
                  {monthLabel(m)}
                </button>
              ))}
            </div>
            {!monthly.value ? (
              <MonthLoading />
            ) : (
              <section className="cx-card cx-list">
                {areas.map((a) => {
                  const n = numbersFor(
                    monthly.value!.data,
                    cells.filter((c) => c.area_id === a.id),
                    monthPick,
                  );
                  return (
                    <button
                      key={a.id}
                      className="cx-item"
                      onClick={() =>
                        setSheet({
                          kind: "area",
                          areaId: a.id,
                          month: monthPick,
                        })
                      }
                    >
                      <span
                        className={"cx-sq " + reportStatus(a.id, monthPick)[1]}
                      >
                        <Icon n="report" s={18} />
                      </span>
                      <span className="g">
                        <b>
                          {a.name} · {monthLabel(monthPick)}
                        </b>
                        <small>
                          {areaLeader(a.id)?.name || "No Area Leader"} ·{" "}
                          {n.held} of {n.possible} meetings held · about {n.avg}{" "}
                          people each
                        </small>
                      </span>
                      <Chip s={reportStatus(a.id, monthPick)} />
                    </button>
                  );
                })}
              </section>
            )}
          </>
        )}
      </>
    );
  }
  function AreaChips() {
    return (<>
      <select aria-label="Choose area" className="cx-input cx-phone-select" value={areaFilter} onChange={e=>setAreaFilter(e.target.value)}>
              <option value="all">All areas</option>{areas.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <div className="cx-filters cx-filter-options">
        {[{ id: "all", name: "All areas" }, ...areas].map((a) => (
          <button
            key={a.id}
            className="cx-f"
            aria-pressed={areaFilter === a.id}
            onClick={() => setAreaFilter(a.id)}
          >
            {a.name}
          </button>
        ))}
      </div></>
    );
  }

  const manageLeaders = !!data && data.manager && !data.leaderLoginOnly && (admin || coordinator);
  function changeLeader(c: Cell) {
    go("leaders");
    setHandover(c);
  }
  function contactButtons(c: Cell, date: string, status: string) {
    const assigned = holders(data!, "cell_leader", r => r.cell_id === c.id);
    if (!manageLeaders && assigned.length !== 1) return null;
    const phone = assigned.length === 1 ? normalizeLoginPhone(assigned[0].phone || "") : null;
    if (!manageLeaders && !phone) return null;
    const reminder = status === "notsent" || status === "back";
    const task = status === "back" ? "correct and resend" : "submit";
    const message = (reminder
      ? `Hello, please ${task} the ${c.name} report for ${longDate(date)}. If you need help or do not have a PIN yet, please reply to the Coordinator.`
      : `Hello, I'm checking in about ${c.name}. Please reply if you need help accessing the Home Cell platform.`) +
      `\nSign in: ${LOGIN}${SIGN}`;
    const reach = (action: "call" | "message") =>
      setSheet({kind:"reach", cellId:c.id, message, action, back:sheet});
    const label = reminder ? "Remind Cell Leader" : "Message Leader";
    return <>
      {phone ? <>
        <Wa label={label} phone={phone} text={message} cls="sm" />
        <a className="cx-btn sm" href={"tel:" + phone}><Icon n="phone" s={16} /> Call Leader</a>
      </> : <>
        <button className="cx-btn wa sm" onClick={() => reach("message")}><Icon n="wa" s={16} /> {label}</button>
        <button className="cx-btn sm" onClick={() => reach("call")}><Icon n="phone" s={16} /> Call Leader</button>
      </>}
      {manageLeaders && <button className="cx-btn sm" onClick={() => changeLeader(c)}>Change Leader</button>}
    </>;
  }

  /* Home cells */
  function PhoneCells() {
    const list = cells
      .filter((c) => (areaFilter === "all" || c.area_id === areaFilter) && (!unlinked || !leaderOf(c.id)) && (!holdingOnly || bal[c.id]?.over != null))
      .sort((x, y) => (bal[y.id]?.balance || 0) - (bal[x.id]?.balance || 0) || x.name.localeCompare(y.name));
    const held = cells.reduce((n, c) => n + (bal[c.id]?.balance || 0), 0);
    const overN = cells.filter((c) => bal[c.id]?.over != null).length;
    const tints = ["a0", "a1", "a2", "a3", "a4"];
    const chip = (label: string, on: boolean, click: () => void) => (
      <button key={label} type="button" className="cx-f" aria-pressed={on} onClick={click}>{label}</button>
    );
    const none = () => { setAreaFilter("all"); setUnlinked(false); setHoldingOnly(false); };
    return (
      <>
        <div className="cx-filters" role="group" aria-label="Show cells">
          {chip("All · " + cells.length, areaFilter === "all" && !unlinked && !holdingOnly, none)}
          {chip("Holding money · " + overN, holdingOnly, () => { none(); setHoldingOnly(true); })}
          {manageLeaders && chip("No leader", unlinked, () => { none(); setUnlinked(true); })}
          {areas.map((a) => chip(a.name, areaFilter === a.id, () => { none(); setAreaFilter(a.id); }))}
        </div>
        {Object.keys(bal).length > 0 && (
          <section className="hcx-card hcx-held">
            <span><small>HELD BY ALL CELLS</small><b>{naira(held)}</b></span>
            {overN > 0 && <FollowTag tone="amber">{overN} OVER ₦20,000</FollowTag>}
          </section>
        )}
        <div className="cx-cells hcx-cells">
          {list.map((c, i) => {
            const n = data!.memberships.filter((m) => m.cell_id === c.id).length;
            const b = bal[c.id];
            return (
              <article key={c.id}>
                <button type="button" className="hcx-task hcx-cellrow" onClick={() => setSheet({ kind: "cell", cellId: c.id })}>
                  <span className={"hcx-av " + tints[i % 5]}>{initials(c.name)}</span>
                  <span className="hcx-tt"><b>{c.name}</b><small>{leaderOf(c.id)?.name || "No leader yet"} · {n} member{n === 1 ? "" : "s"}</small></span>
                  <span className="hcx-amt">
                    {b ? <b>{naira(b.balance)}</b> : null}
                    {b ? <FollowTag tone={b.over != null ? "amber" : "green"}>{b.over != null ? "REMIT" : "OK"}</FollowTag> : <Chip s={cellStatus(c)} />}
                  </span>
                </button>
              </article>
            );
          })}
          {!list.length && <p className="cx-empty">No cells match.</p>}
        </div>
        {manageLeaders && <button className="cx-btn block" onClick={() => setSheet({ kind: "editCell" })}><Icon n="plus" s={20} /> Add home cell</button>}
      </>
    );
  }
  function Cells() {
    if (phone) return PhoneCells();
    const s = cellQ.trim().toLowerCase();
    const list = cells.filter(
      (c) =>
        (areaFilter === "all" || c.area_id === areaFilter) &&
        (!unlinked || !leaderOf(c.id)) &&
        (!s ||
          [
            c.name,
            c.address,
            extras.directions[c.id]?.landmark,
            leaderOf(c.id)?.name,
          ]
            .join(" ")
            .toLowerCase()
            .includes(s)),
    );
    const a = areaFilter !== "all" ? areaOf(areaFilter) : null;
    return (
      <>
        <Head
          label={`${cells.length} home cells in ${areas.length} areas`}
          title="Home cells"
        >
          <button
            className="cx-btn"
            onClick={() => setSheet({ kind: "editCell" })}
          >
            <Icon n="plus" s={20} /> Add home cell
          </button>
        </Head>
        <input
          className="cx-input"
          placeholder="Search by cell, leader, street or landmark"
          value={cellQ}
          onChange={(e) => setCellQ(e.target.value)}
          aria-label="Search home cells"
        />
        {AreaChips()}
        {manageLeaders && <div className="cx-row">
          <button className="cx-f" aria-pressed={unlinked} onClick={() => setUnlinked(!unlinked)}>
            {unlinked ? "Show all leaders" : "No linked leader"}
          </button>
        </div>}
        {a && (
          <section
            className="cx-card cx-pad cx-row"
            style={{ flexWrap: "wrap" }}
          >
            <div style={{ flex: 1 }}>
              <b>{a.name} area</b>
              <div style={{ fontSize: 14, color: "var(--muted)" }}>
                Area Leader: {areaLeader(a.id)?.name || "not set"}
                {areaLeader(a.id)?.phone ? " · " + areaLeader(a.id)!.phone : ""}
              </div>
            </div>
            <button
              className="cx-btn sm"
              onClick={() =>
                setSheet({ kind: "area", areaId: a.id, month: prevMonth })
              }
            >
              {monthLabel(prevMonth).split(" ")[0]} report
            </button>
          </section>
        )}
        <div className="cx-cells">
          {list.map((c, i) => (
            <article
              key={c.id}
              className="cx-card cx-pad"
              style={{
                ["--i" as string]: i,
                display: "flex",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <div className="cx-row">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ fontSize: 17 }}>{c.name}</b>
                  <div style={{ fontSize: 13, color: "var(--muted)" }}>
                    {areaOf(c.area_id)?.name} ·{" "}
                    {leaderOf(c.id)?.name || "Leader not set"} ·{" "}
                    {data!.memberships.filter((m) => m.cell_id === c.id).length}{" "}
                    members
                  </div>
                </div>
                <button
                  className="cx-iconbtn"
                  onClick={() => setSheet({ kind: "editCell", cellId: c.id })}
                  aria-label={"Edit " + c.name}
                >
                  <Icon n="edit" s={18} />
                </button>
              </div>
              <Addr c={c} />
              <div className="cx-row" style={{ flexWrap: "wrap" }}>
                <Directions c={c} />
                <button
                  className="cx-btn sm"
                  onClick={() => setSheet({ kind: "cell", cellId: c.id })}
                >
                  This week <Chip s={cellStatus(c)} />
                </button>
                {contactButtons(c, thisWeek(c).date, cellStatus(c)[0])}
              </div>
            </article>
          ))}
        </div>
        {!list.length && (
          <p className="cx-empty">No home cell matches that search.</p>
        )}
        <section className="cx-embed">
          <LeaderContacts
            scope={data!.scope}
            onNotice={(m, k) => (k === "error" ? setError(m) : setNotice(m))}
          />
        </section>
      </>
    );
  }

  /* People */
  function People() {
    const s = memberQ.trim().toLowerCase();
    const missed = new Set(
      cells.flatMap((c) => missedTwo(data!, c.id).people.map((p) => p.m.id)),
    );
    const list = data!.memberships
      .filter(
        (m) =>
          (!memberCell || m.cell_id === memberCell) &&
          (memberFilter === "all" ||
            (memberFilter === "check"
              ? missed.has(m.id)
              : cellOf(m.cell_id)?.area_id === memberFilter)) &&
          (!s ||
            [personName(m), m.care_members?.phone, m.care_members?.email, cellOf(m.cell_id)?.name]
              .join(" ")
              .toLowerCase()
              .includes(s)),
      )
      .sort((a, b) => personName(a).localeCompare(personName(b)));
    const visits = data!.visits.filter(
      (v) => visitFilter === "all" || v.followup_status === visitFilter,
    );
    const FS: Record<string, [string, string]> = {
      pending: ["Not contacted", "bad"],
      contacted: ["Contacted", "info"],
      in_progress: ["In progress", "warn"],
      completed: ["Completed", "ok"],
      opted_out: ["Opted out", "plain"],
    };
    return (
      <>
        <Head
          label={`${data!.memberships.length} members · ${data!.visits.length} recent visitors`}
          title="People"
        />
        <div className="cx-tabs cx-people-tabs" role="tablist">
          <button
            role="tab"
            aria-selected={peopleTab === "members"}
            onClick={() => setPeopleTab("members")}
          >
            Members
          </button>
          <button
            role="tab"
            aria-selected={peopleTab === "visitors"}
            onClick={() => setPeopleTab("visitors")}
          >
            Visitors &amp; Follow Through
          </button>
          <button
            role="tab"
            aria-selected={peopleTab === "moves"}
            onClick={() => setPeopleTab("moves")}
          >
            Moves between cells
          </button>
          {coordinator && (
            <button role="tab" aria-selected={peopleTab === "verification"}
              onClick={() => setPeopleTab("verification")}>Verification</button>
          )}
        </div>
        {peopleTab === "verification" && coordinator && <VerificationProgress />}
        {peopleTab === "members" && (
          <>
            <div className="cx-row cx-member-tools" style={{ flexWrap: "wrap" }}>
              <input
                className="cx-input"
                style={{ flex: 1, minWidth: 220 }}
                placeholder="Search by name, phone, email or cell"
                value={memberQ}
                onChange={(e) => setMemberQ(e.target.value)}
                aria-label="Search members"
              />
              <button
                className="cx-btn"
                onClick={() => setSheet({ kind: "onboard" })}
              >
                <Icon n="plus" s={20} /> Add, assign or import
              </button>
            </div>
            {memberCell && (
              <div className="cx-row" style={{ flexWrap: "wrap" }}>
                <span className="cx-chip info">Cell: {cellOf(memberCell)?.name || "Home Cell"} · {list.length}</span>
                <button type="button" className="cx-btn" onClick={() => setMemberCell("")}>
                  <Icon n="x" s={16} /> Show every cell
                </button>
              </div>
            )}
            <select aria-label="Filter members by area or attendance" className="cx-input cx-phone-select" value={memberFilter} onChange={e=>setMemberFilter(e.target.value)}>
              <option value="all">Everyone · All areas</option><option value="check">Missed 2 meetings</option>{areas.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <div className="cx-filters cx-filter-options">
              {[
                ["all", "Everyone"],
                ["check", "Missed 2 meetings"],
                ...areas.map((a) => [a.id, a.name]),
              ].map(([k, n]) => (
                <button
                  key={k}
                  className="cx-f"
                  aria-pressed={memberFilter === k}
                  onClick={() => setMemberFilter(k)}
                >
                  {n}
                </button>
              ))}
            </div>
            <section className="cx-card cx-list">
              {list.slice(0, memberLimit).map((m) => {
                const last = lastCame(data!, m.member_id, m.cell_id);
                return (
                  <button
                    key={m.id}
                    className="cx-item"
                    onClick={() => setSheet({ kind: "member", id: m.id })}
                  >
                    <span className="cx-av">{initials(personName(m))}</span>
                    <span className="g">
                      <b>{personName(m)}</b>
                      <small>
                        {cellOf(m.cell_id)?.name} ·{" "}
                        {last
                          ? "last came " + shortDate(last)
                          : "no attendance yet"}
                      </small>
                    </span>
                    {missed.has(m.id) && (
                      <span className="cx-chip bad">Missed 2</span>
                    )}
                    <Icon n="next" s={18} />
                  </button>
                );
              })}
              {!list.length && <p className="cx-empty">No members match.</p>}
            </section>
            {list.length > memberLimit && (
              <button
                className="cx-btn block"
                onClick={() => setMemberLimit((n) => n + 60)}
              >
                Show more ({list.length - memberLimit} left)
              </button>
            )}
          </>
        )}
        {peopleTab === "visitors" && (
          <>
            <div className="cx-filters">
              {[
                ["all", "All"],
                ...Object.entries(FS).map(([k, v]) => [k, v[0]]),
              ].map(([k, n]) => (
                <button
                  key={k}
                  className="cx-f"
                  aria-pressed={visitFilter === k}
                  onClick={() => setVisitFilter(k)}
                >
                  {n}
                </button>
              ))}
            </div>
            {!admin && (
              <p className="cx-note">
                Cell Leaders register visitors and update Follow Through from
                their phones. You can see how each one is going here.
              </p>
            )}
            <section className="cx-card cx-list">
              {visits.map((v) => (
                <div
                  key={v.id}
                  className="cx-item static"
                  style={{ flexWrap: "wrap" }}
                >
                  <span className="g">
                    <b>{visitName(v)}</b>
                    <small>
                      {cellOf(v.cell_id)?.name} ·{" "}
                      {shortDate(v.visited_at.slice(0, 10))}
                      {v.notes ? " · " + v.notes : ""}
                    </small>
                  </span>
                  {admin ? (
                    <select
                      className="cx-input"
                      style={{ width: "auto", minHeight: 40 }}
                      aria-label={"Follow Through status for " + visitName(v)}
                      value={v.followup_status}
                      disabled={busy}
                      onChange={(e) =>
                        run(async () => {
                          await call("/api/home-cell/workspace", {
                            action: "followup",
                            visit_id: v.id,
                            status: e.target.value,
                            notes: v.notes || "",
                          });
                        }, "Follow Through updated")
                      }
                    >
                      {Object.entries(FS).map(([k, s2]) => (
                        <option key={k} value={k}>
                          {s2[0]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span
                      className={
                        "cx-chip " + (FS[v.followup_status]?.[1] || "plain")
                      }
                    >
                      {FS[v.followup_status]?.[0] || v.followup_status}
                    </span>
                  )}
                </div>
              ))}
              {!visits.length && <p className="cx-empty">No visitors here.</p>}
            </section>
          </>
        )}
        {peopleTab === "moves" && (
          <section className="cx-embed">
            <MemberTransfers onChanged={load} />
          </section>
        )}
      </>
    );
  }

  /* Money */
  function Money() {
    const ranges: Record<string, [string, (d: string) => boolean]> = {
      week: ["This week", (d) => d >= weekStart(today)],
      month: ["This month", (d) => d.slice(0, 7) === today.slice(0, 7)],
      last: [
        monthLabel(prevMonth),
        (d) => d.slice(0, 7) === prevMonth.slice(0, 7),
      ],
    };
    const inRange = ranges[moneyRange][1];
    const meetingById = new Map(data!.meetings.map((m) => [m.id, m]));
    const rows = data!.finances
      .map((f) => ({ f, m: meetingById.get(f.meeting_id) }))
      .filter(
        ({ m }) =>
          m &&
          inRange(m.meeting_date) &&
          (areaFilter === "all" || cellOf(m.cell_id)?.area_id === areaFilter),
      )
      .sort((a, b) =>
        (b.m!.meeting_date + b.f.created_at).localeCompare(
          a.m!.meeting_date + a.f.created_at,
        ),
      );
    const live = rows.filter(({ f }) => !f.voided_at);
    const sumKind = (k: string) =>
      total(live.filter(({ f }) => f.kind === k).map(({ f }) => f));
    const off = sumKind("offering"),
      dues = sumKind("dues"),
      exp = sumKind("expense");
    const byArea = areas.map((a) => ({
      a,
      v: total(
        live
          .filter(
            ({ f, m }) =>
              f.kind !== "expense" && cellOf(m!.cell_id)?.area_id === a.id,
          )
          .map(({ f }) => f),
      ),
    }));
    const maxA = Math.max(1, ...byArea.map((x) => x.v));
    return (
      <>
        <Head label="Offerings, dues and expenses" title="Money" />
        {!admin && (
          <p className="cx-note">
            Cell Leaders record money with each weekly report. Ask a Church
            Admin to correct an entry.
          </p>
        )}
        <div className="cx-filters">
          {Object.entries(ranges).map(([k, [label]]) => (
            <button
              key={k}
              className="cx-f"
              aria-pressed={moneyRange === k}
              onClick={() => setMoneyRange(k)}
            >
              {label}
            </button>
          ))}
        </div>
        {AreaChips()}
        <section className="cx-kpis">
          {[
            ["Offerings", off],
            ["Dues", dues],
            ["Expenses", exp],
            ["Income less expenses", off + dues - exp],
          ].map(([t, v], i) => (
            <div
              key={String(t)}
              className="cx-card cx-kpi"
              style={{ cursor: "default", ["--i" as string]: i }}
            >
              <span className="t">{t}</span>
              <span className="v cx-num" style={{ fontSize: 28 }}>
                {naira(Number(v))}
              </span>
            </div>
          ))}
        </section>
        <div className="cx-two">
          <section className="cx-card">
            <div className="cx-pad" style={{ paddingBottom: 4 }}>
              <h2 className="cx-bt">Transactions</h2>
              <small style={{ color: "var(--muted)" }}>
                {live.length} records
                {rows.length - live.length
                  ? ` · ${rows.length - live.length} cancelled`
                  : ""}
              </small>
            </div>
            <div className="cx-list">
              {rows.slice(0, moneyLimit).map(({ f, m }) => (
                <div key={f.id} className="cx-item static">
                  <span
                    className={"cx-sq " + (f.kind === "expense" ? "bad" : "ok")}
                  >
                    <Icon n="money" s={18} />
                  </span>
                  <span className={"g" + (f.voided_at ? " cx-strike" : "")}>
                    <b>
                      {naira(Number(f.amount))} ·{" "}
                      {f.kind === "offering"
                        ? "Offering"
                        : f.kind === "dues"
                          ? "Dues"
                          : "Expense"}
                    </b>
                    <small>
                      {cellOf(m!.cell_id)?.name} · {shortDate(m!.meeting_date)}
                      {f.description ? " · " + f.description : ""}
                    </small>
                  </span>
                  {f.voided_at && (
                    <span className="cx-chip plain">Cancelled</span>
                  )}
                </div>
              ))}
              {!rows.length && (
                <p className="cx-empty">No money recorded for this period.</p>
              )}
            </div>
            {rows.length > moneyLimit && (
              <div className="cx-pad">
                <button
                  className="cx-btn block"
                  onClick={() => setMoneyLimit((n) => n + 50)}
                >
                  Show more
                </button>
              </div>
            )}
          </section>
          <section className="cx-card cx-pad">
            <h2 className="cx-bt">Income by area</h2>
            <small style={{ color: "var(--muted)" }}>Offerings and dues</small>
            <div className="cx-bars" style={{ marginTop: 12 }}>
              {byArea.map(({ a, v }) => (
                <div key={a.id} className="cx-bar">
                  <b>{a.name}</b>
                  <b className="cx-num">{naira(v)}</b>
                  <div className="tr">
                    <div
                      className="fl"
                      style={{ width: `${Math.round((v / maxA) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </>
    );
  }

  /* Announcements */
  function Announcements() {
    if (phone) return PhoneTell();
    return (
      <>
        <Head label="For Cell and Area Leaders" title="Announcements">
          <button
            className="cx-btn red"
            onClick={() => setSheet({ kind: "announce" })}
          >
            <Icon n="mega" s={20} /> New announcement
          </button>
        </Head>
        <p className="cx-sub" style={{ margin: 0 }}>
          Leaders see the latest announcement at the top of their app. Share it
          on WhatsApp so everyone gets it straight away.
        </p>
        {data!.announcements.map((a, i) => (
          <article
            key={a.id}
            className="cx-card cx-pad"
            style={{
              ["--i" as string]: i,
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div className="cx-row">
              <h2 className="cx-bt" style={{ flex: 1 }}>
                {a.title}
              </h2>
              <small style={{ color: "var(--muted)" }}>
                {shortDate(a.created_at.slice(0, 10))}
              </small>
            </div>
            <p style={{ margin: 0, whiteSpace: "pre-line" }}>{a.body}</p>
            <div
              className="cx-row"
              style={{ flexWrap: "wrap", justifyContent: "space-between" }}
            >
              <small style={{ color: "var(--muted)" }}>
                To:{" "}
                {a.area_id
                  ? (areaOf(a.area_id)?.name || "One area") + " area"
                  : a.cell_id
                    ? cellOf(a.cell_id)?.name || "One cell"
                    : "All leaders"}
              </small>
              <Wa
                text={`*${a.title}*\n${a.body}${SIGN}`}
                label="Share on WhatsApp"
                cls="sm"
              />
            </div>
          </article>
        ))}
        {!data!.announcements.length && (
          <p className="cx-empty">No announcements yet.</p>
        )}
      </>
    );
  }

  /* v4.26 phone: board "Home Cell Coordinator · Tell the leaders". */
  function PhoneTell() {
    const a = data!.announcements[0];
    const sentKey = a ? "hs-ann-sent:" + a.id : "";
    const sent = new Set<string>(annSent[sentKey] || []);
    const to = (data!.roles || [])
      .filter((r) => (r.role === "cell_leader" || r.role === "area_leader") && r.phone)
      .filter((r) => !a || (!a.area_id && !a.cell_id) || (a.cell_id ? r.cell_id === a.cell_id : r.area_id === a.area_id || cellOf(r.cell_id || "")?.area_id === a.area_id))
      .filter((r, i, all) => all.findIndex((x) => x.user_id === r.user_id) === i)
      .sort((x, y) => x.name.localeCompare(y.name));
    const text = a ? `*${a.title}*\n${a.body}${SIGN}` : "";
    const mark = (id: string) => {
      const next = [...new Set([...(annSent[sentKey] || []), id])];
      setAnnSent((m) => ({ ...m, [sentKey]: next }));
      try { localStorage.setItem(sentKey, JSON.stringify(next)); } catch {}
    };
    return (
      <div className="hs">
        <div className="hs-chips" role="tablist" aria-label="What to tell the leaders">
          <button role="tab" aria-selected={tellTab === "ann"} onClick={() => setTellTab("ann")}>Announcement</button>
          <button role="tab" aria-selected={tellTab === "placed"} onClick={() => setTellTab("placed")}>New member placed</button>
          <button role="tab" aria-selected={false} onClick={() => openReports("notsent")}>Report reminder</button>
        </div>
        {tellTab === "placed" ? <TellLeaders /> : (
          <>
            <section className="hs-card">
              <small className="hs-kicker">MESSAGE</small>
              {a ? <><b className="hs-msg-t">{a.title}</b><p className="hs-msg">{a.body}</p></> : <p className="hs-msg hs-muted">No announcement yet.</p>}
              <button type="button" className="hs-link" onClick={() => setSheet({ kind: "announce" })}>{a ? "Write a new message" : "Write a message"}</button>
            </section>
            <p className="hs-hint"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.5" /></svg>WhatsApp opens with the message ready. You press send there, then come back.</p>
            {a && !to.length && <p className="hs-muted">No leaders with a phone number for this message.</p>}
            {a && to.map((r, i) => (
              <div key={r.user_id} className="hs-tellrow">
                <div className="hs-row">
                  <span className={"hs-av t" + (i % 5)}>{initials(r.name)}</span>
                  <span className="hs-tt"><b>{r.name}</b><small>{r.cell_id ? cellOf(r.cell_id)?.name : (areaOf(r.area_id || "")?.name || "") + " Area"}</small></span>
                  {sent.has(r.user_id) && <FollowTag tone="green">SENT</FollowTag>}
                </div>
                {!sent.has(r.user_id) && (
                  <a className="hs-btn wa block hs-send" href={waShare(text, r.phone)} target="_blank" rel="noopener noreferrer" onClick={() => mark(r.user_id)}>
                    <Icon n="wa" s={16} />Send
                  </a>
                )}
              </div>
            ))}
          </>
        )}
      </div>
    );
  }
  /* v4.26 phone: board "Home Cell Coordinator · Photos". */
  function PhonePhotos() {
    const ws = weeks[0] || today;
    const inWeek = (d: string, start: string) => d >= start && d <= addDays(start, 6);
    const lastStart = addDays(ws, -7);
    const groups = cells
      .filter((c) => photoArea === "all" || c.area_id === photoArea)
      .map((c) => {
        const ms = data!.meetings.filter((m) => m.cell_id === c.id && (photoWeek === "this" ? inWeek(m.meeting_date, ws) : photoWeek === "last" ? inWeek(m.meeting_date, lastStart) : true));
        return ms.map((m) => ({ c, m, list: extras.photos.filter((p) => p.url && p.meeting_id === m.id) })).filter((x) => x.list.length);
      })
      .flat()
      .sort((x, y) => y.m.meeting_date.localeCompare(x.m.meeting_date));
    const count = (w: "this" | "last") => extras.photos.filter((p) => { const m = data!.meetings.find((x) => x.id === p.meeting_id); return p.url && m && inWeek(m.meeting_date, w === "this" ? ws : lastStart); }).length;
    const tag = (st: string): [string, "green" | "amber" | "red" | "grey"] => st === "approved" ? ["APPROVED", "green"] : st === "submitted" ? ["WAITING", "amber"] : st === "correction_requested" ? ["SENT BACK", "red"] : ["NOT SENT", "grey"];
    return (
      <div className="hs">
        <div className="hs-chips" role="tablist" aria-label="Which photos">
          <button role="tab" aria-selected={photoWeek === "this"} onClick={() => setPhotoWeek("this")}>This week · {count("this")}</button>
          <button role="tab" aria-selected={photoWeek === "last"} onClick={() => setPhotoWeek("last")}>Last week</button>
          <button role="tab" aria-selected={photoWeek === "all"} onClick={() => setPhotoWeek("all")}>All</button>
          {areas.map((a) => <button key={a.id} role="tab" aria-selected={photoArea === a.id} onClick={() => setPhotoArea(photoArea === a.id ? "all" : a.id)}>{a.name}</button>)}
        </div>
        {!extras.ready && <p className="hs-box amber">Meeting photos start working once migration 036 has been run.</p>}
        {extras.ready && !groups.length && <p className="hs-muted">No photos here yet. Cell Leaders add them with their weekly reports.</p>}
        {groups.map(({ c, m, list }) => {
          const [t, k] = tag(m.status);
          return (
            <section key={m.id} className="hs-card">
              <div className="hs-who"><span className="hs-tt"><b>{c.name}</b><small>{DAYS[new Date(m.meeting_date + "T12:00:00").getDay()].slice(0, 3)} {shortDate(m.meeting_date)} · {list.length} photo{list.length === 1 ? "" : "s"}</small></span><FollowTag tone={k}>{t}</FollowTag></div>
              <div className="hs-thumbs">
                {list.map((p) => (
                  <a key={p.id} href={p.url!} target="_blank" rel="noopener noreferrer"><img src={p.url!} alt={p.caption || c.name + " meeting photo"} loading="lazy" /></a>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    );
  }
  /* v4.26 phone: board "Home Cell Coordinator · Monthly report". */
  function PhoneMonthly(months: string[]) {
    const prev = previousMonth(monthPick);
    const d = monthly.value?.data;
    const stats = (month: string) => {
      if (!d) return null;
      const n = numbersFor(d, cells, month);
      const mids = new Set(d.meetings.filter((m) => m.meeting_date.startsWith(month.slice(0, 7)) && m.status !== "no_meeting").map((m) => m.id));
      const att = d.attendance.filter((x) => mids.has(x.meeting_id) && x.member_id);
      const pc = att.length ? Math.round((100 * att.filter((x) => x.status !== "absent").length) / att.length) : null;
      const none = cells.filter((c) => !d.meetings.some((m) => m.cell_id === c.id && m.meeting_date.startsWith(month.slice(0, 7)))).length;
      return { pc, visitors: n.visitors, offering: n.offering, none };
    };
    const now = stats(monthPick), before = stats(prev);
    const diff = (a: number | null | undefined, b: number | null | undefined, unit = "") => {
      if (a == null || b == null) return null;
      const x = a - b;
      return <FollowTag tone={x >= 0 ? "green" : "red"}>{(x >= 0 ? "+" : "−") + Math.abs(x) + unit} VS {monthLabel(prev).slice(0, 3).toUpperCase()}</FollowTag>;
    };
    const k = (v: number) => (v >= 1000 ? "₦" + Math.round(v / 1000) + "k" : naira(v));
    return (
      <div className="hs">
        <div className="hs-chips" role="tablist" aria-label="Month">
          {[...months].sort().reverse().map((m) => <button key={m} role="tab" aria-selected={m === monthPick} onClick={() => setMonthPick(m)}>{monthLabel(m)}</button>)}
        </div>
        {!monthly.value ? <MonthLoading /> : (
          <>
            <section className="hs-card hs-figs">
              <div><small>Average attendance</small><b>{now?.pc == null ? "—" : now.pc + "%"}</b>{diff(now?.pc, before?.pc, "%")}</div>
              <div><small>Visitors</small><b>{now?.visitors ?? 0}</b>{diff(now?.visitors, before?.visitors)}</div>
              <div><small>Offerings</small><b>{k(now?.offering || 0)}</b>{now && before ? <FollowTag tone={now.offering >= before.offering ? "green" : "red"}>{(now.offering >= before.offering ? "+" : "−") + k(Math.abs(now.offering - before.offering))}</FollowTag> : null}</div>
              <div><small>Cells with no report</small><b>{now?.none ?? 0}</b>{now && now.none > 0 ? <FollowTag tone="red">ACT</FollowTag> : null}</div>
            </section>
            <h2 className="hs-h2">Area reports</h2>
            {areas.map((a, i) => {
              const [label, cls] = reportStatus(a.id, monthPick);
              const r = monthly.value!.extras.areaReports.find((x) => x.area_id === a.id && x.report_month === monthPick);
              const tone = cls === "ok" ? "green" : cls === "warn" ? "amber" : cls === "bad" ? "red" : "grey";
              return (
                <button key={a.id} type="button" className="hs-row" onClick={() => setSheet({ kind: "area", areaId: a.id, month: monthPick })}>
                  <span className={"hs-av t" + (i % 5)}>{initials(a.name)}</span>
                  <span className="hs-tt"><b>{a.name}</b><small>{r ? (areaLeader(a.id)?.name || "Area Leader") + (r.submitted_at ? " · sent " + shortDate(r.submitted_at.slice(0, 10)) : "") : "Not sent yet"}</small></span>
                  <FollowTag tone={tone as "green"}>{label.toUpperCase()}</FollowTag>
                </button>
              );
            })}
          </>
        )}
      </div>
    );
  }
  function Settings() {
    return (
      <>
        <Head label="Your account and defaults" title="Settings" />
        <section className="cx-card cx-list">
          <div className="cx-item static">
            <span className="g">
              <b>Signed in as</b>
              <small>
                {data!.email} · {admin ? "Church Admin" : "Coordinator"}
              </small>
            </span>
          </div>
          <div className="cx-item static">
            <span className="g">
              <b>Default meeting time</b>
              <small>Sundays, 6–7 pm. Change each cell from Home cells.</small>
            </span>
          </div>
          <div className="cx-item static">
            <span className="g">
              <b>Time zone</b>
              <small>Africa/Lagos</small>
            </span>
          </div>
          <div className="cx-item static">
            <span className="g">
              <b>Area reports</b>
              <small>Due by the last day of the following month</small>
            </span>
          </div>
          <div className="cx-item static">
            <span className="g">
              <b>Photos per weekly report</b>
              <small>Up to 3, made smaller on the phone first</small>
            </span>
          </div>
          <button className="cx-item" onClick={toggleTheme}>
            <span className="g">
              <b>Theme</b>
              <small>{dark ? "Dark" : "Light"} · tap to switch</small>
            </span>
            <Icon n={dark ? "sun" : "moon"} />
          </button>
          <a className="cx-item" href="/home-cell?full=1">
            <span className="g">
              <b>Open the classic office</b>
              <small>The previous layout, with every form</small>
            </span>
            <Icon n="next" s={18} />
          </a>
          <a className="cx-item" href="/home-cell/activate">
            <span className="g">
              <b>Change password</b>
            </span>
            <Icon n="next" s={18} />
          </a>
          <button
            className="cx-item"
            onClick={async () => {
              const r = await fetch("/api/auth/logout", { method: "POST" });
              if (r.ok) location.assign(switchUrl("homecell"));
              else setError("Sign-out failed. Please retry.");
            }}
          >
            <span className="g">
              <b>Sign out</b>
            </span>
          </button>
        </section>
      </>
    );
  }

  /* ----- sheets ----- */
  function SheetBody() {
    if (!sheet) return null;
    const close = (
      <button className="cx-btn block" onClick={() => setSheet(null)}>
        Close
      </button>
    );
    if (sheet.kind === "reach") {
      const c = cellOf(sheet.cellId);
      if (!c) return close;
      return <>
        <LeaderReach key={c.id} cell={c} scope={data!.scope} action={sheet.action} message={sheet.message}
          leaders={holders(data!, "cell_leader", r => r.cell_id === c.id)}
          onChangeLeader={manageLeaders ? () => changeLeader(c) : undefined} />
        <button className="cx-btn block" onClick={() => setSheet(sheet.back)}>{sheet.back ? "Back" : "Close"}</button>
      </>;
    }
    if (sheet.kind === "weekly") {
      const c = cellOf(sheet.cellId)!;
      const w = weekView(data!, c, sheet.date);
      const m = w.meeting;
      const st = cellStatus(c, sheet.date);
      const pics = m
        ? extras.photos.filter((p) => p.meeting_id === m.id && p.url)
        : [];
      const canApprove = !!m && !!data!.approvable?.includes(m.id);
      const canReview = !!m && !!data!.reviewable?.includes(m.id);
      const tone = (k: string) => (k === "ok" ? "green" : k === "wait" ? "amber" : k === "back" ? "violet" : k === "none" ? "grey" : "red");
      const names = (list: string[]) => (list.length ? list.join(", ") : "None");
      const nameOf = (a: (typeof w.attendance)[number]) => {
        const ms = data!.memberships.find((x) => x.member_id === a.member_id && x.cell_id === c.id);
        return ms ? personName(ms) : "Member";
      };
      const members = w.attendance.filter((a) => !a.visitor_name?.startsWith("visit:"));
      const bl = bal[c.id];
      return (
        <>
          {phone ? (
            <section className="hcx-cell-hero hcx-review-hero">
              <div className="hcx-cell-bar">
                <button type="button" className="hcx-glass" aria-label="Back" onClick={() => setSheet(null)}><Icon n="back" s={20} /></button>
                <OfficeTheme glass />
              </div>
              <FollowTag tone={tone(st[0])}>{st[0] === "wait" ? "WAITING FOR YOU" : st[1].toUpperCase()}</FollowTag>
              <h2>{c.name}</h2>
              <small className="hcx-review-sub">{leaderOf(c.id)?.name || "Cell Leader"} · {DAYS[new Date(w.date + "T12:00:00").getDay()].slice(0, 3)} {shortDate(w.date)} · {timeRange(c.meeting_start, c.meeting_end)}</small>
              <div className="hcx-cell-figs">
                <div><b>{m && w.attendance.length ? `${came(members)}/${members.length}` : "—"}</b><small>Came</small></div>
                <div><b>{w.visits.length}</b><small>Visitors</small></div>
                <div><b>{pics.length}</b><small>Photos</small></div>
              </div>
            </section>
          ) : (
          <div className="cx-row">
            <div style={{ flex: 1 }}>
              <h2 className="cx-bt" style={{ fontSize: 20 }}>
                {c.name}
              </h2>
              <small style={{ color: "var(--muted)" }}>
                {longDate(w.date)} · {leaderOf(c.id)?.name || "Cell Leader"} ·{" "}
                {areaOf(c.area_id)?.name}
              </small>
            </div>
            <Chip s={st} />
          </div>)}
          {phone && m && w.attendance.length > 0 && (
            <>
              <section className="hcx-card">
                <h3>Who came</h3>
                <div className="hcx-kv"><small>Came · {came(members)}</small><span>{names(members.filter((a) => a.status !== "absent").map(nameOf))}</span></div>
                <div className="hcx-kv"><small>Absent · {members.length - came(members)}</small><span>{names(members.filter((a) => a.status === "absent").map(nameOf))}</span></div>
                <div className="hcx-kv"><small>Visitors · {w.visits.length}</small><span>{names(w.visits.map(visitName))}</span></div>
              </section>
              <section className="hcx-card">
                <h3>Money</h3>
                <div className="hcx-money-line"><span>Offering</span><b>{naira(total(w.money.offering))}</b></div>
                <div className="hcx-money-line"><span>Dues</span><b>{naira(total(w.money.dues))}</b></div>
                <div className="hcx-money-line"><span>Expenses</span><b>{w.money.expense.length ? "− " + naira(total(w.money.expense)) : naira(0)}</b></div>
                {bl && <div className="hcx-money-line total"><span>Cell now holds</span><b>{naira(bl.balance)}</b></div>}
                {bl?.over != null && <FollowTag tone="amber">OVER ₦20,000 · ASK FOR A REMITTANCE</FollowTag>}
              </section>
            </>
          )}
          {["notsent","back","wait"].includes(st[0]) && (() => {
            const review = st[0] === "wait";
            if (!review) return <div className="cx-row" style={{flexWrap:"wrap"}}>
              {contactButtons(c, w.date, st[0])}
            </div>;
            const ids=m && data!.independentReviewers?.[m.id];
            const leader = ids ? data!.roles?.find(r=>r.role==="area_leader" && r.area_id===c.area_id && ids.includes(r.user_id)) : areaLeader(c.area_id);
            if(ids && !leader) return <p className="cx-note">Needs independent review. {canApprove ? "You can review below." : "Ask an independent Church Administrator to review this report under Home Cell → Reports."}</p>;
            return leader?.phone ? <div className="cx-row" style={{flexWrap:"wrap"}}>
              <Wa label="Remind Area Leader" phone={leader.phone}
                text={`Hello ${leader.name}, please review the ${c.name} report for ${longDate(w.date)}. Sign in: ${LOGIN}${SIGN}`} />
              <a className="cx-btn" href={"tel:"+leader.phone}>Call {leader.name}</a>
            </div> : <p className="cx-note">No Area Leader phone saved. Check Leaders &amp; access.</p>;
          })()}
          {data!.assignments.some(a=>a.role==="coordinator") && ["notsent","back","none"].includes(st[0]) &&
            today >= addDays(weekStart(w.date),9) &&
            <form className="cx-card cx-pad" onSubmit={e=>{
              e.preventDefault();
              const reason=String(new FormData(e.currentTarget).get("reason")||"").trim();
              if(reason.length<5){setError("Please give a reason of at least 5 characters.");return}
              void run(async()=>{
                const result=await call("/api/home-cell/workspace",{action:"reopen_week",cell_id:c.id,meeting_date:w.date,reason});
                setSheet(null);
                setNotice(c.name+" · "+shortDate(w.date)+" open until "+new Date(result.expires_at).toLocaleString("en-GB",{timeZone:"Africa/Lagos"})+" Lagos time.");
              });
            }}>
              <label className="cx-field">Why does this week need another 24 hours?
              <input required minLength={5} maxLength={500} name="reason" placeholder="Reason for the activity history" /></label>
              <button className="cx-btn navy" disabled={busy}>Reopen this week for 24 hours</button>
            </form>}
          {phone && m && w.attendance.length > 0 ? (
            <>
              {m.notes && <p className="cx-note"><b>Leader&rsquo;s note:</b> {m.notes}</p>}
              {pics.length > 0 && <Photos list={pics} />}
            </>
          ) : !m || !w.attendance.length ? (
            <p style={{ margin: 0 }}>
              {m?.status === "no_meeting"
                ? "The leader said there was no meeting this week."
                : "No report has been recorded for this week yet."}
              {m?.status === "no_meeting" && m.notes && (
                <>
                  <br />
                  <b>Reason:</b> {m.notes}
                </>
              )}
            </p>
          ) : (
            <>
              <div
                className="cx-kpis"
                style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))" }}
              >
                <div className="cx-card cx-pad">
                  <small>Came</small>
                  <b style={{ display: "block", fontSize: 24 }}>
                    {came(w.attendance)}
                  </b>
                </div>
                <div className="cx-card cx-pad">
                  <small>Absent</small>
                  <b style={{ display: "block", fontSize: 24 }}>
                    {w.attendance.length - came(w.attendance)}
                  </b>
                </div>
                <div className="cx-card cx-pad">
                  <small>Visitors</small>
                  <b style={{ display: "block", fontSize: 24 }}>
                    {w.visits.length}
                  </b>
                </div>
                <div className="cx-card cx-pad">
                  <small>Offering · dues</small>
                  <b style={{ display: "block", fontSize: 18 }}>
                    {naira(total(w.money.offering))} ·{" "}
                    {naira(total(w.money.dues))}
                  </b>
                </div>
              </div>
              {w.visits.length > 0 && (
                <p style={{ margin: 0 }}>
                  <b>Visitors:</b> {w.visits.map(visitName).join(", ")}
                </p>
              )}
              {w.money.expense.length > 0 && (
                <p style={{ margin: 0 }}>
                  <b>Spent:</b>{" "}
                  {w.money.expense
                    .map(
                      (f) =>
                        `${naira(Number(f.amount))} (${f.description || "expense"})`,
                    )
                    .join(", ")}
                </p>
              )}
              <details>
                <summary
                  style={{
                    cursor: "pointer",
                    minHeight: 44,
                    display: "flex",
                    alignItems: "center",
                  }}
                >
                  <b>Who came</b>
                </summary>
                <div className="cx-list">
                  {w.attendance.map((a) => {
                    const ms = data!.memberships.find(
                      (x) => x.member_id === a.member_id && x.cell_id === c.id,
                    );
                    const v = a.visitor_name?.startsWith("visit:")
                      ? data!.visits.find(
                          (x) => x.id === a.visitor_name!.slice(6),
                        )
                      : null;
                    return (
                      <div
                        key={a.id}
                        className="cx-item static"
                        style={{ minHeight: 44 }}
                      >
                        <span className="g">
                          {ms
                            ? personName(ms)
                            : v
                              ? visitName(v) + " (visitor)"
                              : "Member"}
                        </span>
                        <span
                          className={
                            "cx-chip " +
                            (a.status === "absent" ? "bad" : "ok")
                          }
                        >
                          {a.status === "absent" ? "Absent" : "Came"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </details>
              {m.notes && (
                <p className="cx-note">
                  <b>Leader&rsquo;s note:</b> {m.notes}
                </p>
              )}
              {pics.length > 0 && <Photos list={pics} />}
            </>
          )}
          {w.correction && (
            <p className="cx-note">
              <b>Sent back:</b> {w.correction}
            </p>
          )}
          {m && m.status === "submitted" && (
            <div className={phone ? "hcx-decide" : "cx-embed"}>
              {!canApprove && (
                <p className="cx-note">
                  {areaLeader(c.area_id)?.name || "The Area Leader"} approves
                  this report. You can send it back if something is wrong.
                </p>
              )}
              <SendBack
                onSend={(reason) =>
                  run(
                    async () => {
                      await call("/api/home-cell/workspace", {
                        action: "correction",
                        meeting_id: m.id,
                        version: m.version,
                        reason,
                      });
                      setSheet(null);
                    },
                    "Sent back to " +
                      (leaderOf(c.id)?.name || "the Cell Leader"),
                  )
                }
                disabled={!canReview || busy}
              />
              {canApprove && (
                <button
                  className="cx-btn navy block"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await call("/api/home-cell/workspace", {
                        action: "approve",
                        meeting_id: m.id,
                        version: m.version,
                      });
                      setSheet(null);
                    }, c.name + " approved")
                  }
                >
                  <Icon n="check" s={20} /> Approve
                </button>
              )}
            </div>
          )}
          {m && (
            <section className="cx-embed">
              <AuditHistory
                meeting={m.id}
                scope={data!.scope}
                revision={revision}
                onError={setError}
              />
            </section>
          )}
          {close}
        </>
      );
    }
    if (sheet.kind === "area") {
      if (!monthly.value)
        return (
          <>
            <MonthLoading />
            {close}
          </>
        );
      const monthlyData = monthly.value.data,
        monthlyExtras = monthly.value.extras;
      const a = areaOf(sheet.areaId)!;
      const cs = cells.filter((c) => c.area_id === a.id);
      const r = monthlyExtras.areaReports.find(
        (r) => r.area_id === a.id && r.report_month === sheet.month,
      );
      const n = numbersFor(monthlyData, cs, sheet.month);
      const leadsIt = myAreaRoles.has(a.id);
      const l = areaLeader(a.id);
      const note = (h: string, t?: string) => (
        <>
          <h4>{h}</h4>
          <p>
            {t?.trim() ? (
              t
            ) : (
              <span style={{ color: "var(--muted)" }}>Nothing added</span>
            )}
          </p>
        </>
      );
      const monthIds = new Set(
        monthlyData.meetings
          .filter(
            (m) =>
              cs.some((c) => c.id === m.cell_id) &&
              m.meeting_date.startsWith(sheet.month.slice(0, 7)),
          )
          .map((m) => m.id),
      );
      return (
        <>
          <div className="cx-row">
            <div style={{ flex: 1 }}>
              <div className="cx-label">
                {a.name} · {monthLabel(sheet.month)}
              </div>
              <h2 className="cx-bt" style={{ fontSize: 22 }}>
                Area report
              </h2>
              <small style={{ color: "var(--muted)" }}>
                From {l?.name || "the Area Leader"}
                {l?.phone ? " · " + l.phone : ""}
              </small>
            </div>
            <Chip s={reportStatus(a.id, sheet.month)} />
          </div>
          <div
            className="cx-kpis"
            style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))" }}
          >
            <div className="cx-card cx-pad">
              <small>Meetings held</small>
              <b style={{ display: "block", fontSize: 24 }}>
                {n.held}/{n.possible}
              </b>
            </div>
            <div className="cx-card cx-pad">
              <small>People each meeting</small>
              <b style={{ display: "block", fontSize: 24 }}>{n.avg}</b>
            </div>
            <div className="cx-card cx-pad">
              <small>Visitors</small>
              <b style={{ display: "block", fontSize: 24 }}>{n.visitors}</b>
            </div>
            <div className="cx-card cx-pad">
              <small>Offering · dues · spent</small>
              <b style={{ display: "block", fontSize: 16 }}>
                {naira(n.offering)} · {naira(n.dues)} · {naira(n.expense)}
              </b>
            </div>
          </div>
          {r && r.status !== "draft" ? (
            <section className="cx-notes">
              {note("Good news", r.notes.high)}
              {note("Concerns", r.notes.concern)}
              {note("Prayer points", r.notes.prayer)}
              {note("People who need a pastor's visit", r.notes.care)}
            </section>
          ) : (
            <p className="cx-note">
              {l?.name || "The Area Leader"} hasn&rsquo;t sent this report yet.
              It&rsquo;s due by {longDate(reportDue(sheet.month))}.
            </p>
          )}
          <div className="cx-scroll">
            <table className="cx-table">
              <thead>
                <tr>
                  <th>Cell</th>
                  <th className="n">Met</th>
                  <th className="n">People</th>
                  <th className="n">Visitors</th>
                  <th className="n">Offering</th>
                </tr>
              </thead>
              <tbody>
                {cs.map((c) => {
                  const x = numbersFor(monthlyData, [c], sheet.month);
                  return (
                    <tr key={c.id}>
                      <td>
                        <b>{c.name}</b>
                        <div style={{ fontSize: 12, color: "var(--muted)" }}>
                          {leaderOf(c.id)?.name || ""}
                        </div>
                      </td>
                      <td className="n">
                        {x.held}/{x.possible}
                      </td>
                      <td className="n">{x.avg}</td>
                      <td className="n">{x.visitors}</td>
                      <td className="n">{naira(x.offering)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Photos
            list={monthlyExtras.photos.filter(
              (p) => p.url && monthIds.has(p.meeting_id),
            )}
          />
          {r?.status === "correction_requested" && (
            <p className="cx-note">
              <b>Your note:</b> {r.review_reason}
            </p>
          )}
          {r?.status === "submitted" &&
            (leadsIt ? (
              <p className="cx-note">
                You lead this area, so a Church Admin approves this report.
              </p>
            ) : (
              <>
                <SendBack
                  onSend={(reason) =>
                    run(
                      async () => {
                        await call("/api/home-cell/area-reports", {
                          action: "correction",
                          area_id: a.id,
                          report_month: sheet.month,
                          version: r.version,
                          reason,
                        });
                        setSheet(null);
                      },
                      "Sent back to " + (l?.name || "the Area Leader"),
                    )
                  }
                  disabled={busy}
                />
                <button
                  className="cx-btn navy block"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await call("/api/home-cell/area-reports", {
                        action: "approve",
                        area_id: a.id,
                        report_month: sheet.month,
                        version: r.version,
                      });
                      setSheet(null);
                    }, a.name + "'s report approved")
                  }
                >
                  <Icon n="check" s={20} /> Approve report
                </button>
              </>
            ))}
          {r &&
            r.status !== "submitted" &&
            r.status !== "approved" &&
            l?.phone && (
              <Wa
                text={`Hello ${(l.name || "").split(" ")[0]}, a reminder that ${a.name}'s ${monthLabel(sheet.month)} area report is due by ${longDate(reportDue(sheet.month))}. You can send it from the Report tab: ${LOGIN} Thank you!${SIGN}`}
                phone={l.phone}
                label={"Remind " + (l.name || "").split(" ")[0]}
                cls="block"
              />
            )}
          {close}
        </>
      );
    }
    if (sheet.kind === "cell") {
      const c = cellOf(sheet.cellId)!;
      if (phone) return <PhoneCell c={c} />;
      const w = thisWeek(c);
      const vals = weeklyTotals(data!, [c], weeks);
      return (
        <>
          <div className="cx-row">
            <div style={{ flex: 1 }}>
              <h2 className="cx-bt" style={{ fontSize: 20 }}>
                {c.name}
              </h2>
              <small style={{ color: "var(--muted)" }}>
                {areaOf(c.area_id)?.name} ·{" "}
                {leaderOf(c.id)?.name || "Leader not set"}
              </small>
            </div>
            <Chip s={cellStatus(c)} />
          </div>
          <Addr c={c} />
          <div className="cx-row" style={{ flexWrap: "wrap" }}>
            <Directions c={c} />
            {contactButtons(c, w.date, cellStatus(c)[0])}
          </div>
          <div className="cx-card cx-pad">
            <b>People each week</b>
            <div
              className="cx-row"
              style={{
                gap: 6,
                marginTop: 8,
                alignItems: "flex-end",
                height: 90,
              }}
            >
              {vals.map((v, i) => (
                <div
                  key={i}
                  title={`${shortDate(weeks[i])}: ${v}`}
                  style={{
                    flex: 1,
                    height: `${Math.max(6, (v / Math.max(1, ...vals)) * 100)}%`,
                    borderRadius: 999,
                    background: i === 7 ? "var(--chart)" : "var(--chart-soft)",
                  }}
                />
              ))}
            </div>
          </div>
          <button
            className="cx-btn block"
            onClick={() =>
              setSheet({ kind: "weekly", cellId: c.id, date: w.date })
            }
          >
            Open this week&rsquo;s report
          </button>
          {close}
        </>
      );
    }
    if (sheet.kind === "editCell") {
      const c = sheet.cellId ? cellOf(sheet.cellId) : undefined;
      return (
        <EditCellSheet
          key={sheet.cellId || "new"}
          c={c}
          d={c ? extras.directions[c.id] : undefined}
          areas={areas}
          ready={extras.ready}
          busy={busy}
          run={run}
          call={call}
          close={() => setSheet(null)}
          phone={phone}
        />
      );
    }
    if (sheet.kind === "member") {
      const m = data!.memberships.find((x) => x.id === sheet.id) as Membership;
      const last = lastCame(data!, m.member_id, m.cell_id);
      return (
        <>
          <div className="cx-row">
            <span
              className="cx-av"
              style={{ width: 56, height: 56, fontSize: 18 }}
            >
              {initials(personName(m))}
            </span>
            <div style={{ flex: 1 }}>
              <h2 className="cx-bt" style={{ fontSize: 20 }}>
                {personName(m)}
              </h2>
              <small style={{ color: "var(--muted)" }}>
                {cellOf(m.cell_id)?.name} ·{" "}
                {areaOf(cellOf(m.cell_id)?.area_id || "")?.name}
              </small>
            </div>
          </div>
          <div
            className="cx-card cx-list"
            style={{ boxShadow: "none", border: "1px solid var(--line)" }}
          >
            <div className="cx-item static">
              <span className="g">Phone</span>
              <b>{m.care_members?.phone || "Not added"}</b>
            </div>
            <div className="cx-item static">
              <span className="g">Email</span>
              <b style={{ fontSize: 14 }}>
                {m.care_members?.email || "Not added"}
              </b>
            </div>
            <div className="cx-item static">
              <span className="g">Last came</span>
              <b>{last ? longDate(last) : "No attendance yet"}</b>
            </div>
            <div className="cx-item static">
              <span className="g">Member Care status</span>
              <b>{m.care_members?.status || "—"}</b>
            </div>
          </div>
          <MemberRecord membership={m.id} scope={data!.scope} cellName={(id) => cellOf(id)?.name || ""} />
          <div className="cx-row" style={{ flexWrap: "wrap" }}>
            {m.care_members?.phone && (
              <a className="cx-btn" href={"tel:" + m.care_members.phone}>
                <Icon n="phone" s={18} /> Call
              </a>
            )}
            {m.care_members?.phone && (
              <a className="cx-btn wa" href={waShare("Hello " + (m.care_members.other_names || personName(m)) + ",", m.care_members.phone)} target="_blank" rel="noopener noreferrer">
                <Icon n="wa" s={18} /> WhatsApp
              </a>
            )}
            <button
              className="cx-btn"
              onClick={() => setSheet({ kind: "onboard" })}
            >
              <Icon n="swap" s={18} /> Move to another cell
            </button>
          </div>
          {close}
        </>
      );
    }
    if (sheet.kind === "onboard")
      return (
        <>
          <h2 className="cx-bt" style={{ fontSize: 20 }}>
            Add, assign or import members
          </h2>
          <p style={{ margin: 0, color: "var(--muted)" }}>
            Search first so nobody is added twice. Moving someone from another
            cell sends a transfer request.
          </p>
          <div className="cx-embed">
            <MemberOnboarding
              cells={cells}
              scope={data!.scope}
              onSaved={load}
            />
          </div>
          {close}
        </>
      );
    if (sheet.kind === "announce")
      return (
        <AnnounceSheet
          areas={areas}
          busy={busy}
          setBusy={setBusy}
          setError={setError}
          call={call}
          load={load}
          close={() => setSheet(null)}
        />
      );
    if (sheet.kind === "remind") {
      const due = areas.filter(
        (a) =>
          !["submitted", "approved"].includes(
            reportFor(a.id, prevMonth)?.status || "",
          ),
      );
      return (
        <>
          <h2 className="cx-bt" style={{ fontSize: 20 }}>
            Remind Area Leaders
          </h2>
          <p style={{ margin: 0, color: "var(--muted)" }}>
            Each button opens WhatsApp with the message ready. You only press
            Send.
          </p>
          <div className="cx-list">
            {due.map((a) => {
              const l = areaLeader(a.id),
                r = reportFor(a.id, prevMonth);
              const msg =
                r?.status === "correction_requested"
                  ? `Hello ${(l?.name || "").split(" ")[0]}, I sent ${a.name}'s ${monthLabel(prevMonth)} report back with a note: "${r.review_reason}". Please fix it and send again by ${longDate(reportDue(prevMonth))}. Sign in: ${LOGIN}`
                  : `Hello ${(l?.name || "").split(" ")[0]}, a reminder that ${a.name}'s ${monthLabel(prevMonth)} area report is due by ${longDate(reportDue(prevMonth))}. You can send it from the Report tab: ${LOGIN} Thank you!`;
              return (
                <div key={a.id} className="cx-item static">
                  <span className="cx-av">{initials(l?.name || a.name)}</span>
                  <span className="g">
                    <b>{l?.name || "No Area Leader"}</b>
                    <small>
                      {a.name} · {reportStatus(a.id, prevMonth)[0]}
                    </small>
                  </span>
                  {l?.phone ? (
                    <Wa
                      text={msg + SIGN}
                      phone={l.phone}
                      label="Remind"
                      cls="sm"
                    />
                  ) : (
                    <small style={{ color: "var(--muted)" }}>
                      No phone saved
                    </small>
                  )}
                </div>
              );
            })}
            {!due.length && (
              <p className="cx-empty">
                Every Area Leader has sent this report.
              </p>
            )}
          </div>
          {close}
        </>
      );
    }
    if (sheet.kind === "notify") {
      const items =
        quiet.length > 3
          ? [
              ...needs.filter((x) => x.k !== "quiet"),
              ...quiet.map((c) => ({
                k: c.id,
                t: `${c.name} has no report for 2 weeks`,
                s: areaOf(c.area_id)?.name || "",
                on: () => setSheet({ kind: "cell", cellId: c.id }),
              })),
            ]
          : needs;
      return (
        <>
          <h2 className="cx-bt" style={{ fontSize: 20 }}>
            Needs you
          </h2>
          <div className="cx-list">
            {items.map((x) => (
              <button key={x.k} className="cx-item" onClick={x.on}>
                <span className="g">
                  <b>{x.t}</b>
                  <small>{x.s}</small>
                </span>
                <Icon n="next" s={18} />
              </button>
            ))}
            {!items.length && (
              <p className="cx-empty">Nothing needs you right now.</p>
            )}
          </div>
          <button className="cx-btn block" onClick={() => go("people")}>
            Check moves between cells
          </button>
          {close}
        </>
      );
    }
    if (sheet.kind === "new") {
      const opts: [string, string, string, () => void][] = [
        [
          "mega",
          "Post an announcement",
          "To all leaders or one area",
          () => setSheet({ kind: "announce" }),
        ],
        [
          "cells",
          "Add a home cell",
          "With address and directions",
          () => setSheet({ kind: "editCell" }),
        ],
        [
          "people",
          "Add, assign or import members",
          "One at a time or from a CSV",
          () => setSheet({ kind: "onboard" }),
        ],
        ["shield", "Add a leader", "Give someone access", () => go("leaders")],
      ];
      if (admin)
        opts.push(
          [
            "check",
            "Take attendance",
            "For a cell's meeting",
            () => go("attendance"),
          ],
          [
            "money",
            "Record money",
            "Offering, dues or expense",
            () => go("finances"),
          ],
          [
            "people",
            "Register a visitor",
            "Someone new came",
            () => go("visitors"),
          ],
        );
      return (
        <>
          <h2 className="cx-bt" style={{ fontSize: 20 }}>
            What do you want to add?
          </h2>
          <div className="cx-list">
            {opts.map(([ic, t, s, on]) => (
              <button key={t} className="cx-item" onClick={on}>
                <Icon n={ic} />
                <span className="g">
                  <b>{t}</b>
                  <small>{s}</small>
                </span>
                <Icon n="next" s={18} />
              </button>
            ))}
          </div>
          {close}
        </>
      );
    }
    if (sheet.kind === "more")
      return (
        <>
          <h2 className="cx-bt" style={{ fontSize: 20 }}>
            More
          </h2>
          <div className="cx-list">
            {nav.flatMap((g) => g.items)
              .filter(
                ([v]) => !["home", "reports", "cells", "people", "data-review"].includes(v),
              )
              .map(([v, t, ic]) => (
                <button key={v} className="cx-item" onClick={() => go(v)}>
                  <Icon n={ic} />
                  <span className="g">
                    <b>{t}</b>
                  </span>
                  <Icon n="next" s={18} />
                </button>
              ))}
          </div>
          {close}
        </>
      );
    if (sheet.kind === "install")
      return (
        <>
          <h2 className="cx-bt" style={{ fontSize: 20 }}>
            Add to your home screen
          </h2>
          <ol
            style={{
              margin: 0,
              paddingLeft: 20,
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <li>
              Open Home Cell Office in <b>Chrome</b> on your phone.
            </li>
            <li>
              Tap the <b>⋮</b> menu at the top right.
            </li>
            <li>
              Tap <b>Add to Home screen</b>, then <b>Add</b>.
            </li>
          </ol>
          <p style={{ margin: 0, color: "var(--muted)", fontSize: 14 }}>
            On an iPhone, use Safari: tap Share, then Add to Home Screen.
          </p>
          <button className="cx-btn navy block" onClick={() => setSheet(null)}>
            Got it
          </button>
        </>
      );
    return null;
  }

  /* ----- search ----- */
  const s = q.trim().toLowerCase();
  const results =
    s.length < 2
      ? []
      : [
          ...cells
            .filter((c) =>
              [c.name, c.address, extras.directions[c.id]?.landmark]
                .join(" ")
                .toLowerCase()
                .includes(s),
            )
            .slice(0, 4)
            .map((c) => ({
              k: "c" + c.id,
              icon: "cells",
              t: c.name,
              sub: "Home cell · " + (areaOf(c.area_id)?.name || ""),
              on: () => setSheet({ kind: "cell", cellId: c.id }),
            })),
          ...(data.roles || [])
            .filter((r) => r.name.toLowerCase().includes(s))
            .slice(0, 4)
            .map((r) => ({
              k: "r" + r.user_id + r.role + r.cell_id + r.area_id,
              icon: "shield",
              t: r.name,
              sub:
                r.role === "area_leader"
                  ? "Area Leader · " + (areaOf(r.area_id || "")?.name || "")
                  : r.role === "cell_leader"
                    ? "Cell Leader · " + (cellOf(r.cell_id || "")?.name || "")
                    : "Coordinator",
              on: () => go("leaders"),
            })),
          ...data.memberships
            .filter((m) =>
              [personName(m), m.care_members?.phone]
                .join(" ")
                .toLowerCase()
                .includes(s),
            )
            .slice(0, 5)
            .map((m) => ({
              k: "m" + m.id,
              icon: "people",
              t: personName(m),
              sub: "Member · " + (cellOf(m.cell_id)?.name || ""),
              on: () => setSheet({ kind: "member", id: m.id }),
            })),
        ];

  // New members to place: only church-wide scope (Coordinator / Church Admin); the server enforces it too.
  const nav = NAV.filter((g) => g.group !== "Record" || admin).map((g) => ({
    ...g,
    items: g.items.filter(([v]) => {
      if (v === "data-review") return canReviewImports;
      if (v === "placing") return data.scope === "all";
      return true;
    }),
  }));
  let body: React.ReactNode;
  const recordTitles: Record<string, [string, string]> = {
    attendance: ["Take attendance", "Start a cell's meeting, then mark who came"],
    finances: ["Record money", "Offering, dues and expenses for a meeting"],
    visitors: ["Register a visitor", "Someone new came to a home cell"],
  };
  if (RECORD.includes(view))
    body = (
      <>
        <Head label={recordTitles[view][1]} title={recordTitles[view][0]} />
        {!admin && (
          <p className="cx-note">
            Cell Leaders record their meetings. Area Leaders can help from Cells in their own dashboard.
          </p>
        )}
        <section className="cx-embed cx-classic">
          <HomeCellWorkspace
            section={view as "attendance" | "finances" | "visitors"}
            embedded
            dark={dark}
          />
        </section>
      </>
    );
  else if (view === "home")
    body = (
      <>
        {Overview()}
      </>
    );
  else if (view === "balances")
    body = (
      <>
        <Head label="Running balance, remittances and expense approval" title="Balances & remittances" />
        <section className="cx-embed">
          <CellMoney cells={cells} coordinator={data?.scope === "all"} phone={phone} />
        </section>
      </>
    );
  else if (view === "reports") body = Reports();
  else if (view === "cells") body = Cells();
  else if (view === "people") body = People();
  else if (view === "data-review")
    body = canReviewImports ? (
      <ImportReview
        icon={n => <Icon n={n} s={22} />}
        roster={data.memberships}
        onChange={load}
        onProgress={coordinator ? () => {
          setPeopleTab("verification");
          go("people");
        } : undefined}
      />
    ) : (
      <p role="alert">Sign in with a Church Admin or Home Cell Coordinator password to open Data review.</p>
    );
  else if (view === "money") body = Money();
  else if (view === "announce") body = Announcements();
  else if (view === "photos" && phone) body = PhonePhotos();
  else if (view === "photos")
    body = (
      <>
        <Head label="Sent with weekly reports" title="Meeting photos" />
        {!extras.ready && (
          <p className="cx-note">
            Meeting photos start working once migration 036 has been run.
          </p>
        )}
        {areas.map((a) => {
          const list = photosFor(
            cells.filter((c) => c.area_id === a.id).map((c) => c.id),
          );
          return list.length ? (
            <section key={a.id}>
              <h2 className="cx-bt" style={{ marginBottom: 10 }}>
                {a.name}
              </h2>
              <Photos list={list} />
            </section>
          ) : null;
        })}
        {!photosFor(cells.map((c) => c.id)).length && extras.ready && (
          <p className="cx-empty">
            No photos yet. Cell Leaders add them with their weekly reports.
          </p>
        )}
      </>
    );
  else if (view === "placing")
    body = (
      <>
        <Head label="Official joinings · Church Office and Follow Through" title="New members to place" />
        <section className="cx-embed">
          {!phone && <button className="cx-btn" onClick={()=>setSheet({kind:"onboard"})}>Find, add or import members</button>}
          <AssignmentQueue onChanged={load} phone={phone} />
        </section>
      </>
    );
  else if (view === "sheets")
    body = (
      <>
        <Head label="Home Cell meetings and church services" title="Attendance sheets" />
        <section className="cx-embed">
          <AttendanceReports areas={areas} cells={cells} phone={phone} />
        </section>
      </>
    );
  else if (view === "services")
    body = (
      <>
        <Head label="Sunday, midweek, training and evangelism" title="Church services" />
        <section className="cx-embed">
          <CoordinatorServices cells={cells} dark={dark} phone={phone} />
        </section>
      </>
    );
  else if (view === "leaders")
    body = (
      <>
        <Head label="People, roles and sign-in" title="Leaders & access" />
        <section className="cx-embed">
          <LeadershipAccounts key={handover?.id || "all"} target={handover} onDone={() => go("cells")} phone={phone && !handover} />
        </section>
      </>
    );
  else if (view === "performance")
    body = (
      <>
        <Head label="Rank cells, see each cell's scorecard and share the month's awards" title="Cell performance" />
        <section className="cx-embed">
          <Performance
            leaderOf={(cellId) => {
              const r = (data.roles || []).find((x) => x.role === "cell_leader" && x.cell_id === cellId);
              return r ? { name: r.name || "Cell Leader", phone: r.phone || "" } : null;
            }}
          />
        </section>
      </>
    );
  else if (view === "area-visits")
    body = (
      <>
        <Head label="Cell visits and new members, month by month" title="Area Leader reports" />
        <section className="cx-embed">
          <AreaReportsView
            leaderName={(areaId) => {
              const r = (data.roles || []).find((x) => x.role === "area_leader" && x.area_id === areaId);
              return r ? { name: r.name || "Area Leader", userId: r.user_id, phone: r.phone || "" } : null;
            }}
          />
        </section>
      </>
    );
  else if (view === "activity")
    body = (
      <>
        <Head label="Who changed what, and when" title="Activity history" />
        <section className="cx-embed">
          <AuditHistory
            scope={data.scope}
            revision={revision}
            onError={setError}
          />
        </section>
      </>
    );
  else body = Settings();

  const current: View = view;
  async function signOut() {
    const r = await fetch("/api/auth/logout", { method: "POST" });
    if (r.ok) location.assign(switchUrl("homecell"));
    else setError("Sign-out failed. Please retry.");
  }
  const myRoleName = (data.roles || []).find((r) => r.user_id === data.userId)?.name || "";
  const phoneName = (myRoleName && !myRoleName.includes("@") ? myRoleName : greetingName(myRoleName, data.email)) || "Coordinator";
  const waitingNow = cells.filter((c) => cellStatus(c)[0] === "wait").length;
  const dock = (
    <FollowDock
      label="Home Cell Office menu"
      className="hcx-dock"
      name={phoneName}
      role={admin ? "Church Admin · Home Cells" : "Home Cell Coordinator"}
      onSignOut={() => void signOut()}
      onSwitch={() => void signOut()}
      disabled={busy}
      tabs={[
        { key: "home", icon: "home", label: "This week", on: current === "home", onClick: () => go("home") },
        { key: "reports", icon: "card", label: "Reports", on: current === "reports", badge: waitingNow || badge("reports"), onClick: () => go("reports") },
        { key: "cells", icon: "grid", label: "Cells", on: current === "cells", onClick: () => go("cells") },
      ]}
      actions={[
        { key: "review", tone: "t-violet", icon: "check", label: <>Review<br />reports</>, onClick: () => openReports(waitingNow ? "wait" : "all") },
        ...(data.scope === "all" ? [{ key: "place", tone: "t-green", icon: "people", label: <>Place a new<br />member</>, onClick: () => go("placing") }] : []),
        { key: "services", tone: "t-amber", icon: "cal", label: <>Church<br />services</>, onClick: () => go("services") },
        { key: "remit", tone: "t-grey", icon: "card", label: <>Record a<br />remittance</>, onClick: () => go("balances") },
        { key: "tell", tone: "t-pink", icon: "wa", label: <>Tell the<br />leaders</>, onClick: () => go("announce") },
        ...(canReviewImports
          ? [{ key: "import", tone: "t-blue", icon: "upload", label: <>Import<br />members</>, onClick: () => go("data-review") }]
          : [{ key: "add", tone: "t-blue", icon: "upload", label: <>Add or import<br />members</>, onClick: () => setSheet({ kind: "onboard" }) }]),
      ]}
      groups={[
        { title: "This week", items: [
          { key: "reports", tone: "t-violet", icon: "card", label: "Reports", badge: waitingNow || undefined, on: current === "reports", onClick: () => go("reports") },
          ...(data.scope === "all" ? [{ key: "placing", tone: "t-amber", icon: "people", label: "New members to place", badge: placing || undefined, on: current === "placing", onClick: () => go("placing") }] : []),
          { key: "services", tone: "t-green", icon: "check", label: "Church services", on: current === "services", onClick: () => go("services") },
          { key: "announce", tone: "t-pink", icon: "wa", label: "Tell the leaders", on: current === "announce", onClick: () => go("announce") },
        ] },
        { title: "Cells", items: [
          { key: "cells", tone: "t-blue", icon: "grid", label: "Cells and areas", on: current === "cells", onClick: () => go("cells") },
          { key: "balances", tone: "t-amber", icon: "card", label: "Balances and remittances", on: current === "balances", onClick: () => go("balances") },
          { key: "leaders", tone: "t-violet", icon: "lock", label: "Leaders and PINs", on: current === "leaders", onClick: () => go("leaders") },
          { key: "people", tone: "t-green", icon: "people", label: "People", on: current === "people", onClick: () => go("people") },
          ...(canReviewImports ? [{ key: "data-review", tone: "t-grey", icon: "upload", label: "Data review", on: current === "data-review", onClick: () => go("data-review") }] : []),
        ] },
        { title: "Reports", items: [
          { key: "sheets", tone: "t-blue", icon: "chart", label: "Attendance sheets", on: current === "sheets", onClick: () => go("sheets") },
          { key: "money", tone: "t-green", icon: "chart", label: "Money", on: current === "money", onClick: () => go("money") },
          { key: "photos", tone: "t-pink", icon: "cal", label: "Photos", on: current === "photos", onClick: () => go("photos") },
          { key: "performance", tone: "t-violet", icon: "chart", label: "Cell performance", on: current === "performance", onClick: () => go("performance") },
          { key: "area-visits", tone: "t-pink", icon: "chart", label: "Area Leader reports", on: current === "area-visits", onClick: () => go("area-visits") },
          { key: "activity", tone: "t-grey", icon: "history", label: "Activity", on: current === "activity", onClick: () => go("activity") },
        ] },
        { title: "Account", items: [
          { key: "settings", tone: "t-grey", icon: "more", label: "Settings", on: current === "settings", onClick: () => go("settings") },
          { key: "office", tone: "t-blue", icon: "arrow", label: "Church Office", ext: true, onClick: () => location.assign("/overview") },
        ] },
      ]}
    />
  );
  const searchBox = phone && searching && (
    <div className="hcx-search" role="search">
      <div className="cx-search">
        <Icon n="search" s={20} />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people, cells or leaders" aria-label="Search people, cells or leaders" autoComplete="off" />
        <button type="button" className="hcx-round" aria-label="Close search" onClick={() => { setQ(""); setSearching(false); }}><Icon n="x" s={18} /></button>
      </div>
      <div className="hcx-results">
        {results.map((r) => (
          <button key={r.k} className="cx-item" onClick={() => { setQ(""); setSearching(false); r.on(); }}>
            <Icon n={r.icon} s={20} />
            <span className="g"><b>{r.t}</b><small>{r.sub}</small></span>
          </button>
        ))}
        {s.length >= 2 && !results.length && <p className="cx-empty">Nothing found.</p>}
      </div>
    </div>
  );
  const inMore = !["home", "reports", "cells", "people"].includes(current);
  return (
    <div className={"cx-app" + (dark ? " cx-dark" : "") + (phone ? " ft-cx" : "") + (phone && sheet?.kind === "cell" ? " hcx-cellopen" : "")}>
      {searchBox}
      <div className="cx-shell">
        <aside className="cx-side" aria-label="Home Cell Office menu">
          <div className="cx-brand">
            <img src="/assets/image-7d4e31b34082.png" alt="" />
            <span>
              <b>Home Cell Office</b>
              <small>Vine Branch Church</small>
            </span>
          </div>
          {nav.map((g) => (
            <div key={g.group}>
              <div className="cx-group">{g.group}</div>
              {g.items.map(([v, t, ic]) => (
                <button
                  key={v}
                  className="cx-nav"
                  aria-current={current === v ? "page" : undefined}
                  onClick={() => go(v)}
                >
                  <Icon n={ic} /> {t}
                  {badge(v) ? (
                    <span className="cx-badge">{badge(v)}</span>
                  ) : null}
                </button>
              ))}
            </div>
          ))}
          <div className="cx-promo">
            <b>Use it like an app</b>
            <small>
              Put Home Cell Office on your phone&rsquo;s home screen.
            </small>
            <button onClick={() => setSheet({ kind: "install" })}>
              Show me how
            </button>
          </div>
          <a className="cx-nav cx-back" href="/overview">
            <Icon n="back" /> Member Care
          </a>
        </aside>
        <main className="cx-main">
          {!phone && <div className="cx-topbar">
            <div className="cx-crumb cx-hide-md">
              <span>Home Cell Office</span>
              <span aria-hidden="true">/</span>
              <b>{nav.flatMap((g) => g.items).find(([v]) => v === current)?.[1] || "Overview"}</b>
            </div>
            <div className="cx-search">
              <Icon n="search" s={20} />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search people, cells or leaders"
                aria-label="Search people, cells or leaders"
                autoComplete="off"
              />
              {results.length > 0 && (
                <div className="cx-results" role="listbox">
                  {results.map((r) => (
                    <button
                      key={r.k}
                      className="cx-item"
                      onClick={() => {
                        setQ("");
                        r.on();
                      }}
                    >
                      <Icon n={r.icon} s={20} />
                      <span className="g">
                        <b>{r.t}</b>
                        <small>{r.sub}</small>
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {s.length >= 2 && !results.length && (
                <div className="cx-results">
                  <p className="cx-empty">Nothing found.</p>
                </div>
              )}
            </div>
            <button
              className="cx-iconbtn"
              onClick={() => setSheet({ kind: "notify" })}
              aria-label="Things that need you"
            >
              <Icon n="bell" s={20} />
              {waitingAreas.length > 0 && <span className="cx-dot" />}
            </button>
            <button
              className="cx-iconbtn"
              onClick={toggleTheme}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
            >
              <Icon n={dark ? "sun" : "moon"} s={20} />
            </button>
            <button
              className="cx-profile cx-hide-sm"
              onClick={() => go("settings")}
            >
              <span className="cx-av">
                {initials(data.email.replace(/@.*/, "") || "Co")}
              </span>
              <span>
                <b>{admin ? "Church Admin" : "Coordinator"}</b>
                <small>{data.email}</small>
              </span>
            </button>
          </div>}
          {phone && current !== "home" && (() => {
            const label = NAV.flatMap((g) => g.items).find(([v]) => v === current)?.[1] || "Settings";
            const find = ["cells", "people"].includes(current) || (current === "reports" && reportTab === "weekly");
            const title = current === "reports" && reportTab === "monthly" ? "Monthly report" : current === "announce" ? "Tell the leaders" : SHORT[label] || label;
            const back = current === "reports" && reportTab === "monthly" ? () => setReportTab("weekly") : () => go("home");
            const right = find ? <span className="hcx-acts"><button type="button" className="op-round" aria-label="Search people, cells or leaders" onClick={() => setSearching(true)}><Icon n="search" s={20} /></button><OfficeTheme /></span>
              : current === "placing" ? <span className="hcx-acts"><button type="button" className="hs-plus" aria-label="Find, add or import members" onClick={() => setSheet({ kind: "onboard" })}><Icon n="plus" s={22} /></button><OfficeTheme /></span>
              : ["sheets", "leaders"].includes(current) ? <span className="hcx-acts"><span id="hs-bar-slot" className="hs-slot" /><OfficeTheme /></span>
              : undefined;
            return <FollowBar title={title} backLabel={current === "reports" && reportTab === "monthly" ? "Reports" : "This week"} onBack={back} right={right} />;
          })()}
          {error && (
            <p className="cx-alert" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="cx-note" role="status">
              {notice}
            </p>
          )}
          {body}
        </main>
      </div>
      {phone ? dock : <MobileDock className="care-dock-office" label="Home Cell Office menu" items={[
        {key:"home",label:"Overview",icon:"home",active:current==="home",onSelect:()=>go("home")},
        {key:"reports",label:"Reports",icon:"history",active:current==="reports",badge:badge("reports"),onSelect:()=>go("reports")},
        {key:"cells",label:"Cells",icon:"cells",active:current==="cells",onSelect:()=>go("cells")},
        {key:"people",label:"People",icon:"people",active:current==="people",onSelect:()=>go("people")},
      ]} actions={[
        {key:"attendance",label:"Record attendance",icon:"people",onSelect:()=>go("attendance")},
        {key:"finances",label:"Record money",icon:"history",onSelect:()=>go("finances")},
        {key:"visitors",label:"Record visitors",icon:"people",onSelect:()=>go("visitors")},
        ...(canReviewImports ? [{key:"data-review",label:"Data review",icon:"book",onSelect:()=>go("data-review")}] : []),
        {key:"more",label:"More tools & account",icon:"more",onSelect:()=>setSheet({kind:"more"})},
      ]}/>}

      {sheet && (
        <div
          className="cx-scrim"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheet(null);
          }}
        >
          <div
            className={"cx-sheet" + (phone && (sheet.kind === "cell" || sheet.kind === "weekly") ? " hcx-full" : "")}
            role="dialog"
            aria-modal="true"
            onKeyDown={(e) => {
              if (e.key === "Escape") setSheet(null);
            }}
          >
            {error && (
              <p className="cx-alert" role="alert">
                {error}
              </p>
            )}
            {SheetBody()}
          </div>
        </div>
      )}
    </div>
  );
}

type Area = { id: string; name: string };
type Caller = (
  url: string,
  body: Record<string, unknown>,
) => Promise<{ id?: string } | null | undefined>;
function EditCellSheet({
  c,
  d,
  areas,
  ready,
  busy,
  run,
  call,
  close,
  phone = false,
}: {
  phone?: boolean;
  c?: Cell;
  d?: { landmark: string | null; map_url: string | null };
  areas: Area[];
  ready: boolean;
  busy: boolean;
  run: (fn: () => Promise<void>, done?: string) => Promise<void>;
  call: Caller;
  close: () => void;
}) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [f, setF] = useState({
    name: c?.name || "",
    area_id: c?.area_id || areas[0]?.id || "",
    address: c?.address || "",
    landmark: d?.landmark || "",
    map_url: d?.map_url || "",
    meeting_day: String(c?.meeting_day ?? 0),
    meeting_start: (c?.meeting_start || "18:00").slice(0, 5),
    meeting_end: (c?.meeting_end || "19:00").slice(0, 5),
  });
  const set =
    (k: keyof typeof f) =>
    (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >,
    ) =>
      setF((x) => ({ ...x, [k]: e.target.value }));
  const save = () =>
          run(
            async () => {
              if (!c) {
                await call("/api/home-cell/cells", {
                  request_id: requestId,
                  area_id: f.area_id,
                  name: f.name.trim(),
                  address: f.address.trim(),
                  landmark: f.landmark.trim(),
                  map_url: f.map_url.trim(),
                });
                close();
                return;
              }
              const saved = await call("/api/home-cell/workspace", {
                action: "cell",
                cell_id: c.id,
                name: f.name.trim(),
                address: f.address.trim(),
                meeting_day: Number(f.meeting_day),
                meeting_start: f.meeting_start,
                meeting_end: f.meeting_end,
              });
              const id = c?.id || saved?.id;
              if (
                ready &&
                id &&
                (f.landmark !== (d?.landmark || "") ||
                  f.map_url !== (d?.map_url || "") ||
                  !c)
              )
                await call("/api/home-cell/directions", {
                  cell_id: id,
                  address: f.address,
                  landmark: f.landmark,
                  map_url: f.map_url,
                });
              close();
            },
            c ? "Changes saved" : f.name.trim() + " added",
          );
  const [locating, setLocating] = useState("");
  const here = () => {
    if (!navigator.geolocation) return setLocating("This phone can't share its location.");
    setLocating("Finding where you are…");
    navigator.geolocation.getCurrentPosition(
      (p) => { setF((x) => ({ ...x, map_url: `https://www.google.com/maps?q=${p.coords.latitude.toFixed(6)},${p.coords.longitude.toFixed(6)}` })); setLocating("Location added. Check the map link before saving."); },
      () => setLocating("Couldn't get your location. Allow location for this site, or paste a Maps link."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };
  if (phone)
    return (
      <div className="hs hs-edit">
        <h2 className="hs-sheet-t">{c ? "Edit cell" : "Add a home cell"}</h2>
        <label className="hs-label">Cell name<input className="hs-input" value={f.name} onChange={set("name")} maxLength={120} /></label>
        <div className="hs-label" id="hs-area-l">Area</div>
        <div className="hs-chips wrap" role="radiogroup" aria-labelledby="hs-area-l">
          {areas.map((a) => <button key={a.id} type="button" role="radio" aria-checked={f.area_id === a.id} disabled={!!c && f.area_id !== a.id} onClick={() => setF((x) => ({ ...x, area_id: a.id }))}>{a.name}</button>)}
        </div>
        {c && <p className="hs-small">To move a cell to another area, ask a Church Admin.</p>}
        <label className="hs-label">Street address<input className="hs-input" value={f.address} onChange={set("address")} maxLength={600} /></label>
        {ready && (
          <>
            <label className="hs-label">How to find it<small>A landmark people know, the colour of the gate</small><textarea className="hs-input" value={f.landmark} onChange={set("landmark")} maxLength={600} /></label>
            <button type="button" className="hs-btn soft block" onClick={here}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 21s7-6.1 7-12a7 7 0 1 0-14 0c0 5.9 7 12 7 12z" /><circle cx="12" cy="9" r="2.5" /></svg>Use where I am now</button>
            {locating && <p className="hs-small" role="status">{locating}</p>}
            <label className="hs-label">Google Maps link (optional)<small>Paste it from Maps → Share</small><input className="hs-input" value={f.map_url} onChange={set("map_url")} maxLength={500} placeholder="https://maps.app.goo.gl/…" inputMode="url" /></label>
          </>
        )}
        {c && (
          <>
            <div className="hs-label" id="hs-day-l">Meeting day</div>
            <div className="hs-days" role="radiogroup" aria-labelledby="hs-day-l">
              {[1, 2, 3, 4, 5, 6, 0].map((i) => <button key={i} type="button" role="radio" aria-checked={f.meeting_day === String(i)} onClick={() => setF((x) => ({ ...x, meeting_day: String(i) }))}>{DAYS[i].slice(0, 3)}</button>)}
            </div>
            <div className="hs-two">
              <label className="hs-label">Starts<input className="hs-input" type="time" value={f.meeting_start} onChange={set("meeting_start")} /></label>
              <label className="hs-label">Ends<input className="hs-input" type="time" value={f.meeting_end} onChange={set("meeting_end")} /></label>
            </div>
          </>
        )}
        <button type="button" className="hs-btn primary block hs-glow" disabled={busy || !f.name.trim()} onClick={save}>{c ? "Save cell" : "Add home cell"}</button>
        <button type="button" className="hs-btn ghost block" onClick={close}>Cancel</button>
      </div>
    );
  return (
    <>
      <h2 className="cx-bt" style={{ fontSize: 20 }}>
        {c ? "Edit " + c.name : "Add a home cell"}
      </h2>
      <label className="cx-field">
        Name
        <input
          className="cx-input"
          value={f.name}
          onChange={set("name")}
          maxLength={120}
        />
      </label>
      {!c && (
        <label className="cx-field">
          Area
          <select
            className="cx-input"
            value={f.area_id}
            onChange={set("area_id")}
          >
            {areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="cx-field">
        Street address
        <input
          className="cx-input"
          value={f.address}
          onChange={set("address")}
          maxLength={600}
        />
      </label>
      {ready && (
        <>
          <label className="cx-field">
            How to find it <i>A landmark people know, the colour of the gate</i>
            <textarea
              className="cx-input"
              value={f.landmark}
              onChange={set("landmark")}
              maxLength={600}
            />
          </label>
          <label className="cx-field">
            Google Maps link{" "}
            <i>
              Optional. In Google Maps, drop a pin, tap Share, then Copy link.
            </i>
            <input
              className="cx-input"
              value={f.map_url}
              onChange={set("map_url")}
              maxLength={500}
              placeholder="https://maps.app.goo.gl/…"
              inputMode="url"
            />
          </label>
        </>
      )}
      {c && (
        <div className="cx-row" style={{ flexWrap: "wrap" }}>
          <label className="cx-field" style={{ flex: 1 }}>
            Day
            <select
              className="cx-input"
              value={f.meeting_day}
              onChange={set("meeting_day")}
            >
              {DAYS.map((d2, i) => (
                <option key={d2} value={i}>
                  {d2}
                </option>
              ))}
            </select>
          </label>
          <label className="cx-field" style={{ flex: 1 }}>
            Starts
            <input
              className="cx-input"
              type="time"
              value={f.meeting_start}
              onChange={set("meeting_start")}
            />
          </label>
          <label className="cx-field" style={{ flex: 1 }}>
            Ends
            <input
              className="cx-input"
              type="time"
              value={f.meeting_end}
              onChange={set("meeting_end")}
            />
          </label>
        </div>
      )}
      <button
        className="cx-btn navy block"
        disabled={busy || !f.name.trim()}
        onClick={save}
      >
        {c ? "Save changes" : "Add home cell"}
      </button>
      <button className="cx-btn block" onClick={close}>
        Cancel
      </button>
    </>
  );
}

function AnnounceSheet({
  areas,
  busy,
  setBusy,
  setError,
  call,
  load,
  close,
}: {
  areas: Area[];
  busy: boolean;
  setBusy: (b: boolean) => void;
  setError: (m: string) => void;
  call: Caller;
  load: () => Promise<void>;
  close: () => void;
}) {
  const [t, setT] = useState(""),
    [b, setB] = useState(""),
    [to, setTo] = useState(""),
    [posted, setPosted] = useState(false);
  if (posted)
    return (
      <>
        <h2 className="cx-bt" style={{ fontSize: 22, textAlign: "center" }}>
          Posted in the app
        </h2>
        <p style={{ margin: 0, textAlign: "center", color: "var(--muted)" }}>
          Leaders see it when they open Home Cell. Share it on WhatsApp so
          everyone gets it now.
        </p>
        <WaTop
          text={`*${t}*\n${b}${SIGN}`}
          label="Share on WhatsApp"
          cls="block"
        />
        <button className="cx-btn block" onClick={close}>
          Not now
        </button>
      </>
    );
  return (
    <>
      <h2 className="cx-bt" style={{ fontSize: 20 }}>
        New announcement
      </h2>
      <label className="cx-field">
        Title
        <input
          className="cx-input"
          value={t}
          onChange={(e) => setT(e.target.value)}
          maxLength={200}
          placeholder="e.g. Leaders' meeting on Saturday"
        />
      </label>
      <label className="cx-field">
        Message
        <textarea
          className="cx-input"
          value={b}
          onChange={(e) => setB(e.target.value)}
          maxLength={4000}
        />
      </label>
      <label className="cx-field">
        Who should see it?
        <select
          className="cx-input"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        >
          <option value="">All leaders</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} area
            </option>
          ))}
        </select>
      </label>
      <button
        className="cx-btn red block"
        disabled={busy || !t.trim() || !b.trim()}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await call("/api/home-cell/workspace", {
              action: "announcement",
              title: t.trim(),
              body: b.trim(),
              ...(to ? { area_id: to } : {}),
            });
            setPosted(true);
            void load();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Couldn't post.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Icon n="send" s={20} /> Post in the app
      </button>
      <button className="cx-btn block" onClick={close}>
        Cancel
      </button>
    </>
  );
}

function WaTop({
  text,
  label,
  cls = "",
}: {
  text: string;
  label: string;
  cls?: string;
}) {
  return (
    <a
      className={"cx-btn wa " + cls}
      href={waShare(text)}
      target="_blank"
      rel="noopener noreferrer"
    >
      <Icon n="wa" s={18} /> {label}
    </a>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
type MemberRecordData = {
  phone: string; email: string; status: string; occupation: string; address: string; joined: string | null;
  birthday: { month: number; day: number } | null; anniversary: { month: number; day: number } | null;
  consent: boolean | null; otherCells: string[];
};
/** v4.24.1: details from the Church member record (the Church Office members desk), read-only. */
function MemberRecord({ membership, scope, cellName }: { membership: string; scope: string; cellName: (id: string) => string }) {
  const [rec, setRec] = useState<MemberRecordData | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "denied" | "error">("loading");
  useEffect(() => {
    let live = true;
    setState("loading");
    fetch(`/api/home-cell/member-details?membership=${encodeURIComponent(membership)}${scope ? "&scope=" + encodeURIComponent(scope) : ""}`, { cache: "no-store" })
      .then(async (r) => {
        if (!live) return;
        if (r.status === 403 || r.status === 404) return setState("denied");
        if (!r.ok) return setState("error");
        const d = await r.json();
        setRec(d.member);
        setState("ok");
      })
      .catch(() => live && setState("error"));
    return () => {
      live = false;
    };
  }, [membership, scope]);
  if (state === "denied") return null;
  if (state === "loading") return <p className="cx-empty" role="status">Loading church record…</p>;
  if (state === "error" || !rec) return <p className="cx-alert" role="alert">Church record unavailable. Try again later.</p>;
  const md = (x: { month: number; day: number } | null) => (x ? `${x.day} ${MONTHS[x.month - 1] || ""}` : "Not added");
  const row = (label: string, value: React.ReactNode) => (
    <div className="cx-item static" key={label}>
      <span className="g">{label}</span>
      <b style={{ fontSize: 14, textAlign: "right", overflowWrap: "anywhere" }}>{value}</b>
    </div>
  );
  return (
    <section className="cx-card cx-list cx-member-record" aria-label="Church member record" style={{ boxShadow: "none", border: "1px solid var(--line)" }}>
      <div className="cx-item static"><span className="g"><b>Church record</b></span></div>
      {row("Address", rec.address || "Not added")}
      {row("Occupation", rec.occupation || "Not added")}
      {row("Birthday", md(rec.birthday))}
      {row("Wedding anniversary", md(rec.anniversary))}
      {row("Joined the church", rec.joined ? longDate(rec.joined) : "Not added")}
      {row("Agreed to be contacted", rec.consent == null ? "Not recorded" : rec.consent ? "Yes" : "No")}
      {rec.otherCells.length > 0 && row("Also in", rec.otherCells.map(cellName).filter(Boolean).join(", "))}
    </section>
  );
}
function SendBack({
  onSend,
  disabled,
}: {
  onSend: (reason: string) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (open) ref.current?.focus();
  }, [open]);
  if (!open)
    return (
      <button
        className="cx-btn block"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        Send back with a note
      </button>
    );
  return (
    <div
      className="cx-card cx-pad"
      style={{
        boxShadow: "none",
        border: "1px solid var(--line)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <label className="cx-field">
        What should they fix?
        <textarea
          ref={ref}
          className="cx-input"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={2000}
        />
      </label>
      <div className="cx-row">
        <button className="cx-btn" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button
          className="cx-btn red"
          style={{ flex: 1 }}
          disabled={disabled || reason.trim().length < 5}
          onClick={() => onSend(reason.trim())}
        >
          Send back
        </button>
      </div>
    </div>
  );
}

function Countdown({ until }: { until: string }) {
  const end = new Date(until + "T23:59:59+01:00").getTime();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  let s = Math.max(0, Math.floor((end - now) / 1000));
  const d = Math.floor(s / 86400);
  s %= 86400;
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    <div className="big cx-num" aria-live="off">
      {d}d {p(Math.floor(s / 3600))}:{p(Math.floor((s % 3600) / 60))}:
      {p(s % 60)}
    </div>
  );
}

/* v4.18: a small line for the phone overview tiles, from real weekly numbers. */
function spark(vals: number[]) {
  if (!vals.length) return "M2 10 L54 10";
  const max = Math.max(1, ...vals);
  const step = 52 / Math.max(1, vals.length - 1);
  return vals
    .map((v, i) => `${i ? "L" : "M"}${(2 + i * step).toFixed(1)} ${(17 - (v / max) * 14).toFixed(1)}`)
    .join(" ");
}
