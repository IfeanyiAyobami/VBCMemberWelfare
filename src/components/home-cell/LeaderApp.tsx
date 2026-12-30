"use client";
import { switchUrl } from "@/lib/auth/switch-account";

import { useTheme } from "../useTheme";
import ScreenTheme from "@/components/ScreenTheme";
import LeaderInbox from "./LeaderInbox";
import { LANGS, loadLang, saveLang, setLeaderLang, t, twoLines, type Lang } from "@/lib/home-cell/leader-lang";
import {
  clearReports,
  dropReport,
  isNetworkError,
  loadReports,
  queueReport,
  sendReport,
  updateReport,
  type LeaderItem,
  type QueuedReport,
} from "@/lib/home-cell/leader-outbox";
import { greetingName } from "@/lib/home-cell/greeting-name";
import { VerifyMember, useMemberChecks } from "./MemberVerification";
import { useMonthlyReport } from "./useMonthlyReport";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  Cell,
  Meeting,
  Membership,
  Person,
  RoleHolder,
  WorkspaceData,
} from "@/lib/home-cell/model";
import {
  absent,
  addDays,
  areaStatus,
  came,
  editable,
  findPhone,
  finished,
  holders,
  initials,
  lastCame,
  lastMeetingDate,
  longDate,
  missedTwo,
  naira,
  personName,
  plainError,
  sameWeek,
  shortDate,
  timeRange,
  todayIso,
  weekStart,
  total,
  visitName,
  waLink,
  weekView,
  type WeekView,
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
import { numbersFor } from "@/lib/home-cell/stats";
import { fetchMonth } from "@/lib/home-cell/month-data";
import ServiceAttendance from "./ServiceAttendance";
import CellMoney from "./CellMoney";
import "./leader-app.css";
import { AreaMonthCard, AreaMonthScreen, useAreaReport } from "./AreaMonth";
import MobileDock from "../mobile/MobileDock";
import { usePhone } from "../office/OfficePhone";
import { FollowDock, FollowHello } from "../journey/FollowPhone";
import MemberOnboarding from "./MemberOnboarding";
import { registerMembers } from "@/lib/home-cell/attendance-register";

/** "1 person", "2 people". */
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

type Kind = "offering" | "dues" | "expense";
type Screen =
  | { name: "home" }
  | { name: "hub"; cellId: string }
  | { name: "attendance"; cellId: string }
  | { name: "visitors"; cellId: string }
  | { name: "visitorForm"; cellId: string }
  | { name: "money"; cellId: string; kind: Kind }
  | { name: "send"; cellId: string }
  | { name: "noMeeting"; cellId: string; date: string }
  | { name: "sent"; cellId: string; noMeeting?: boolean; reason?: string; date?: string }
  | { name: "people"; notice?: string }
  | { name: "verify"; membership: string }
  | { name: "cells" }
  | { name: "checkOn" }
  | { name: "review"; meetingId: string }
  | { name: "sendBack"; meetingId: string }
  | { name: "approved"; meetingId: string }
  | { name: "help" }
  | { name: "pin" }
  | { name: "history"; area?: boolean }
  | { name: "services" }
  | { name: "cellMoney" }
  | { name: "photos"; cellId: string }
  | { name: "overview" }
  | { name: "areaReport"; month: string }
  | { name: "areaMonth"; visit?: boolean }
  | { name: "editCell"; cellId: string }
  | { name: "addPerson" }
  | { name: "lang" };

const KIND_LABEL: Record<Kind, string> = {
  offering: "Offering",
  dues: "Dues",
  expense: "Expenses",
};

/* ---------- icons ---------- */
const P: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  people:
    "M9 4.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6 6 0 0 1 3.5 5.5",
  cells: "M3 10.5 12 3l9 7.5M5 9.5V20h14V9.5M9.5 20v-5h5v5",
  help: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14M12 17h.01",
  phone:
    "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  wa: "M3.5 20.5 5 16a8.5 8.5 0 1 1 3.2 3.1Z",
  check: "M5 12.5l4.5 4.5L19 7",
  next: "m9 5 7 7-7 7",
  back: "m15 5-7 7 7 7",
  send: "m3 11 18-8-8 18-2-8z",
  plus: "M12 5v14M5 12h14",
  money: "M2.5 6h19v12h-19zM12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5",
  card: "M3 5h18v14H3zM3 10h18M7 15h4",
  out: "M12 3v12M7 10l5 5 5-5M4 21h16",
  cal: "M3 4.5h18v16H3zM8 2.5v4M16 2.5v4M3 10h18",
  ret: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z",
  sun: "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 8v5M12 16v.01",
  photo: "M3 6h18v14H3zM8.5 11a1.5 1.5 0 1 0 0-.01M21 16l-5-5-9 9",
  pin: "M12 21s-7-6-7-11.5a7 7 0 0 1 14 0C19 15 12 21 12 21zM12 7.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4",
  report: "M6 3h12v18H6zM9 8h6M9 12h6M9 16h4",
  chart: "M4 20V10M10 20V4M16 20v-7M21 20H3",
  mega: "M3 10v4h3l6 4V6L6 10zM16 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12",
  lock: "M5 11h14v10H5zM8 11V7.5a4 4 0 0 1 8 0V11M12 15v2",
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

/* ---------- main ---------- */
export default function LeaderApp() {
  const [assistance, setAssistance] = useState<{cell:string;reason:string}|null>(null);
  const [data, setData] = useState<WorkspaceData | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [screen, setScreen] = useState<Screen>({ name: "home" }),
    /* v4.15: the week a Cell Leader chose to record or fix, per cell. Empty = this week. */
    [noMeetReason, setNoMeetReason] = useState(""),
    [areaRev, setAreaRev] = useState(0),
    [weekOf, setWeekOf] = useState<Record<string, string>>({}),
    [tab, setTab] = useState<
      "week" | "people" | "help" | "overview" | "report"
    >("week"),
    [extras, setExtras] = useState<Extras>(EMPTY_EXTRAS),
    [dark, setDark] = useTheme(),
    /* v4.18: the week list opens from "Past weeks", as in the approved design. */
    [pickerOpen, setPickerOpen] = useState(false);

  const toggleTheme = () => setDark(!dark);
  const [notice, setNotice] = useState("");
  /* v4.22: Yorùbá / Pidgin labels (draft wording, see leader-lang.ts). */
  const [lang, setLangState] = useState<Lang>("en");
  useEffect(() => setLangState(loadLang()), []);
  setLeaderLang(lang);
  const setLang = (l: Lang) => {
    saveLang(l);
    setLangState(l);
  };
  const tl = (en: React.ReactNode, key: string) => {
    if (lang === "en") return en;
    const [a, b] = twoLines(t(key));
    return b ? (
      <>
        {a}
        <br />
        {b}
      </>
    ) : (
      a
    );
  };
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 8000);
    return () => clearTimeout(t);
  }, [notice]);
  // v4.21: phones and tablets get the Church Office / Follow Through phone look (28 Dec 2026).
  const phone = usePhone();

  const load = useCallback(async () => {
    const today = todayIso();
    const params = new URLSearchParams({
      from: addDays(today, -63),
      to: addDays(today, 8),
    });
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
      // v4.14: directions, photos and area reports are optional extras; the app works without them.
      const e = await fetch("/api/home-cell/extras?" + params, {
        cache: "no-store",
      })
        .then((res) => (res.ok ? res.json() : EMPTY_EXTRAS))
        .catch(() => EMPTY_EXTRAS);
      setExtras(e && typeof e === "object" && "ready" in e ? e : EMPTY_EXTRAS);
      setData(x);
      setError("");
    } catch (e) {
      setError(
        e instanceof Error && e.message
          ? e.message
          : "Couldn't load. Check your network and try again.",
      );
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const go = (s: Screen) => {
    setError("");
    if (s.name==="home" || s.name==="cells") setAssistance(null);
    setScreen(s);
    window.scrollTo({ top: 0 });
  };
  async function post(body: Record<string, unknown>) {
    const r = await fetch("/api/home-cell/workspace", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(assistance && (!body.cell_id || body.cell_id===assistance.cell) ? {...body,assist_reason:assistance.reason} : body),
    });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (String(x.message || "").includes("STALE")) void load();
      throw Error(plainError(String(x.message || "")));
    }
    return x.result;
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
      await load();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message === "Failed to fetch"
            ? "No network. Please try again when you're connected."
            : e.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  /* v4.22: reports typed without network wait on this phone and send themselves. */
  const [queued, setQueued] = useState<QueuedReport[]>([]);
  const [sending, setSending] = useState(false);
  const flushing = useRef(false);
  const userKey = data?.userId || "";
  // Only replace the list when it really changed, so a retry never loops.
  const refreshQueued = useCallback(() => {
    const next = loadReports(userKey);
    setQueued((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
  }, [userKey]);
  useEffect(() => refreshQueued(), [refreshQueued]);
  const flush = useCallback(async () => {
    if (!userKey || flushing.current || navigator.onLine === false) return;
    const items = loadReports(userKey);
    if (!items.some((i) => !i.error)) return;
    flushing.current = true;
    setSending(true);
    let sent = 0;
    try {
      const params = new URLSearchParams({ from: addDays(todayIso(), -63), to: addDays(todayIso(), 8) });
      const fresh = async () => {
        const r = await fetch("/api/home-cell/workspace?" + params, { cache: "no-store" });
        if (!r.ok) throw Error("Couldn't load your cell. It will try again.");
        return (await r.json()) as WorkspaceData;
      };
      const raw = async (body: Record<string, unknown>) => {
        const r = await fetch("/api/home-cell/workspace", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const x = await r.json().catch(() => ({}));
        if (!r.ok) throw Error(plainError(String(x.message || "")));
        return x.result;
      };
      let d = await fresh();
      for (const item of items) {
        if (item.error) continue;
        try {
          await sendReport(item, d, raw);
          dropReport(userKey, item.id);
          sent++;
          d = await fresh();
        } catch (e) {
          if (isNetworkError(e)) break;
          updateReport(userKey, item.id, { error: e instanceof Error ? e.message : "Couldn't send." });
        }
      }
    } catch {
      /* Network still down: try again later. */
    } finally {
      flushing.current = false;
      setSending(false);
      refreshQueued();
      if (sent) void load();
    }
  }, [userKey, refreshQueued, load]);
  const pendingKey = queued.filter((q) => !q.error).map((q) => q.id).join(",");
  useEffect(() => {
    if (!pendingKey) return;
    const retry = () => void flush();
    const t = setInterval(retry, 30_000);
    addEventListener("online", retry);
    retry();
    return () => {
      clearInterval(t);
      removeEventListener("online", retry);
    };
  }, [pendingKey, flush]);
  /** Like run(), but a report that can't reach the server waits on this phone. */
  async function runOrQueue(
    item: LeaderItem & { cellId: string; date: string; label: string },
    fn: () => Promise<void>,
    after: () => void,
  ) {
    if (busy) return;
    const keep = () => {
      try {
        queueReport(userKey, item);
        refreshQueued();
        after();
        setError("");
        setNotice(t("Saved on this phone. It will send by itself when you're back online."));
      } catch {
        setError("No network, and this phone couldn't keep the report. Please try again when you're connected.");
      }
    };
    if (navigator.onLine === false) return keep();
    setBusy(true);
    setError("");
    try {
      await fn();
      await load();
      after();
    } catch (e) {
      if (isNetworkError(e)) keep();
      else setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function ensureMeeting(w: WeekView) {
    if (w.meeting) return w.meeting;
    return (await post({
      action: "meeting",
      cell_id: w.cell.id,
      meeting_date: w.date,
    })) as {
      id: string;
      version: number;
      notes: string | null;
    };
  }

  /* ----- roles ----- */
  const userId = data?.userId || "";
  const myCells = useMemo(
    () =>
      data
        ? data.cells.filter((c) =>
            data.assignments.some(
              (a) => a.role === "cell_leader" && a.cell_id === c.id,
            ),
          )
        : [],
    [data],
  );
  const myAreas = useMemo(
    () =>
      data
        ? [
            ...new Set(
              data.assignments
                .filter((a) => a.role === "area_leader" && a.area_id)
                .map((a) => a.area_id as string),
            ),
          ]
        : [],
    [data],
  );
  const areaCells = useMemo(
    () => (data ? data.cells.filter((c) => myAreas.includes(c.area_id)) : []),
    [data, myAreas],
  );
  const isCell = myCells.length > 0,
    isArea = myAreas.length > 0;
  /* v4.25: this month's Area Leader report (cell visits + new members) for the This week card. */
  const areaMonth = useAreaReport(isArea ? "" : null, myAreas[0] || null, areaRev);
  const today = todayIso();
  const cellById = (id: string) => data?.cells.find((c) => c.id === id) as Cell;
  /** The real current week: used by Area Leader lists and summaries. */
  const thisWeek = (cell: Cell) =>
    weekView(data!, cell, lastMeetingDate(cell, today));
  /** The week the Cell Leader is working on: this week unless they picked an earlier one. */
  const currentWeek = (cell: Cell) =>
    weekView(data!, cell, weekOf[cell.id] || lastMeetingDate(cell, today));
  const pickWeek = (cell: Cell, date: string) =>
    setWeekOf((o) => {
      const n = { ...o };
      if (date === lastMeetingDate(cell, today)) delete n[cell.id];
      else n[cell.id] = date;
      return n;
    });
  const reviewQueue = useMemo(() => {
    if (!data) return [];
    const ids = new Set([
      ...(data.approvable || []),
      ...(data.reviewable || []),
    ]);
    return data.meetings
      .filter(
        (m) =>
          m.status === "submitted" &&
          ids.has(m.id) &&
          myAreas.includes(cellById(m.cell_id)?.area_id),
      )
      .sort((a, b) => a.meeting_date.localeCompare(b.meeting_date));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, myAreas]);
  const coordinators = (areaId?: string) =>
    data
      ? holders(
          data,
          "coordinator",
          (r) =>
            !r.area_id ||
            (areaId
              ? r.area_id === areaId
              : myAreas
                  .concat(myCells.map((c) => c.area_id))
                  .includes(r.area_id || "")),
        )
      : [];
  const leaderOf = (cellId: string) =>
    data
      ? holders(data, "cell_leader", (r) => r.cell_id === cellId)[0]
      : undefined;
  const areaName = (id: string) =>
    data?.areas.find((a) => a.id === id)?.name || "Your area";

  /* ----- shared pieces ----- */
  const myName = greetingName(
    data?.roles?.find((r) => r.user_id === userId && r.name?.trim())?.name,
    data?.email,
  );
  const Header = ({
    sub,
    back,
    onBack,
    hello,
    title,
  }: {
    sub: string;
    back?: string;
    onBack?: () => void;
    hello?: boolean;
    title?: string;
  }) => phone && hello && !back ? (
    <header className="lx-top ft-lx-hello">
      <FollowHello nameClass="lx-hello-h" name={myName || "Leader"} role={sub} onSearch={() => go({ name: isCell ? "people" : "cells" })} />
    </header>
  ) : (
    <header className={"lx-top" + (hello && !back ? " lx-top-hello" : "")}>
      {back && (
        <button
          className="lx-back"
          onClick={onBack || (() => go({ name: "home" }))}
        >
          <Icon n="back" />
          <span className="lx-back-label">{back}</span>
        </button>
      )}
      {hello && !back ? (
        <div className="lx-brand lx-hello">
          <span>
            <small>{sub}</small>
            <h1 className="lx-hello-h" data-long={myName.length > 12 || undefined}>
              {t(greeting())}
              {myName ? `, ${myName}` : ""}
            </h1>
          </span>
        </div>
      ) : (
        <div className="lx-brand">
          {!back && <img src="/assets/image-7d4e31b34082.png" alt="" />}
          <span>
            <small>{sub}</small>
            {title ? (
              <h1 className="lx-title lx-title-in">{title}</h1>
            ) : (
              <b>Vine Branch Church</b>
            )}
          </span>
        </div>
      )}
      <button
        className="lx-theme"
        onClick={toggleTheme}
        aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      >
        <Icon n={dark ? "sun" : "moon"} s={20} />
      </button>
    </header>
  );
  const coord = coordinators(myCells[0]?.area_id || myAreas[0])[0];
  /* v4.24.2: a Cell Leader's first contact is their Area Leader; Area Leaders (and cells without one) go to the Coordinator. */
  const myAreaLeader = data && isCell
    ? holders(data, "area_leader", (r) => r.area_id === myCells[0]?.area_id && r.user_id !== userId)[0]
    : undefined;
  const helper = myAreaLeader || coord;
  const helperRole = myAreaLeader ? "Area Leader" : "Coordinator";
  async function signOut() {
    if (queued.length && !window.confirm(`${queued.length} report${queued.length === 1 ? " is" : "s are"} still waiting to send. Sign out and delete ${queued.length === 1 ? "it" : "them"} from this phone?`)) return;
    const r = await fetch("/api/auth/logout", { method: "POST" });
    if (r.ok) clearReports(userId);
    if (r.ok) location.assign(switchUrl(data?.assignments?.some((a) => a.role === "area_leader") ? "area" : "leader"));
    else {
      setError("Sign-out failed. Please retry.");
      go({ name: "help" });
    }
  }
  const HelpBar = () => (
    <button className="lx-helpbar" onClick={() => go({ name: "help" })}>
      <Icon n="phone" s={20} />
      <span>
        {t("Stuck?")} <b>{t(`Call your ${helperRole}`)}</b>
      </span>
    </button>
  );
  const Alert = () => (
    <>
      {error ? (
        <p className="lx-alert" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="lx-note-ok" role="status">
          {notice}
        </p>
      ) : null}
      {queued.length > 0 && (
        <div className="lx-outbox" role="status">
          <div className="lx-outbox-head">
            <Icon n="send" s={18} />
            <b>
              {queued.length} report{queued.length === 1 ? "" : "s"} waiting to send
            </b>
            <button
              type="button"
              className="lx-outbox-send"
              disabled={sending}
              onClick={() => {
                for (const q of queued) if (q.error) updateReport(userKey, q.id, { error: null });
                refreshQueued();
                void flush();
              }}
            >
              {sending ? "Sending…" : t("Send now")}
            </button>
          </div>
          <ul>
            {queued.map((q) => (
              <li key={q.id}>
                <span>{q.label}</span>
                {q.error ? (
                  <>
                    <small className="lx-outbox-err">{q.error}</small>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm("Delete this report from this phone? It was not sent.")) {
                          dropReport(userKey, q.id);
                          refreshQueued();
                        }
                      }}
                    >
                      Discard
                    </button>
                  </>
                ) : (
                  <small>{t("Saved on this phone")}</small>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
  const one = myCells.length === 1 ? myCells[0] : null;
  const Tabs = () => phone ? (
    <FollowDock
      label="Main"
      name={myName || "Leader"}
      role={isCell && isArea ? "Area Leader + Cell Leader" : isArea ? `${areaName(myAreas[0])} · Area Leader` : `${myCells[0]?.name || "Your cell"} · Cell Leader`}
      onSignOut={() => void signOut()}
      onSwitch={() => void signOut()}
      tabs={[
        { key: "week", icon: "home", label: t("This week"), on: screen.name === "home", onClick: () => { setTab("week"); go({ name: "home" }); } },
        { key: "people", icon: "people", label: isCell ? t("My people") : t("Cells"), on: ["people", "cells", "addPerson"].includes(screen.name), onClick: () => { setTab("people"); go({ name: isCell ? "people" : "cells" }); } },
        { key: "history", icon: "history", label: t("History"), on: screen.name === "history", badge: isArea ? reviewQueue.length : 0, onClick: () => go({ name: "history", area: !isCell && isArea }) },
      ]}
      actions={[
        ...(one ? [
          { key: "came", tone: "t-violet", icon: "people", label: tl(<>Who<br />came?</>, "Who came?"), onClick: () => go({ name: "attendance", cellId: one.id }) },
          { key: "visitor", tone: "t-amber", icon: "plus", label: tl(<>Add a<br />visitor</>, "Add a visitor"), onClick: () => go({ name: "visitors", cellId: one.id }) },
          { key: "money", tone: "t-green", icon: "card", label: tl(<>Record<br />money</>, "Record money"), onClick: () => go({ name: "money", cellId: one.id, kind: "offering" }) },
          { key: "photos", tone: "t-blue", icon: "cal", label: tl(<>Add<br />photos</>, "Add photos"), onClick: () => go({ name: "photos", cellId: one.id }) },
          { key: "send", tone: "t-pink", icon: "check", label: tl(<>Check<br />&amp; send</>, "Check & send"), onClick: () => go({ name: "send", cellId: one.id }) },
          { key: "none", tone: "t-grey", icon: "close", label: tl(<>No meeting<br />this week</>, "No meeting this week"), onClick: () => go({ name: "noMeeting", cellId: one.id, date: currentWeek(one).date }) },
        ] : isCell ? [
          { key: "week", tone: "t-violet", icon: "home", label: tl(<>Record a<br />week</>, "Record a week"), onClick: () => go({ name: "home" }) },
        ] : []),
        ...(isArea ? [{ key: "visit", tone: "t-pink", icon: "home", label: tl(<>Record a<br />cell visit</>, "Record a cell visit"), onClick: () => go({ name: "areaMonth", visit: true }) }] : []),
        ...(isArea && reviewQueue[0] ? [{ key: "review", tone: "t-violet", icon: "check", label: tl(<>Review<br />reports</>, "Review reports"), onClick: () => go({ name: "review", meetingId: reviewQueue[0].id }) }] : []),
        ...(isArea && extras.ready ? [
          { key: "overview", tone: "t-blue", icon: "grid", label: tl(<>Area<br />overview</>, "Area overview"), onClick: () => { setTab("overview"); go({ name: "overview" }); } },
          { key: "report", tone: "t-green", icon: "chart", label: tl(<>Monthly<br />report</>, "Monthly report"), onClick: () => { setTab("report"); go({ name: "areaReport", month: previousMonth(today) }); } },
        ] : []),
        ...(isCell ? [{ key: "add", tone: "t-amber", icon: "people", label: tl(<>Add<br />someone</>, "Add someone"), onClick: () => go({ name: "addPerson" }) }] : []),
      ]}
      groups={[
        { title: isCell ? "My cell" : "My area", items: [
          { key: "week", tone: "t-violet", icon: "home", label: t("This week"), on: screen.name === "home", onClick: () => go({ name: "home" }) },
          ...(isCell ? [{ key: "people", tone: "t-blue", icon: "people", label: t("My people"), on: screen.name === "people", onClick: () => go({ name: "people" }) }] : []),
          { key: "history", tone: "t-amber", icon: "history", label: isCell ? "My sent reports" : "Reports by week", onClick: () => go({ name: "history", area: !isCell && isArea }) },
          ...(isCell ? [{ key: "money", tone: "t-green", icon: "card", label: t("Cell money"), onClick: () => go({ name: "cellMoney" }) }] : []),
        ] },
        ...(isArea ? [{ title: "Area", items: [
          { key: "cells", tone: "t-blue", icon: "grid", label: t("Cells"), on: screen.name === "cells", onClick: () => go({ name: "cells" }) },
          { key: "month", tone: "t-pink", icon: "history", label: "This month · visits & new members", on: screen.name === "areaMonth", onClick: () => go({ name: "areaMonth" }) },
          ...(reviewQueue[0] ? [{ key: "review", tone: "t-violet", icon: "check", label: t("Reports waiting for you"), badge: reviewQueue.length, onClick: () => go({ name: "review", meetingId: reviewQueue[0].id }) }] : []),
          ...(extras.ready ? [
            { key: "overview", tone: "t-green", icon: "chart", label: t("Area overview"), onClick: () => { setTab("overview"); go({ name: "overview" }); } },
            { key: "report", tone: "t-amber", icon: "history", label: t("Monthly area report"), onClick: () => { setTab("report"); go({ name: "areaReport", month: previousMonth(today) }); } },
          ] : []),
          { key: "checkon", tone: "t-pink", icon: "people", label: t("People to check on"), onClick: () => go({ name: "checkOn" }) },
        ] }] : []),
        { title: "Church", items: [
          { key: "services", tone: "t-blue", icon: "check", label: t("Service attendance"), onClick: () => go({ name: "services" }) },
          ...(helper?.phone ? [{ key: "coord", tone: "t-green", icon: "phone", label: t(`Call my ${helperRole}`), onClick: () => { location.href = "tel:" + helper.phone; } }] : []),
        ] },
        { title: "Help & account", items: [
          { key: "help", tone: "t-violet", icon: "help", label: t("How to use this app"), on: screen.name === "help", onClick: () => { setTab("help"); go({ name: "help" }); } },
          ...(data?.pinLogin ? [{ key: "pin", tone: "t-grey", icon: "lock", label: t("Change my PIN"), onClick: () => go({ name: "pin" }) }] : []),
          { key: "lang", tone: "t-blue", icon: "help", label: `${t("Language")} · ${LANGS.find((x) => x.id === lang)?.native}`, on: screen.name === "lang", onClick: () => go({ name: "lang" }) },
        ] },
      ]}
    />
  ) : <MobileDock label="Main" items={[
    {key:"week",label:"This week",icon:"home",active:screen.name==="home",onSelect:()=>{setTab("week");go({name:"home"})}},
    {key:"people",label:isCell?"My people":"Cells",icon:isCell?"people":"cells",active:["people","cells"].includes(screen.name),onSelect:()=>{setTab("people");go({name:isCell?"people":"cells"})}},
    {key:"history",label:"History",icon:"history",active:screen.name==="history",onSelect:()=>go({name:"history",area:!isCell&&isArea})},
    {key:"help",label:"Help",icon:"help",active:screen.name==="help",onSelect:()=>{setTab("help");go({name:"help"})}},
  ]} actions={[
    {key:"week",label:"Record this week or a previous week",icon:"home",onSelect:()=>go({name:"home"})},
    {key:"history",label:isCell?"My sent reports":"Reports by week",icon:"history",onSelect:()=>go({name:"history",area:!isCell&&isArea})},
    ...(isArea&&extras.ready?[
      {key:"overview",label:"Area overview",icon:"cells",onSelect:()=>{setTab("overview");go({name:"overview"})}},
      {key:"report",label:"Monthly area report",icon:"history",onSelect:()=>{setTab("report");go({name:"areaReport",month:previousMonth(today)})}},
    ]:[]),
    {key:"help",label:"Help & account",icon:"help",onSelect:()=>go({name:"help"})},
  ]}/>;

  if (loading)
    return (
      <div className={"lx-app" + (dark ? " lx-dark" : "")}>
        <main className="lx-screen">
          <div style={{alignSelf:"flex-end"}}><ScreenTheme /></div>
          <p className="lx-lead" role="status">
            Loading your week…
          </p>
        </main>
      </div>
    );
  if (!data)
    return (
      <div className={"lx-app" + (dark ? " lx-dark" : "")}>
        <main className="lx-screen">
          <div style={{alignSelf:"flex-end"}}><ScreenTheme /></div>
          <h1 className="lx-title">This week</h1>
          <p className="lx-alert" role="alert">
            {error || "Couldn't load your week."}
          </p>
          <button
            className="lx-btn lx-primary"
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

  /* ---------- Cell Leader: hub card ---------- */
  /* v4.15: choose which week to record or fix (this week and the 8 before it). */
  function WeekPicker({ cell }: { cell: Cell }) {
    const last = lastMeetingDate(cell, today);
    const chosen = weekOf[cell.id] || last;
    const label = (d: string, i: number) => {
      const m = weekView(data!, cell, d).meeting;
      const st = !m
        ? "Not recorded"
        : ({ draft: "Started", submitted: "Sent", approved: "Approved", correction_requested: "Sent back", no_meeting: "No meeting" } as Record<string, string>)[m.status] || m.status;
      return `${i === 0 ? "This week · " : i === 1 ? "Last week · " : ""}${shortDate(d)} · ${st}`;
    };
    const dates = Array.from({ length: 9 }, (_, i) => addDays(last, -7 * i));
    const showPicker = pickerOpen || chosen !== last;
    return (
      <>
        <WeekStrip date={chosen} today={today} />
        {!showPicker && finished(weekView(data!, cell, chosen).meeting) && (
          <div className="lx-sechead lx-pastrow">
            <span />
            <button
              className="lx-inline-link"
              aria-expanded={false}
              onClick={() => setPickerOpen(true)}
            >
              Past weeks
            </button>
          </div>
        )}
        {showPicker && (
        <label className="lx-field lx-weekpick">
          <span>Which week?</span>
          <select value={chosen} onChange={(e) => pickWeek(cell, e.target.value)}>
            {dates.map((d, i) => (
              <option key={d} value={d}>
                {label(d, i)}
              </option>
            ))}
          </select>
        </label>
        )}
        {chosen !== last && (
          <p className="lx-notice lx-warn" role="status">
            <Icon n="cal" s={18} />
            <span>
              You&rsquo;re filling in a <b>past week</b>: {longDate(chosen)}.{" "}
              <button className="lx-inline-link" onClick={() => pickWeek(cell, last)}>
                Back to this week
              </button>
            </span>
          </p>
        )}
      </>
    );
  }
  function Hub({ cell, compact = false }: { cell: Cell; compact?: boolean }) {
    return (
      <>
        {!compact && <WeekPicker cell={cell} />}
        {!finished(currentWeek(cell).meeting) && <p className="lx-small">
          {today >= addDays(weekStart(currentWeek(cell).date),9)
            ? "Past deadline. Ask the Coordinator to reopen this week before sending."
            : "Send Sunday through Tuesday, before midnight in Lagos."}</p>}
        <HubBody cell={cell} compact={compact} />
        {!compact && currentWeek(cell).meeting?.status==="no_meeting" &&
          <button className="lx-btn" disabled={busy} onClick={()=>run(async()=>{
            const m=currentWeek(cell).meeting!;
            await post({action:"undo_no_meeting", meeting_id:m.id, version:m.version});
          })}>Undo No meeting</button>}
        {!compact && myCells.some(c=>c.id===cell.id) && (
          <section className="lx-tasks lx-tasklist lx-tasklist-more" aria-label="More for your cell">
            <button className="lx-task opt" onClick={() => go({ name: "services" })}>
                <span className="lx-dot opt" aria-hidden="true" />
                <span className="lx-tico opt">
                  <Icon n="check" s={20} />
                </span>
                <span className="lx-tt">
                  <b>Church services</b>
                  <small>Sunday, Tue, Thu…</small>
                </span>
                <span className="lx-st opt">Open</span>
                <Icon n="next" s={18} />
              </button>
              <button className="lx-task opt" onClick={() => go({ name: "cellMoney" })}>
                <span className="lx-dot opt" aria-hidden="true" />
                <span className="lx-tico opt">
                  <Icon n="money" s={20} />
                </span>
                <span className="lx-tt">
                  <b>Cell money &amp; remittance</b>
                  <small>Balance, hand money to church</small>
                </span>
                <span className="lx-st opt">Open</span>
                <Icon n="next" s={18} />
              </button>
          </section>
        )}
      </>
    );
  }
  function HubBody({ cell, compact = false }: { cell: Cell; compact?: boolean }) {
    const w = currentWeek(cell);
    const past = w.date !== lastMeetingDate(cell, today);
    const nextDate = addDays(lastMeetingDate(cell, today), 7);
    const nextWeek = weekView(data!, cell, nextDate);
    const when = `${longDate(w.date)}, ${timeRange(cell.meeting_start, cell.meeting_end)}`;
    const m = w.meeting;
    if (finished(m) && !compact && past) {
      return (
        <section className="lx-card lx-soft">
          <p className="lx-small" style={{ margin: 0 }}>
            <b>{longDate(w.date)}:</b>{" "}
            {m!.status === "no_meeting"
              ? "Marked as no meeting."
              : m!.status === "approved"
                ? "Report approved. To change it, ask your Area Leader to send it back."
                : "Report sent. Waiting for approval."}
          </p>
        </section>
      );
    }
    if (finished(m) && !compact) {
      return (
        <>
          <section className="lx-card lx-soft">
            <p className="lx-small" style={{ margin: 0 }}>
              <b>{longDate(w.date)}:</b>{" "}
              {m!.status === "no_meeting"
                ? "No meeting this week."
                : m!.status === "approved"
                  ? "Report approved. Thank you!"
                  : "Report sent. Waiting for approval."}
            </p>
          </section>
          {nextWeek.meeting?.status === "no_meeting" ? (
            <section className="lx-card">
              <h2>{longDate(nextDate)}</h2>
              <p className="lx-small lx-muted">
                Marked as <b>No meeting</b>.
              </p>
              <button
                className="lx-btn"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await post({
                      action: "undo_no_meeting",
                      meeting_id: nextWeek.meeting!.id,
                      version: nextWeek.meeting!.version,
                    });
                  })
                }
              >
                Undo: we will meet
              </button>
            </section>
          ) : (
            <section className="lx-card">
              <span className="lx-label">NEXT MEETING</span>
              <h2>
                {longDate(nextDate)},{" "}
                {timeRange(cell.meeting_start, cell.meeting_end)}
              </h2>
              <p className="lx-small lx-muted">
                Come back after the meeting to record it.
              </p>
            </section>
          )}
        </>
      );
    }
    const task = (
      icon: string,
      title: string,
      sub: string,
      status: string,
      cls: string,
      to: Screen,
    ) => (
      <button
        key={title}
        className={"lx-task " + cls}
        onClick={() => go(to)}
        disabled={!editable(m)}
      >
        <span className={"lx-dot " + cls} aria-hidden="true">
          {cls === "ok" && <Icon n="check" s={14} />}
        </span>
        <span className={"lx-tico " + cls}>
          <Icon n={icon} s={20} />
        </span>
        <span className="lx-tt">
          <b>{title}</b>
          <small>{sub}</small>
        </span>
        <span className={"lx-st " + cls}>{status}</span>
        <Icon n="next" s={18} />
      </button>
    );
    const att = w.attendance.length;
    const photoCount =
      extras.ready && m
        ? extras.photos.filter((p) => p.meeting_id === m.id).length
        : 0;
    const steps = [
      att > 0,
      w.visits.length > 0,
      w.money.offering.length > 0,
      w.money.dues.length > 0,
      w.money.expense.length > 0,
      ...(extras.ready && assistance?.cell!==cell.id ? [photoCount > 0] : []),
    ];
    const doneSteps = steps.filter(Boolean).length;
    const sendButton = (
      <button
        className={"lx-btn lx-primary" + (compact ? "" : " lx-send-pill")}
        disabled={!att || !editable(m)}
        onClick={() => go({ name: "send", cellId: cell.id })}
      >
        {compact ? (
          <>
            <Icon n="send" s={20} /> Check and send
          </>
        ) : (
          assistance?.cell === cell.id ? "Check and send for review" : "Send to Area Leader"
        )}
      </button>
    );
    const sendHint = att
      ? "Anything left empty is sent as “none”."
      : "Take attendance first, then you can send.";
    return (
      <>
        {compact ? null : (
          <section className="lx-progress" aria-label="This week’s report">
            <div className="lx-progress-top">
              <span>
                {longDate(w.date)} · {timeRange(cell.meeting_start, cell.meeting_end)}
              </span>
              <span className="lx-progress-chip">
                {doneSteps} of {steps.length} done
              </span>
            </div>
            <h2>{past ? `Report for ${shortDate(w.date)}` : "This week’s report"}</h2>
            <div
              className="lx-progress-bar"
              role="progressbar"
              aria-label="Items recorded"
              aria-valuemin={0}
              aria-valuemax={steps.length}
              aria-valuenow={doneSteps}
            >
              <span style={{ width: `${Math.round((doneSteps / steps.length) * 100)}%` }} />
            </div>
            {sendButton}
            {!att && <small>{sendHint}</small>}
          </section>
        )}
        {w.correction && (
          <p className="lx-notice lx-warn">
            <Icon n="ret" s={20} />
            <span>
              <b>Sent back by your reviewer:</b> “{w.correction}”
            </span>
          </p>
        )}
        {!compact && (
          <div className="lx-sechead">
            <h2>Tap any item</h2>
            <button
              className="lx-inline-link"
              aria-expanded={pickerOpen}
              onClick={() => setPickerOpen((o) => !o)}
            >
              Past weeks
            </button>
          </div>
        )}
        <section
          className={"lx-tasks" + (compact ? " lx-card" : " lx-tasklist")}
          aria-label={`${cell.name} this week`}
        >
          {task(
            "people",
            "Attendance",
            att
              ? `${came(w.attendance)} came · ${absent(w.attendance)} absent`
              : "Who came?",
            att ? "Done" : "Not started",
            att ? "ok" : "",
            { name: "attendance", cellId: cell.id },
          )}
          {task(
            "plus",
            "Visitors",
            w.visits.length
              ? w.visits.map(visitName).join(", ")
              : "Did anyone new come?",
            w.visits.length ? `${w.visits.length} added` : "None",
            w.visits.length ? "ok" : "opt",
            { name: "visitors", cellId: cell.id },
          )}
          {(["offering", "dues", "expense"] as Kind[]).map((k) =>
            task(
              k === "offering" ? "money" : k === "dues" ? "card" : "out",
              KIND_LABEL[k],
              w.money[k].length
                ? naira(total(w.money[k]))
                : k === "offering"
                  ? "Money collected"
                  : k === "dues"
                    ? "Money paid as dues"
                    : "Money spent, if any",
              w.money[k].length ? "Done" : "None",
              w.money[k].length ? "ok" : "opt",
              { name: "money", cellId: cell.id, kind: k },
            ),
          )}
          {extras.ready && assistance?.cell!==cell.id &&
            (() => {
              const n = m
                ? extras.photos.filter((p) => p.meeting_id === m.id).length
                : 0;
              return task(
                "photo",
                "Photos",
                n ? `${n} of 3 added` : "Optional · up to 3",
                n ? "Done" : "None",
                n ? "ok" : "opt",
                { name: "photos", cellId: cell.id },
              );
            })()}
        </section>
        {!compact &&
          (!m ||
            (m.status === "draft" &&
              !att &&
              !w.visits.length &&
              !Object.values(w.money).some((x) => x.length))) && (
            <p className="lx-small lx-muted lx-intro lx-center">
              <button
                className="lx-inline-link"
                onClick={() =>
                  go({ name: "noMeeting", cellId: cell.id, date: w.date })
                }
              >
                {past ? "We didn’t meet that week?" : "Not meeting this week?"}
              </button>
            </p>
          )}

        {compact && (
          <>
            {sendButton}
            <p
              className="lx-small lx-muted lx-center"
              style={{ margin: "-6px 0 0" }}
            >
              {sendHint}
            </p>
          </>
        )}
        {!compact && <WhereWeMeet cell={cell} />}
      </>
    );
  }

  function WhereWeMeet({ cell }: { cell: Cell }) {
    const d = extras.directions[cell.id];
    const url = directionsUrl(cell.address, d);
    if (!cell.address && !d?.landmark) return null;
    return (
      <section className="lx-card">
        <span className="lx-label">WHERE WE MEET</span>
        <div className="lx-addr" style={{ marginTop: 6 }}>
          <Icon n="pin" />
          <div>
            {cell.address && (
              <p>
                <b>{cell.address}</b>
              </p>
            )}
            {d?.landmark && <p className="lx-landmark">{d.landmark}</p>}
          </div>
        </div>
        {url && (
          <a
            className="lx-btn"
            style={{ marginTop: 10 }}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon n="pin" s={20} /> Directions
          </a>
        )}
      </section>
    );
  }
  function Announcement({ share }: { share: boolean }) {
    const a = data!.announcements[0];
    if (!a || a.created_at.slice(0, 10) < addDays(today, -30)) return null;
    return (
      <section className="lx-annc">
        <span className="lx-label">
          <Icon n="mega" s={16} /> FROM THE COORDINATOR ·{" "}
          {shortDate(a.created_at.slice(0, 10))}
        </span>
        <b>{a.title}</b>
        <p>{a.body}</p>
        {share && (
          <a
            className="lx-wa-sm"
            style={{ alignSelf: "flex-start" }}
            href={waShare(
              `*${a.title}*\n${a.body}\n\n– Shared by your Area Leader`,
            )}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon n="wa" s={18} /> Share with my Cell Leaders
          </a>
        )}
      </section>
    );
  }

  function CheckOn({ cells }: { cells: Cell[] }) {
    const list = cells.flatMap((c) => {
      const r = missedTwo(data!, c.id);
      return r.people.map((p) => ({ ...p, cell: c, ready: r.ready }));
    });
    const anyReady = cells.some((c) => missedTwo(data!, c.id).ready);
    return (
      <section className="lx-card lx-soft">
        <h2>Check on these people</h2>
        {!anyReady ? (
          <p className="lx-small lx-muted" style={{ margin: 0 }}>
            This list appears after attendance has been taken at two meetings.
          </p>
        ) : !list.length ? (
          <p className="lx-small lx-muted" style={{ margin: 0 }}>
            Everyone came to at least one of the last two meetings. 🙌
          </p>
        ) : (
          <>
            <p className="lx-small lx-muted">
              They missed the last 2 meetings.
            </p>
            {list.map(({ m, last, cell }) => (
              <PersonRow
                key={m.id + cell.id}
                m={m}
                sub={
                  (cells.length > 1 ? cell.name + " · " : "") +
                  (last ? `Last came ${shortDate(last)}` : "Not seen recently")
                }
                warn
              />
            ))}
          </>
        )}
      </section>
    );
  }
  function PersonRow({
    m,
    sub,
    warn = false,
  }: {
    m: Membership;
    sub: string;
    warn?: boolean;
  }) {
    const name = personName(m);
    const phone = m.care_members?.phone || "";
    return (
      <div className="lx-person">
        <span className="lx-av">{initials(name)}</span>
        <span className="lx-pt">
          <b>{name}</b>
          <small className={warn ? "lx-warn-text" : ""}>{sub}</small>
        </span>
        {phone && (
          <>
            <a
              className="lx-sq"
              href={"tel:" + phone}
              aria-label={"Call " + name}
            >
              <Icon n="phone" />
            </a>
            <a
              className="lx-sq lx-wa"
              href={waLink(phone)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={"WhatsApp " + name}
            >
              <Icon n="wa" />
            </a>
          </>
        )}
      </div>
    );
  }

  /* ---------- Area pieces ---------- */
  function AreaList() {
    const rows = areaCells.map((c) => ({ c, w: thisWeek(c) }));
    const s = rows.map((r) => areaStatus(data!, r.w));
    const count = (label: string) => s.filter((x) => x.label === label).length;
    const sentIn = s.filter((x) => x.key !== "warn").length;
    const weekDate = rows.map((r) => r.w.date).sort().pop();
    const tints = ["t1", "t2", "t3", "t4"];
    return (
      <>
        <section className="lx-progress" aria-label="This week’s cell reports">
          <div className="lx-progress-top">
            <span>
              {weekDate ? `Week of ${longDate(weekDate)}` : "This week"} · {rows.length}{" "}
              {rows.length === 1 ? "cell" : "cells"}
            </span>
            <span className="lx-progress-chip">
              {sentIn} of {rows.length} in
            </span>
          </div>
          <h2>This week&rsquo;s cell reports</h2>
          <div
            className="lx-progress-bar"
            role="progressbar"
            aria-label="Cell reports in"
            aria-valuemin={0}
            aria-valuemax={rows.length}
            aria-valuenow={sentIn}
          >
            <span style={{ width: `${rows.length ? Math.round((sentIn / rows.length) * 100) : 0}%` }} />
          </div>
          <button
            className="lx-btn lx-primary lx-send-pill"
            disabled={!reviewQueue.length}
            onClick={() => go({ name: "review", meetingId: reviewQueue[0].id })}
          >
            {reviewQueue.length
              ? `Review ${reviewQueue.length} report${reviewQueue.length === 1 ? "" : "s"}`
              : "Nothing to review"}
          </button>
        </section>
        <div className="lx-atiles" aria-label="Report status">
          <div className="t1">
            <b>{reviewQueue.length}</b>
            <span>Waiting for you</span>
          </div>
          <div className="t3">
            <b>{count("Approved")}</b>
            <span>Approved</span>
          </div>
          <div className="t2">
            <b>{count("Sent back")}</b>
            <span>Sent back</span>
          </div>
          <div className="t4">
            <b>{count("Not sent yet")}</b>
            <span>Not sent</span>
          </div>
        </div>
        <div className="lx-sechead">
          <h2>Your cells</h2>
          <button className="lx-inline-link" onClick={() => go({ name: "cells" })}>
            See all
          </button>
        </div>
        <section className="lx-acells" aria-label="Cells this week">
          {rows.map(({ c, w }, i) => {
            const st = s[i];
            const leader = leaderOf(c.id);
            const own = myCells.some((x) => x.id === c.id);
            const sub = [
              own ? "Your cell" : leader?.name || "",
              w.meeting?.status === "no_meeting" && w.meeting.notes
                ? `Why: ${w.meeting.notes}`
                : w.meeting && w.attendance.length
                ? `${came(w.attendance)} came`
                : st.label === "Not sent yet"
                  ? "not sent"
                  : "",
            ]
              .filter(Boolean)
              .join(" · ");
            const phone = leader?.phone || "";
            const open =
              st.key === "wait" && w.meeting
                ? () => go({ name: "review", meetingId: w.meeting!.id })
                : undefined;
            const inner = (
              <>
                <span className={"lx-ainit " + tints[i % 4]} aria-hidden="true">
                  {c.name
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((x) => x[0]!.toUpperCase())
                    .join("")}
                </span>
                <span className="lx-pt">
                  <b>{c.name}</b>
                  <small>{sub || " "}</small>
                </span>
                <span className={"lx-chip " + st.key}>
                  {own && st.label === "Waiting for approval"
                    ? "With Coordinator"
                    : st.label}
                </span>
              </>
            );
            return (
              <div className="lx-acell" key={c.id}>
                {open ? (
                  <button className="lx-acell-open" onClick={open}>
                    {inner}
                  </button>
                ) : (
                  <div className="lx-acell-open">{inner}</div>
                )}
                {phone && !own && (
                  <a
                    className="lx-acall"
                    href={"tel:" + phone}
                    aria-label={"Call " + (leader?.name || "leader")}
                  >
                    <Icon n="phone" s={20} />
                  </a>
                )}
              </div>
            );
          })}
        </section>
        <button className="lx-rowlink lx-checkon" onClick={() => go({ name: "checkOn" })}>
          <span className="lx-checkon-ico" aria-hidden="true">
            <Icon n="people" />
          </span>
          <span>
            <b>People to check on</b>
            <small>Members who missed the last 2 meetings</small>
          </span>
          <Icon n="next" s={20} />
        </button>
      </>
    );
  }
  function summary(w: WeekView) {
    return (
      <div className="lx-card lx-list">
        <div className="lx-line">
          <span>Came</span>
          <b>{people(came(w.attendance))}</b>
        </div>
        <div className="lx-line">
          <span>Absent</span>
          <b>{people(absent(w.attendance))}</b>
        </div>
        <div className="lx-line">
          <span>Visitors</span>
          <b>
            {w.visits.length ? (
              `${w.visits.length} · ${w.visits.map(visitName).join(", ")}`
            ) : (
              <span className="lx-muted">None</span>
            )}
          </b>
        </div>
        {(["offering", "dues", "expense"] as Kind[]).map((k) => (
          <div className="lx-line" key={k}>
            <span>{KIND_LABEL[k]}</span>
            <b>
              {w.money[k].length ? (
                naira(total(w.money[k]))
              ) : (
                <span className="lx-muted">None</span>
              )}
            </b>
          </div>
        ))}
      </div>
    );
  }

  const ctx: Ctx = {
    data,
    busy,
    go,
    back,
    run,
    runOrQueue,
    post,
    ensureMeeting,
    currentWeek,
    cellById,
    reviewQueue,
    leaderOf,
    Header,
    Alert,
    PersonRow,
    summary,
    extras,
    setError,
    areaName,
    userId,
  };

  /* ---------- screens ---------- */
  let body: React.ReactNode;
  let showTabs = true;
  const s = screen;

  if (s.name === "home") {
    const subtitle =
      isCell && isArea
        ? "Area Leader + Cell Leader"
        : isArea
          ? `${areaName(myAreas[0])} · Area Leader`
          : `${myCells[0]?.name || "Your cell"} · Cell Leader`;
    body = (
      <>
        <Header sub={subtitle} hello />
<LeaderInbox user={userId} area={isArea}/>
        <Alert />
        <Announcement share={isArea} />
        {isCell && !isArea && myCells.length === 1 && (
          <>
            <Hub cell={myCells[0]} />
            <CheckOn cells={myCells} />
          </>
        )}
        {isCell &&
          (isArea || myCells.length > 1) &&
          myCells.map((c) => {
            const w = currentWeek(c);
            return (
              <section className="lx-card lx-dual" key={c.id}>
                <span className="lx-label">
                  YOUR CELL · {c.name.toUpperCase()}
                </span>
                <p className="lx-small" style={{ margin: "2px 0 8px" }}>
                  {longDate(w.date)},{" "}
                  {timeRange(c.meeting_start, c.meeting_end)} ·{" "}
                  {w.meeting?.status === "submitted"
                    ? "Sent"
                    : w.meeting?.status === "approved"
                      ? "Approved"
                      : w.meeting?.status === "no_meeting"
                        ? "No meeting"
                        : w.attendance.length
                          ? "In progress"
                          : "Not started"}
                </p>
                <button
                  className="lx-btn"
                  onClick={() => go({ name: "hub", cellId: c.id })}
                >
                  Open my cell&rsquo;s week <Icon n="next" s={18} />
                </button>
              </section>
            );
          })}
        {isArea && areaMonth.value?.areas[0] && (
          <AreaMonthCard
            area={areaMonth.value.areas[0]}
            data={areaMonth.value}
            userId={userId}
            onOpen={() => go({ name: "areaMonth" })}
            onVisit={() => go({ name: "areaMonth", visit: true })}
          />
        )}
        {isArea && (
          <section className={isCell ? "lx-card lx-dual" : "lx-plain"}>
            {isCell && (
              <span className="lx-label">
                YOUR AREA · {areaName(myAreas[0]).toUpperCase()} ·{" "}
                {areaCells.length} CELLS
              </span>
            )}
            <AreaList />
          </section>
        )}
        {isCell && isArea && (
          <p className="lx-notice">
            <Icon n="info" s={20} />
            <span>
              Your own cell&rsquo;s report goes to{" "}
              <b>
                {holders(
                  data,
                  "area_leader",
                  (r) =>
                    r.area_id === myCells[0]?.area_id && r.user_id !== userId,
                )[0]?.name ||
                  coordinators(myCells[0]?.area_id)[0]?.name ||
                  "your Coordinator"}
              </b>{" "}
              for approval, not to you.
            </span>
          </p>
        )}
        <HelpBar />
      </>
    );
  } else if (s.name === "hub") {
    const cell = cellById(s.cellId);
    body = (
      <>
        <Header sub={`${cell.name} · ${assistance?.cell===cell.id?"Area Leader":"Cell Leader"}`} back="This week" />
        <h1 className="lx-title">{assistance?.cell===cell.id ? "Assisted report" : "My cell"}</h1>
        {assistance?.cell===cell.id && <p className="lx-note">Reporting for {cell.name} as Area Leader. Someone else must review this report.</p>}
        <Alert />
        <Hub cell={cell} />
        <CheckOn cells={[cell]} />
      </>
    );
  } else if (s.name === "attendance") {
    body = (
      <AttendanceScreen key={s.cellId} cell={cellById(s.cellId)} ctx={ctx} />
    );
    showTabs = false;
  } else if (s.name === "visitors") {
    const cell = cellById(s.cellId),
      w = currentWeek(cell);
    showTabs = false;
    body = (
      <>
        <Header
          sub={longDate(w.date)}
          back="This week"
          onBack={() => back(cell)}
        />
        <h1 className="lx-title">Any visitors?</h1>
        <Alert />
        <p className="lx-lead">Did anyone new come to the meeting?</p>
        <button
          className="lx-choice"
          onClick={() => go({ name: "visitorForm", cellId: cell.id })}
        >
          <span className="lx-ci">
            <Icon n="plus" s={24} />
          </span>
          <span>
            <b>Yes, add a visitor</b>
            <small>Name and phone number</small>
          </span>
        </button>
        <button className="lx-choice" onClick={() => back(cell)}>
          <span className="lx-ci lx-ci-muted">✕</span>
          <span>
            <b>No visitors this time</b>
            <small>Back to this week</small>
          </span>
        </button>
        <div className="lx-card lx-soft">
          <p className="lx-small" style={{ margin: 0 }}>
            Added so far:{" "}
            <b>
              {w.visits.length ? w.visits.map(visitName).join(", ") : "none"}
            </b>
          </p>
        </div>
        <HelpBar />
      </>
    );
  } else if (s.name === "visitorForm") {
    body = <VisitorForm key="vf" cell={cellById(s.cellId)} ctx={ctx} />;
    showTabs = false;
  } else if (s.name === "money") {
    body = (
      <MoneyScreen
        key={s.cellId + s.kind}
        cell={cellById(s.cellId)}
        kind={s.kind}
        ctx={ctx}
      />
    );
    showTabs = false;
  } else if (s.name === "send") {
    body = <SendScreen key={s.cellId} cell={cellById(s.cellId)} ctx={ctx} />;
    showTabs = false;
  } else if (s.name === "services") {
    showTabs = false;
    body = (
      <ServiceAttendance
        cells={isArea ? [...areaCells, ...myCells.filter((c) => !areaCells.some((x) => x.id === c.id))] : myCells}
        Header={Header}
        onBack={() => go({ name: "home" })}
      />
    );
  } else if (s.name === "addPerson") {
    // v4.21: adding someone stays inside the Cell Leader app (it used to open the old full office).
    body = (
      <>
        <Header sub={myCells.map((c) => c.name).join(", ")} back="My people" onBack={() => go({ name: "people" })} />
        <h1 className="lx-title">Add someone</h1>
        <div className="lx-onboard">
          <MemberOnboarding cells={myCells} scope="" onSaved={async () => { await load(); }} />
        </div>
      </>
    );
  } else if (s.name === "cellMoney") {
    showTabs = false;
    body = (
      <>
        <Header sub="Cell money" back="Back" onBack={() => go({ name: "home" })} />
        <h1 className="lx-title">Cell money</h1>
        <CellMoney cells={isArea ? [...areaCells, ...myCells.filter((c) => !areaCells.some((x) => x.id === c.id))] : myCells} coordinator={false} />
      </>
    );
  } else if (s.name === "history") {
    showTabs = false;
    body = (
      <HistoryScreen
        ctx={ctx}
        cells={s.area || !isCell ? areaCells : myCells}
        canOpen={(c, d) =>
          myCells.some((x) => x.id === c.id) &&
          d >= addDays(lastMeetingDate(c, today), -56) &&
          d <= lastMeetingDate(c, today)
        }
        open={(c, d) => {
          pickWeek(c, d);
          go({ name: "hub", cellId: c.id });
        }}
      />
    );
  } else if (s.name === "pin") {
    showTabs = false;
    body = <PinScreen ctx={ctx} />;
  } else if (s.name === "noMeeting") {
    const cell = cellById(s.cellId);
    showTabs = false;
    body = (
      <>
        <Header
          sub={`${longDate(s.date)} · ${timeRange(cell.meeting_start, cell.meeting_end)}`}
          back="This week"
          onBack={() => back(cell)}
        />
        <h1 className="lx-title">No meeting?</h1>
        <Alert />
        <p className="lx-lead">
          Did your cell miss its meeting on {longDate(s.date)}?
        </p>
        <label className="lx-field">
          Why didn&rsquo;t you meet?
          <textarea
            className="lx-input lx-reason"
            rows={3}
            maxLength={500}
            value={noMeetReason}
            onChange={(e) => setNoMeetReason(e.target.value)}
            placeholder="For example: heavy rain, the host travelled, church programme"
          />
        </label>
        <p className="lx-small lx-muted" style={{ margin: 0 }}>
          Your {helperRole}{myAreaLeader ? " and the Coordinator" : ""} will see <b>No meeting</b> and your reason. You can undo
          it before the deadline or during a reopened week.
        </p>
        <div className="lx-stick">
          <button
            className="lx-btn lx-primary"
            disabled={busy || noMeetReason.trim().length < 3}
            onClick={() => {
              const notes = noMeetReason.trim();
              runOrQueue(
                { kind: "no_meeting", notes, cellId: cell.id, date: s.date, label: `No meeting · ${shortDate(s.date)} · ${cell.name}` },
                async () => {
                  await post({
                    action: "no_meeting",
                    cell_id: cell.id,
                    meeting_date: s.date,
                    notes,
                  });
                },
                () => {
                  setNoMeetReason("");
                  go({ name: "sent", cellId: cell.id, noMeeting: true, reason: notes, date: s.date });
                },
              );
            }}
          >
            <Icon n="send" s={20} /> Tell my {helperRole}
          </button>
          {noMeetReason.trim().length < 3 && <p className="lx-small lx-muted lx-center" style={{ margin: 0 }}>Write the reason first.</p>}
        </div>
      </>
    );
  } else if (s.name === "sent") {
    const cell = cellById(s.cellId);
    const next = addDays(lastMeetingDate(cell, today), 7);
    body = (
      <div className="lx-center-col">
        <div style={{alignSelf:"flex-end"}}><ScreenTheme /></div>
        <div className="lx-bigtick">
          <Icon n="check" s={54} />
        </div>
        <h1 className="lx-title lx-center">
          {s.noMeeting ? "DONE. THANK YOU!" : "SENT. THANK YOU!"}
        </h1>
        <p className="lx-lead lx-center">
          {s.noMeeting
            ? `Your ${helperRole} will see No meeting and your reason for that week.`
            : "Your report has been sent for approval."}
          <br />
          Nothing more to do until the next meeting.
        </p>
        <div className="lx-card lx-soft">
          <p className="lx-small" style={{ margin: 0 }}>
            <b>Next meeting:</b> {longDate(next)},{" "}
            {timeRange(cell.meeting_start, cell.meeting_end)}
          </p>
        </div>
        {s.noMeeting && helper?.phone && (
          <a
            className="lx-btn lx-wabtn"
            href={waLink(helper.phone) + "?text=" + encodeURIComponent(`Hello ${helper.name || helperRole}, ${cell.name} Home Cell did not meet on ${longDate(s.date || lastMeetingDate(cell, today))}.${s.reason ? " Reason: " + s.reason : ""}`)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon n="wa" s={20} /> Also send on WhatsApp to {helper.name || "your " + helperRole}
          </a>
        )}
        <button className="lx-btn" onClick={() => go({ name: "home" })}>
          Back to This week
        </button>
      </div>
    );
  } else if (s.name === "verify") {
    showTabs = false;
    const member = data.memberships.find(m => m.id === s.membership && myCells.some(c=>c.id===m.cell_id));
    const close = () => go({ name: "people" });
    body = member ? (
      <>
        <Header sub={cellById(member.cell_id).name} back="My people" onBack={close} />
        <VerifyMember key={member.id} id={member.id} name={personName(member)} onBack={close}
          onSaved={result => {
            setData(prev => prev && ({ ...prev, memberships: prev.memberships.map(m =>
              m.id === member.id && m.care_members ? { ...m, care_members: {
                ...m.care_members, other_names: result.other_names, surname: result.surname, phone: result.phone,
              }} : m) }));
            go({ name: "people", notice: result.verified ? "Member details verified." : "Details saved. Verification is still pending." });
          }} />
      </>
    ) : <><ScreenTheme /><button className="lx-btn" onClick={close}>Back to My people</button></>;
  } else if (s.name === "people") {
    const list = data.memberships.filter((ms) =>
      myCells.some((c) => c.id === ms.cell_id),
    );
    body = (
      <>
        <Header
          sub={`${myCells.map((c) => c.name).join(", ")} · ${list.length} people`}
        />
        <h1 className="lx-title">My people</h1>
        {s.notice && <p className="lx-notice" role="status">{s.notice}</p>}
        <PeopleList list={list} ctx={ctx} />
        <button className="lx-btn" onClick={() => go({ name: "addPerson" })}>
          <Icon n="plus" s={20} /> Add someone to my cell
        </button>
        {isArea && (
          <button className="lx-rowlink" onClick={() => go({ name: "cells" })}>
            <Icon n="cells" />
            <span>
              <b>All cells in my area</b>
              <small>{areaCells.length} cells</small>
            </span>
            <Icon n="next" s={20} />
          </button>
        )}
      </>
    );
  } else if (s.name === "cells") {
    const month = today.slice(0, 7);
    const monthMeetings = data.meetings.filter(
      (m) =>
        areaCells.some((c) => c.id === m.cell_id) &&
        m.meeting_date.startsWith(month),
    );
    const monthAtt = data.attendance.filter((a) =>
      monthMeetings.some((m) => m.id === a.meeting_id),
    );
    const monthOffering = total(
      data.finances.filter(
        (f) =>
          !f.voided_at &&
          f.kind === "offering" &&
          monthMeetings.some((m) => m.id === f.meeting_id),
      ),
    );
    body = (
      <>
        <Header
          sub={`${areaName(myAreas[0])} · ${areaCells.length} cells`}
          back={isCell ? "My people" : undefined}
          onBack={() => go({ name: "people" })}
        />
        <h1 className="lx-title">Cells</h1>
        <div className="lx-card lx-list">
          {areaCells.map((c) => {
            const leader = leaderOf(c.id);
            const L = lastMeetingDate(c, today);
            const last4 = [0, 7, 14, 21].map((d) => {
              const w = weekView(data, c, addDays(L, -d));
              return w.meeting?.status === "no_meeting"
                ? "No meeting"
                : w.attendance.length
                  ? people(came(w.attendance))
                  : "No report";
            });
            return (
              <div className="lx-person" key={c.id}>
                <span className="lx-av">{initials(c.name)}</span>
                <span className="lx-pt">
                  <b>{c.name}</b>
                  <small>
                    {leader?.name || "Leader not set"} ·{" "}
                    <span style={{ whiteSpace: "nowrap" }}>
                      {longDate(L).split(/[ ,]/)[0]}s{" "}
                      {timeRange(c.meeting_start, c.meeting_end)}
                    </span>
                  </small>
                </span>
                {extras.ready && (
                  <button
                    className="lx-sq"
                    onClick={() => go({ name: "editCell", cellId: c.id })}
                    aria-label={"Edit directions for " + c.name}
                  >
                    <Icon n="pin" />
                  </button>
                )}
                {leader?.phone && (
                  <a
                    className="lx-sq"
                    href={"tel:" + leader.phone}
                    aria-label={"Call " + leader.name}
                  >
                    <Icon n="phone" />
                  </a>
                )}
                {!myCells.some(x=>x.id===c.id) && <details style={{width:"100%",gridColumn:"1 / -1",flexBasis:"100%"}}>
                  <summary style={{padding:"14px 0",cursor:"pointer"}}>Help record a report</summary>
                  <form onSubmit={e=>{
                    e.preventDefault();
                    const reason=String(new FormData(e.currentTarget).get("reason")||"").trim();
                    if(reason.length<5){setError("Give a reason of at least five characters.");return}
                    setAssistance({cell:c.id,reason}); setPickerOpen(true);
                    go({name:"hub",cellId:c.id});
                  }}>
                    <label className="lx-field">Why are you helping {c.name}?
                      <input name="reason" minLength={5} maxLength={500} required />
                    </label>
                    <button className="lx-btn lx-primary">Choose week and record</button>
                  </form>
                </details>}
                <span className="lx-last4" aria-label="Last 4 weeks, newest first">
                  <span className="lx-last4-l">Last 4 weeks:</span>
                  {last4.map((x, i) => (
                    <span key={i} className={"pill" + (x === "No report" ? " none" : "")}>
                      {x}
                    </span>
                  ))}
                </span>
              </div>
            );
          })}
        </div>
        <div className="lx-card lx-soft">
          <p className="lx-small" style={{ margin: 0 }}>
            <b>This month in your area:</b>{" "}
            {monthAtt.length
              ? `${came(monthAtt)} attendances out of ${monthAtt.length} attendance records`
              : "no attendance marked yet"}{" "}
            · {naira(monthOffering)} offering
          </p>
        </div>
        <button className="lx-rowlink" onClick={() => go({ name: "history", area: true })}>
          <Icon n="report" />
          <span>
            <b>Reports by week</b>
            <small>Every cell&rsquo;s recorded weeks, month by month</small>
          </span>
          <Icon n="next" s={20} />
        </button>
      </>
    );
  } else if (s.name === "lang") {
    body = (
      <>
        <Header sub={myName || "Leader"} back={t("This week")} onBack={() => go({ name: "home" })} title={t("Language")} />
        <div className="lx-card lx-lang" role="radiogroup" aria-label="Language">
          {LANGS.map((l) => (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={lang === l.id}
              className={"lx-lang-opt" + (lang === l.id ? " on" : "")}
              onClick={() => setLang(l.id)}
            >
              <b>{l.native}</b>
              {l.native !== l.name && <small>{l.name}</small>}
            </button>
          ))}
        </div>
        <p className="lx-small">
          Buttons and main labels change. Names, messages and reports stay as written. The Yorùbá and Pidgin words are new; tell your Coordinator if any sound wrong.
        </p>
      </>
    );
  } else if (s.name === "checkOn") {
    body = (
      <>
        <Header sub={areaName(myAreas[0])} back="This week" />
        <h1 className="lx-title">Check on</h1>
        <CheckOn cells={areaCells} />
      </>
    );
  } else if (s.name === "photos") {
    body = <PhotosScreen key={s.cellId} cell={cellById(s.cellId)} ctx={ctx} />;
    showTabs = false;
  } else if (s.name === "editCell") {
    body = (
      <EditCellScreen key={s.cellId} cell={cellById(s.cellId)} ctx={ctx} />
    );
    showTabs = false;
  } else if (s.name === "areaMonth") {
    body = (
      <AreaMonthScreen
        areaId={myAreas[0]}
        userId={userId}
        initialMonth={today.slice(0, 7)}
        startWith={s.visit ? "visit" : undefined}
        header={(title, backLabel, onBack) => <Header sub={areaName(myAreas[0])} back={backLabel} onBack={onBack} title={title} />}
        onDone={() => {
          setAreaRev((n) => n + 1);
          go({ name: "home" });
        }}
      />
    );
    showTabs = false;
  } else if (s.name === "areaReport") {
    body = (
      <AreaReportScreen
        key={s.month}
        month={s.month}
        areaId={myAreas[0]}
        ctx={ctx}
      />
    );
    showTabs = false;
  } else if (s.name === "overview") {
    const month = today.slice(0, 7) + "-01";
    const n = numbersFor(data, areaCells, month);
    const per = areaCells
      .map((c) => ({
        c,
        now: numbersFor(data, [c], month).avg,
        before: numbersFor(data, [c], previousMonth(today)).avg,
      }))
      .sort((a, b) => b.now - a.now);
    const max = Math.max(1, ...per.map((p) => p.now));
    const attention = areaCells.filter((c) => {
      const st = areaStatus(data, thisWeek(c));
      const p = per.find((x) => x.c.id === c.id)!;
      return (
        (st.key === "warn" && !myCells.some((x) => x.id === c.id)) ||
        (p.before > 0 && p.now < p.before - 2)
      );
    });
    const checkCount = areaCells.reduce(
      (t, c) => t + missedTwo(data, c.id).people.length,
      0,
    );
    const areaMeetingIds = new Set(
      data.meetings
        .filter((m) => areaCells.some((c) => c.id === m.cell_id))
        .map((m) => m.id),
    );
    const pics = extras.photos
      .filter((p) => p.url && areaMeetingIds.has(p.meeting_id))
      .slice(0, 9);
    body = (
      <>
        <Header
          sub={`${areaName(myAreas[0])} · ${areaCells.length} cells`}
          back="This week"
          title="Area overview"
        />
        <div className="lx-sechead">
          <h2>{monthLabel(month).split(" ")[0]} so far</h2>
          <span className="lx-monthpill">This month</span>
        </div>
        <div className="lx-mtiles">
          <div className="t1">
            <b>
              {n.held} / {n.possible}
            </b>
            <span>Meetings held</span>
          </div>
          <div className="t4">
            <b>{n.avg}</b>
            <span>People each meeting</span>
          </div>
          <div className="t3">
            <b>{n.visitors}</b>
            <span>Visitors</span>
          </div>
          <div className="t2">
            <b>{naira(n.offering)}</b>
            <span>Offering</span>
          </div>
        </div>
        <section className="lx-card lx-barcard">
          <h2>People each meeting, by cell</h2>
          <div className="lx-bars">
            {per.map(({ c, now, before }) => {
              const d = now - before;
              return (
                <div className="lx-bar" key={c.id}>
                  <b>{c.name}</b>
                  <span className="lx-bar-n">
                    {now}
                    {before ? ` · ${d >= 0 ? "▲" : "▼"} ${Math.abs(d)}` : ""}
                  </span>
                  <div className="lx-track">
                    <div
                      className={"lx-fill" + (d < -2 ? " low" : "")}
                      style={{ width: `${Math.round((now / max) * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        <div className="lx-sechead">
          <h2>Needs your attention</h2>
        </div>
        <section className="lx-attn">
          {attention.length ? (
            <>
              {attention.map((c) => {
                const l = leaderOf(c.id);
                const notSent = areaStatus(data, thisWeek(c)).key === "warn";
                const first = (l?.name || "there").split(" ")[0];
                return (
                  <div className="lx-attn-row" key={c.id}>
                    <span>
                      <b>{c.name}</b>
                      <em className={notSent ? "bad" : "warn"}>
                        {notSent ? "Report not sent" : "Fewer people than last month"}
                      </em>
                    </span>
                    {l?.phone && (
                      <a
                        className="lx-wa-sm"
                        href={waShare(
                          notSent
                            ? `Hello ${first}, please send this week's Home Cell report for ${c.name} by Tuesday night. Sign in: https://welfarevbc.netlify.app/home-cell/login`
                            : `Hello ${first}, how is ${c.name} doing? I noticed fewer people this month. Is there anything I can help with?`,
                          l.phone,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Icon n="wa" s={18} /> {notSent ? "Remind" : "Message"}
                      </a>
                    )}
                  </div>
                );
              })}
            </>
          ) : (
            <p className="lx-small lx-muted lx-attn-none">All cells are on track.</p>
          )}
        </section>
        <button className="lx-rowlink" onClick={() => go({ name: "checkOn" })}>
          <Icon n="people" />
          <span>
            <b>
              {checkCount} {checkCount === 1 ? "person" : "people"} to check on
            </b>
            <small>Members who missed the last 2 meetings</small>
          </span>
          <Icon n="next" s={20} />
        </button>
        {pics.length > 0 && (
          <section className="lx-card">
            <h2>Photos from your cells</h2>
            <div className="lx-gallery">
              {pics.map((p) => (
                <a
                  key={p.id}
                  href={p.url!}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <img
                    src={p.url!}
                    alt={p.caption || "Meeting photo"}
                    loading="lazy"
                  />
                </a>
              ))}
            </div>
          </section>
        )}
      </>
    );
  } else if (s.name === "review") {
    body = <ReviewScreen key={s.meetingId} meetingId={s.meetingId} ctx={ctx} />;
    showTabs = false;
  } else if (s.name === "sendBack") {
    body = (
      <SendBackScreen key={s.meetingId} meetingId={s.meetingId} ctx={ctx} />
    );
    showTabs = false;
  } else if (s.name === "approved") {
    const m = data.meetings.find((x) => x.id === s.meetingId);
    const next = reviewQueue.find((x) => x.id !== s.meetingId);
    body = (
      <div className="lx-center-col">
        <div style={{alignSelf:"flex-end"}}><ScreenTheme /></div>
        <div className="lx-bigtick">
          <Icon n="check" s={54} />
        </div>
        <h1 className="lx-title lx-center">APPROVED</h1>
        <p className="lx-lead lx-center">
          {m
            ? `${cellById(m.cell_id)?.name}'s report for ${longDate(m.meeting_date)} is approved.`
            : "The report is approved."}
        </p>
        {next ? (
          <>
            <div className="lx-card lx-soft">
              <p className="lx-small" style={{ margin: 0 }}>
                <b>{reviewQueue.length} more</b> waiting:{" "}
                {cellById(next.cell_id)?.name}
              </p>
            </div>
            <button
              className="lx-btn lx-primary"
              onClick={() => go({ name: "review", meetingId: next.id })}
            >
              Review next <Icon n="next" s={20} />
            </button>
          </>
        ) : null}
        <button className="lx-btn" onClick={() => go({ name: "home" })}>
          Back to This week
        </button>
      </div>
    );
  } else {
    // help
    const helpers = coordinators();
    const contactCard = (title: string, role: string, list: typeof helpers) => (
        <section className="lx-card">
          <h2>{title}</h2>
          {list.length ? (
            list.slice(0, 2).map((c) => (
              <div key={c.user_id} className="lx-help-person">
                <div className="lx-person lx-flat">
                  <span className="lx-av">{initials(c.name || "C")}</span>
                  <span className="lx-pt">
                    <b>{c.name || role}</b>
                    <small>{areaName(c.area_id || "")}</small>
                  </span>
                </div>
                {c.phone ? (
                  <div className="lx-two">
                    <a className="lx-btn lx-primary" href={"tel:" + c.phone}>
                      <Icon n="phone" s={20} /> Call
                    </a>
                    <a
                      className="lx-btn lx-wabtn"
                      href={waLink(c.phone)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Icon n="wa" s={20} /> WhatsApp
                    </a>
                  </div>
                ) : (
                  <p className="lx-small lx-muted">
                    No phone number saved. Ask the church office.
                  </p>
                )}
              </div>
            ))
          ) : (
            <p className="lx-small lx-muted">
              Your {role}&rsquo;s details aren&rsquo;t saved yet. Ask the
              church office.
            </p>
          )}
        </section>
    );
    body = (
      <>
        <Header
          sub={
            isCell && isArea
              ? "Area + Cell Leader"
              : isArea
                ? "Area Leader"
                : "Cell Leader"
          }
        />
        <h1 className="lx-title">Help</h1>
        {myAreaLeader && contactCard("Your Area Leader · call first", "Area Leader", [myAreaLeader])}
        {contactCard(myAreaLeader ? "Your Coordinator" : "Your Coordinator · call first", "Coordinator", helpers)}
        <section className="lx-card">
          <h2>How do I…</h2>
          <details className="lx-more">
            <summary>Record this week&rsquo;s meeting?</summary>
            <p className="lx-small">
              Open <b>This week</b> and tap any item. Each one saves on its own.
              When attendance is done, tap <b>Check and send</b>.
            </p>
          </details>
          <details className="lx-more">
            <summary>Say we didn&rsquo;t meet?</summary>
            <p className="lx-small">
              On <b>This week</b>, tap <b>Not meeting this week?</b> and then{" "}
              write why, then tap <b>Tell my {helperRole}</b>.
            </p>
          </details>
          <details className="lx-more">
            <summary>Fix a mistake I already sent?</summary>
            <p className="lx-small">
              Ask your reviewer to send the report back. Then change it and send
              again.
            </p>
          </details>
          {isArea && (
            <details className="lx-more">
              <summary>Approve a cell&rsquo;s report?</summary>
              <p className="lx-small">
                On <b>This week</b>, tap <b>Review</b>. Check the numbers, then
                tap <b>Approve</b> or <b>Send back</b>.
              </p>
            </details>
          )}
          {data?.pinLogin && (
            <details className="lx-more">
              <summary>Change or reset my PIN?</summary>
              <p className="lx-small">
                Tap <b>Change my PIN</b> below. Forgot it? On the sign-in screen,
                tap <b>Forgot PIN?</b> to get a code by email, or call your
                Coordinator.
              </p>
            </details>
          )}
        </section>
        {data?.pinLogin && (
          <button className="lx-btn" onClick={() => go({ name: "pin" })}>
            <Icon n="lock" s={20} /> Change my PIN
          </button>
        )}
        <button
          className="lx-btn"
          onClick={() => void signOut()}
        >
          Sign out
        </button>
        {!data?.leaderLoginOnly && !(data?.assignments || []).every((a) => a.role === "cell_leader" || a.role === "area_leader") && (
          <p className="lx-small lx-muted lx-center" style={{ margin: 0 }}>
            Need something that isn&rsquo;t here?{" "}
            <a className="lx-inline-link" href="/home-cell?full=1">
              Open the full office
            </a>
          </p>
        )}
        <Alert />
      </>
    );
  }

  function back(cell: Cell) {
    go(
      isArea || (isCell && myCells.length > 1)
        ? { name: "hub", cellId: cell.id }
        : { name: "home" },
    );
  }

  /* ---------- sub-screens with their own state ---------- */
  return (
    <div className={"lx-app" + (dark ? " lx-dark" : "") + (phone ? " ft-lx" : "")}>
      <main className="lx-screen">
        {body}
        {!showTabs && s.name !== "visitors" && <HelpBar />}
      </main>
      {showTabs && <Tabs />}
    </div>
  );
}

/* ---------- screens with their own state live outside LeaderApp so typing is never lost ---------- */
type Ctx = {
  data: WorkspaceData;
  busy: boolean;
  go: (s: Screen) => void;
  back: (c: Cell) => void;
  run: (fn: () => Promise<void>) => Promise<void>;
  runOrQueue: (
    item: LeaderItem & { cellId: string; date: string; label: string },
    fn: () => Promise<void>,
    after: () => void,
  ) => Promise<void>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  post: (b: Record<string, unknown>) => Promise<any>;
  ensureMeeting: (
    w: WeekView,
  ) => Promise<{ id: string; version: number; notes: string | null }>;
  currentWeek: (c: Cell) => WeekView;
  cellById: (id: string) => Cell;
  reviewQueue: Meeting[];
  leaderOf: (id: string) => RoleHolder | undefined;
  Header: (p: {
    sub: string;
    back?: string;
    onBack?: () => void;
    title?: string;
  }) => React.JSX.Element;
  Alert: () => React.JSX.Element | null;
  PersonRow: (p: {
    m: Membership;
    sub: string;
    warn?: boolean;
  }) => React.JSX.Element;
  summary: (w: WeekView) => React.ReactNode;
  extras: Extras;
  setError: (m: string) => void;
  areaName: (id: string) => string;
  userId: string;
};

function PeopleList({ list, ctx }: { list: Membership[]; ctx: Ctx }) {
  const { data, go, PersonRow, cellById } = ctx;
  const checks = useMemberChecks();
  const [q, setQ] = useState("");
  const shown = list
    .filter((m) => checks.matches(m.id) && personName(m).toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => personName(a).localeCompare(personName(b)));
  return (
    <>
      {checks.toolbar}
      <label className="lx-search">
        <span className="lx-sr">Find a name</span>
        <input
          placeholder="Find a name"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      <div className="lx-card lx-list">
        {shown.map((m) => {
          const last = lastCame(data!, m.member_id, m.cell_id);
          const missed = missedTwo(data!, m.cell_id).people.some(
            (p) => p.m.id === m.id,
          );
          const row = checks.byId.get(m.id);
          return (
            <div className="mv-row" key={m.id}>
            <PersonRow
              m={m}
              sub={
                missed
                  ? `Missed 2 · ${last ? "last came " + shortDate(last) : "not seen recently"}`
                  : last
                    ? `Came ${shortDate(last)}`
                    : "No attendance yet"
              }
              warn={missed}
            />
            {row && <div className="mv-pair">
              <span>{cellById(m.cell_id).name}{row.needs_phone ? " · No phone" : ""}</span>
              <button className={row.verified ? "mv-done" : ""}
                aria-label={(row.verified ? "Verified · Edit " : "Verify details for ") + personName(m)}
                onClick={() => go({ name: "verify", membership: m.id })}>
                {row.verified ? "Verified · Edit" : "Verify details"}
              </button>
            </div>}
            </div>
          );
        })}
        {!shown.length && (
          <p className="lx-small lx-muted lx-pad">No one found.</p>
        )}
      </div>
    </>
  );
}

function AttendanceScreen({ cell, ctx }: { cell: Cell; ctx: Ctx }) {
  const {
    data,
    busy,
    go,
    back,
    run,
    post,
    ensureMeeting,
    currentWeek,
    cellById,
    reviewQueue,
    leaderOf,
    Header,
    Alert,
    PersonRow,
    summary,
  } = ctx;
  void [
    busy,
    go,
    back,
    run,
    post,
    ensureMeeting,
    currentWeek,
    cellById,
    reviewQueue,
    leaderOf,
    Header,
    Alert,
    PersonRow,
    summary,
  ];
  const w = currentWeek(cell);
  const people = useMemo(
    () =>
      [
        ...registerMembers(data!.memberships, w.attendance, cell.id, w.meeting?.id)
          .map((m) => ({
            key: "m:" + m.member_id,
            id: m.member_id,
            kind: "member" as const,
            name: personName(m),
          })),
        ...w.visits.map((v) => ({
          key: "v:" + v.id,
          id: v.id,
          kind: "visit" as const,
          name: visitName(v) + " (visitor)",
        })),
      ].sort((a, b) => a.name.localeCompare(b.name)),
    [cell.id, data!.memberships, w.attendance, w.visits, w.meeting?.id],
  );
  const initial: Record<string, string> = {};
  for (const a of w.attendance) {
    if (a.member_id) initial["m:" + a.member_id] = a.status;
    else if (a.visitor_name?.startsWith("visit:"))
      initial["v:" + a.visitor_name.slice(6)] = a.status;
  }
  const [marks, setMarks] = useState<Record<string, string>>(initial);
  // v4.17: Late is no longer offered. An older "late" mark counts and shows as Came, and is kept unless changed.
  const n = (st: string) =>
    people.filter((p) => marks[p.key] === st || (st === "present" && marks[p.key] === "late")).length;
  const unmarked = people.filter((p) => !marks[p.key]).length;
  return (
    <>
      <Header
        sub={`${longDate(w.date)} · ${cell.name}`}
        back="This week"
        onBack={() => back(cell)}
        title="Who came?"
      />
      <Alert />
      {!people.length ? (
        <p className="lx-notice">
          No members are in this cell yet. Add people from <b>My people</b>{" "}
          first.
        </p>
      ) : (
        <>
          <div className="lx-attbar">
            <button
              className="lx-btn"
              onClick={() =>
                setMarks(
                  Object.fromEntries(people.map((p) => [p.key, "present"])),
                )
              }
            >
              <Icon n="check" s={20} /> {t("Everyone came")}
            </button>
            <p className="lx-count">
              <b className="c">{n("present")}</b> {t("came")} ·{" "}
              <b className="a">{n("absent")}</b> {t("absent")}
              {unmarked ? (
                <>
                  {" "}
                  · <b>{unmarked}</b> {t("not marked")}
                </>
              ) : null}
            </p>
          </div>
          <p className="lx-att-hint">{t("Came · Absent · Not marked.")}</p>
          <div className="lx-card lx-list">
            {people.map((p) => (
              <div className="lx-att" key={p.key}>
                <span className="lx-av">{initials(p.name)}</span>
                <b className="lx-an">{p.name}</b>
                <div className="lx-seg" role="radiogroup" aria-label={p.name}>
                  {[
                    ["present", t("Came"), "c"],
                    ["absent", t("Absent"), "a"],
                  ].map(([v, label, cls]) => {
                    const on = marks[p.key] === v || (v === "present" && marks[p.key] === "late");
                    return (
                    <button
                      key={v}
                      role="radio"
                      aria-checked={on}
                      className={on ? "on " + cls : ""}
                      onClick={() => setMarks((x) => ({ ...x, [p.key]: v }))}
                    >
                      {label}
                    </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="lx-stick">
        <button
          className="lx-btn lx-primary"
          disabled={busy || !people.length || unmarked > 0}
          onClick={() => {
            const rows = people.map((p) =>
              p.kind === "member"
                ? { member_id: p.id, status: marks[p.key] }
                : { visit_id: p.id, status: marks[p.key] },
            );
            void ctx.runOrQueue(
              { kind: "attendance", rows, cellId: cell.id, date: w.date, label: `Who came? · ${shortDate(w.date)} · ${cell.name}` },
              async () => {
                const m = await ensureMeeting(w);
                await post({
                  action: "attendance",
                  meeting_id: m.id,
                  version: m.version,
                  notes: m.notes || "",
                  rows,
                });
              },
              () => back(cell),
            );
          }}
        >
          {unmarked ? `Mark everyone (${unmarked} left)` : t("Save")}
        </button>
      </div>
    </>
  );
}

function VisitorForm({ cell, ctx }: { cell: Cell; ctx: Ctx }) {
  const {
    data,
    busy,
    go,
    back,
    run,
    post,
    ensureMeeting,
    currentWeek,
    cellById,
    reviewQueue,
    leaderOf,
    Header,
    Alert,
    PersonRow,
    summary,
  } = ctx;
  void [
    busy,
    go,
    back,
    run,
    post,
    ensureMeeting,
    currentWeek,
    cellById,
    reviewQueue,
    leaderOf,
    Header,
    Alert,
    PersonRow,
    summary,
  ];
  const w = currentWeek(cell);
  const req = useRef("");
  const [f, setF] = useState({
    other_names: "",
    surname: "",
    phone: "",
    email: "",
    whatsapp: "",
    invited_by: "",
    notes: "",
  });
  const [consent, setConsent] = useState<boolean | null>(null);
  const [matches, setMatches] = useState<{
    members: Person[];
    guests: Person[];
  } | null>(null);
  const set =
    (k: keyof typeof f) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setF((x) => ({ ...x, [k]: e.target.value }));
  async function lookup() {
    const q = f.phone.replace(/\s/g, "");
    if (q.replace(/\D/g, "").length < 10) return;
    try {
      const r = await fetch(
        "/api/home-cell/people?q=" + encodeURIComponent(q),
        { cache: "no-store" },
      );
      const x = await r.json();
      if (r.ok && (x.members?.length || x.guests?.length)) setMatches(x);
      else setMatches(null);
    } catch {
      /* the server check still prevents duplicates */
    }
  }
  async function add(existing?: { kind: "member" | "guest"; id: string }) {
    await run(async () => {
      const m = await ensureMeeting(w);
      if (!req.current) req.current = crypto.randomUUID();
      try {
        await post({
          action: "visitor",
          request_id: req.current,
          meeting_id: m.id,
          cell_id: cell.id,
          ...(existing
            ? {
                [existing.kind === "member"
                  ? "member_id"
                  : "guest_submission_id"]: existing.id,
              }
            : {
                ...f,
                contact_consent: consent === true,
                email_opt_in: false,
                sms_opt_in: false,
              }),
        });
      } catch (e) {
        if (
          e instanceof Error &&
          e.message.includes("already in church records")
        )
          await lookup();
        throw e;
      }
      req.current = "";
      go({ name: "visitors", cellId: cell.id });
    });
  }
  const ready =
    f.other_names.trim() &&
    f.surname.trim() &&
    f.phone.replace(/\D/g, "").length >= 10 &&
    consent !== null;
  return (
    <>
      <Header
        sub={`Visitors · ${longDate(w.date)}`}
        back="Back"
        onBack={() => go({ name: "visitors", cellId: cell.id })}
      />
      <h1 className="lx-title">Add a visitor</h1>
      <Alert />
      <label className="lx-field">
        <span>First name</span>
        <input
          value={f.other_names}
          onChange={set("other_names")}
          maxLength={120}
          autoComplete="given-name"
        />
      </label>
      <label className="lx-field">
        <span>Surname</span>
        <input
          value={f.surname}
          onChange={set("surname")}
          maxLength={120}
          autoComplete="family-name"
        />
      </label>
      <label className="lx-field">
        <span>Phone number</span>
        <input
          value={f.phone}
          onChange={set("phone")}
          onBlur={lookup}
          inputMode="tel"
          autoComplete="tel"
          placeholder="0801 234 5678"
        />
      </label>
      {matches && (
        <div className="lx-notice">
          <Icon n="people" s={20} />
          <span>
            <b>Already in our records:</b>
            {[
              ...matches.members.map((p) => ({ p, kind: "member" as const })),
              ...matches.guests.map((p) => ({ p, kind: "guest" as const })),
            ]
              .slice(0, 3)
              .map(({ p, kind }) => (
                <span key={p.id} className="lx-match">
                  {p.other_names} {p.surname}{" "}
                  <button
                    className="lx-link"
                    disabled={busy}
                    onClick={() => add({ kind, id: p.id })}
                  >
                    Use this person
                  </button>
                </span>
              ))}
          </span>
        </div>
      )}
      <div className="lx-field">
        <span>Can the church call or WhatsApp them?</span>
        <div
          className="lx-yn"
          role="radiogroup"
          aria-label="Contact permission"
        >
          <button
            role="radio"
            aria-checked={consent === true}
            className={consent === true ? "on" : ""}
            onClick={() => setConsent(true)}
          >
            Yes
          </button>
          <button
            role="radio"
            aria-checked={consent === false}
            className={consent === false ? "on no" : ""}
            onClick={() => setConsent(false)}
          >
            No
          </button>
        </div>
      </div>
      <details className="lx-more">
        <summary>More details (optional)</summary>
        <label className="lx-field">
          <span>Email</span>
          <input value={f.email} onChange={set("email")} inputMode="email" />
        </label>
        <label className="lx-field">
          <span>WhatsApp number</span>
          <input
            value={f.whatsapp}
            onChange={set("whatsapp")}
            inputMode="tel"
          />
        </label>
        <label className="lx-field">
          <span>Who invited them?</span>
          <input
            value={f.invited_by}
            onChange={set("invited_by")}
            maxLength={400}
          />
        </label>
        <label className="lx-field">
          <span>Notes</span>
          <textarea
            value={f.notes}
            onChange={set("notes")}
            maxLength={2000}
            rows={2}
          />
        </label>
      </details>
      <div className="lx-stick">
        <button
          className="lx-btn lx-primary"
          disabled={busy || !ready}
          onClick={() => add()}
        >
          {ready ? "Add visitor" : "Fill name, phone and the Yes/No question"}
        </button>
      </div>
    </>
  );
}

function MoneyScreen({
  cell,
  kind,
  ctx,
}: {
  cell: Cell;
  kind: Kind;
  ctx: Ctx;
}) {
  const {
    data,
    busy,
    go,
    back,
    run,
    post,
    ensureMeeting,
    currentWeek,
    cellById,
    reviewQueue,
    leaderOf,
    Header,
    Alert,
    PersonRow,
    summary,
  } = ctx;
  void [
    busy,
    go,
    back,
    run,
    post,
    ensureMeeting,
    currentWeek,
    cellById,
    reviewQueue,
    leaderOf,
    Header,
    Alert,
    PersonRow,
    summary,
  ];
  const w = currentWeek(cell);
  const rows = w.money[kind];
  const [amount, setAmount] = useState("");
  const [what, setWhat] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  const value = Number(amount.replace(/[^\d.]/g, ""));
  const question =
    kind === "offering"
      ? "How much offering was collected?"
      : kind === "dues"
        ? "How much was paid in dues?"
        : "How much was spent?";
  const describe =
    kind === "offering"
      ? "Offering"
      : kind === "dues"
        ? what.trim()
          ? `Dues: ${what.trim()}`
          : "Dues"
        : what.trim();
  const ok = value > 0 && (kind !== "expense" || what.trim().length >= 3);
  return (
    <>
      <Header
        sub={longDate(w.date)}
        back="This week"
        onBack={() => back(cell)}
      />
      <h1 className="lx-title">{KIND_LABEL[kind]}</h1>
      <Alert />
      {rows.length > 0 && (
        <div className="lx-card lx-list">
          {rows.map((r) => (
            <div key={r.id}>
              <div className="lx-line">
                <span>{r.description || KIND_LABEL[kind]}</span>
                <b>{naira(Number(r.amount))}</b>
                <button
                  className="lx-link"
                  onClick={() => {
                    setRemoving(r.id);
                    setWhy("");
                  }}
                >
                  Remove
                </button>
              </div>
              {removing === r.id && (
                <div className="lx-remove">
                  <label className="lx-field">
                    <span>Why remove it?</span>
                    <input
                      value={why}
                      onChange={(e) => setWhy(e.target.value)}
                      placeholder="e.g. Typed the wrong amount"
                    />
                  </label>
                  <div className="lx-two">
                    <button
                      className="lx-btn"
                      onClick={() => setRemoving(null)}
                    >
                      Keep it
                    </button>
                    <button
                      className="lx-btn lx-danger"
                      disabled={busy || why.trim().length < 5}
                      onClick={() =>
                        run(async () => {
                          await post({
                            action: "void_finance",
                            meeting_id: w.meeting!.id,
                            version: w.meeting!.version,
                            finance_id: r.id,
                            reason: why.trim(),
                          });
                          setRemoving(null);
                        })
                      }
                    >
                      Remove
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
          <div className="lx-line lx-total">
            <span>Total</span>
            <b>{naira(total(rows))}</b>
          </div>
        </div>
      )}
      <label className="lx-field">
        <span>{rows.length ? "Add more?" : question}</span>
        <div className="lx-money">
          <span>₦</span>
          <input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0"
            aria-label="Amount in naira"
          />
        </div>
      </label>
      {kind !== "offering" && (
        <label className="lx-field">
          <span>
            {kind === "dues" ? (
              <>
                Who paid? <i>(optional)</i>
              </>
            ) : (
              "What was it for?"
            )}
          </span>
          <input
            value={what}
            onChange={(e) => setWhat(e.target.value)}
            maxLength={300}
            placeholder={
              kind === "dues" ? "e.g. Kemi, John" : "e.g. Refreshments"
            }
          />
        </label>
      )}
      {!rows.length && (
        <button className="lx-btn" onClick={() => back(cell)}>
          No {KIND_LABEL[kind].toLowerCase()} this week
        </button>
      )}
      <div className="lx-stick">
        <button
          className="lx-btn lx-primary"
          disabled={busy || !ok}
          onClick={() => {
            const amount = Math.round(value * 100) / 100;
            void ctx.runOrQueue(
              {
                kind: "finance",
                type: kind as "offering" | "dues" | "expense",
                amount,
                description: describe,
                cellId: cell.id,
                date: w.date,
                label: `${KIND_LABEL[kind]} ${naira(amount)} · ${shortDate(w.date)} · ${cell.name}`,
              },
              async () => {
                const m = await ensureMeeting(w);
                await post({
                  action: "finance",
                  meeting_id: m.id,
                  version: m.version,
                  kind,
                  amount,
                  description: describe,
                });
              },
              () => back(cell),
            );
          }}
        >
          Save
        </button>
      </div>
    </>
  );
}

/* v4.15: a leader's history of recorded weeks, month by month, with what was sent and its status. */
const HISTORY_STATUS: Record<string, [string, string]> = {
  approved: ["Approved", "ok"],
  submitted: ["Waiting for approval", ""],
  correction_requested: ["Sent back", "warn"],
  draft: ["Started, not sent", "warn"],
  no_meeting: ["No meeting", ""],
};
function HistoryScreen({
  ctx,
  cells,
  canOpen,
  open,
}: {
  ctx: Ctx;
  cells: Cell[];
  canOpen: (c: Cell, date: string) => boolean;
  open: (c: Cell, date: string) => void;
}) {
  const { Header, go } = ctx;
  const today = todayIso();
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(today.slice(0, 7) + "-15T12:00:00Z");
    d.setUTCMonth(d.getUTCMonth() - i);
    return d.toISOString().slice(0, 7) + "-01";
  });
  const [month, setMonth] = useState(months[0]);
  const [state, setState] = useState<{ month: string; data: WorkspaceData | null; error: string }>({ month: "", data: null, error: "" });
  useEffect(() => {
    const ac = new AbortController();
    fetchMonth(month, ac.signal)
      .then((r) => setState({ month, data: r.data, error: "" }))
      .catch((e) => {
        if (!ac.signal.aborted) setState({ month, data: null, error: e instanceof Error ? e.message : "Could not load this month." });
      });
    return () => ac.abort();
  }, [month]);
  const ids = new Set(cells.map((c) => c.id));
  const d = state.month === month ? state.data : null;
  const loading = state.month !== month;
  const rows = d
    ? d.meetings
        .filter((m) => ids.has(m.cell_id))
        .sort((a, b) => (a.meeting_date < b.meeting_date ? 1 : -1))
        .map((m) => {
          const cell = cells.find((c) => c.id === m.cell_id)!;
          const w = weekView(d, cell, m.meeting_date);
          return { m, cell, w };
        })
    : [];
  const many = cells.length > 1;
  function download() {
    const head = ["Date", "Cell", "Status", "Came", "Absent", "Visitors", "Offering", "Dues", "Expenses", "Leader's note"];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = rows.map(({ m, cell, w }) =>
      [m.meeting_date, cell.name, (HISTORY_STATUS[m.status] || [m.status])[0], came(w.attendance), absent(w.attendance), w.visits.length, total(w.money.offering), total(w.money.dues), total(w.money.expense), m.notes || ""].map(esc).join(","),
    );
    const blob = new Blob(["\ufeff" + [head.map(esc).join(","), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `home-cell-reports-${month.slice(0, 7)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  return (
    <>
      <Header sub="Your records" back="Back" onBack={() => go({ name: "home" })} />
      <h1 className="lx-title">My sent reports</h1>
      <label className="lx-field lx-weekpick">
        <span>Month</span>
        <select value={month} onChange={(e) => setMonth(e.target.value)}>
          {months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </select>
      </label>
      {state.error && !loading && (
        <p className="lx-alert" role="alert">
          {state.error}
        </p>
      )}
      {loading && <p className="lx-small lx-muted">Loading {monthLabel(month)}…</p>}
      {!loading && !state.error && !rows.length && (
        <p className="lx-notice">
          <Icon n="info" s={18} />
          <span>Nothing recorded in {monthLabel(month)}.</span>
        </p>
      )}
      {rows.map(({ m, cell, w }) => {
        const [label, cls] = HISTORY_STATUS[m.status] || [m.status, ""];
        const back = d!.corrections.filter((c) => c.meeting_id === m.id).sort((a, b) => (a.requested_at < b.requested_at ? 1 : -1))[0];
        const names = (st: (x: string) => boolean) =>
          w.attendance
            .filter((a) => a.member_id && st(a.status))
            .map((a) => {
              const mm = d!.memberships.find((x) => x.member_id === a.member_id);
              return mm ? personName(mm) : "Previously recorded member";
            });
        const present = names((x) => x !== "absent"), away = names((x) => x === "absent");
        return (
          <details className="lx-card lx-hist" key={m.id}>
            <summary>
              <span className="lx-hist-t">
                <b>{longDate(m.meeting_date)}</b>
                {many && <small>{cell.name}</small>}
                {m.status !== "no_meeting" && (
                  <small>
                    {people(came(w.attendance))} came · {w.visits.length} visitor{w.visits.length === 1 ? "" : "s"} · {naira(total(w.money.offering))} offering
                  </small>
                )}
              </span>
              <span className={"lx-chip " + cls}>{label}</span>
            </summary>
            <div className="lx-hist-b">
              {back && m.status === "correction_requested" && (
                <p className="lx-notice lx-warn">
                  <span>
                    <b>What to fix:</b> {back.reason}
                  </span>
                </p>
              )}
              {m.status === "no_meeting" ? (
                <p className="lx-small">{m.notes ? `Reason: ${m.notes}` : "No reason given."}</p>
              ) : (
                <>
                  <p className="lx-small"><b>Came ({present.length}):</b> {present.join(", ") || "None"}</p>
                  <p className="lx-small"><b>Absent ({away.length}):</b> {away.join(", ") || "None"}</p>
                  <p className="lx-small"><b>Visitors:</b> {w.visits.map(visitName).join(", ") || "None"}</p>
                  <p className="lx-small">
                    <b>Money:</b> offering {naira(total(w.money.offering))} · dues {naira(total(w.money.dues))} · expenses {naira(total(w.money.expense))}
                  </p>
                  {m.notes && <p className="lx-small"><b>Your note:</b> {m.notes}</p>}
                </>
              )}
              {m.submitted_at && (
                <p className="lx-small lx-muted">Sent {new Date(m.submitted_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" })}</p>
              )}
              {editable(m) && canOpen(cell, m.meeting_date) ? (
                <button className="lx-btn" onClick={() => open(cell, m.meeting_date)}>
                  Open this week to {m.status === "correction_requested" ? "fix it" : "finish it"}
                </button>
              ) : m.status === "approved" ? (
                <p className="lx-small lx-muted">Approved reports are locked. If something is wrong, ask your Area Leader to send it back.</p>
              ) : editable(m) ? (
                <p className="lx-small lx-muted">This week is too far back to change here. Ask your Coordinator.</p>
              ) : null}
            </div>
          </details>
        );
      })}
      {rows.length > 0 && (
        <button className="lx-btn" onClick={download}>
          <Icon n="out" s={20} /> Download {monthLabel(month)} as a spreadsheet (CSV)
        </button>
      )}
    </>
  );
}

/* v4.15: a PIN-signed-in leader changes their own four-digit PIN. */
function PinScreen({ ctx }: { ctx: Ctx }) {
  const { go, Header } = ctx;
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const digits = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.value.replace(/\D/g, "").slice(0, 4) });
  const mismatch = f.again.length === 4 && f.next !== f.again;
  const ready = f.current.length === 4 && f.next.length === 4 && f.next === f.again && !busy;
  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/home-cell/pin/change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current: f.current, next: f.next }),
      });
      const j = await r.json().catch(() => ({}));
      setMsg({ ok: r.ok, text: j.message || (r.ok ? "PIN changed." : "Your PIN could not be changed.") });
      if (r.ok) setF({ current: "", next: "", again: "" });
    } catch {
      setMsg({ ok: false, text: "No connection. Check your data and try again." });
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Header sub="Your sign-in" back="Help" onBack={() => go({ name: "help" })} />
      <h1 className="lx-title">Change my PIN</h1>
      <p className="lx-small lx-muted" style={{ margin: 0 }}>
        Choose four digits only you know. Avoid 0000, 1234 or your birthday.
      </p>
      {msg && (
        <p className={msg.ok ? "lx-notice" : "lx-alert"} role={msg.ok ? "status" : "alert"}>
          {msg.text}
        </p>
      )}
      <label className="lx-field">
        <span>Current PIN</span>
        <input type="password" inputMode="numeric" autoComplete="current-password" pattern="[0-9]*" value={f.current} onChange={digits("current")} />
      </label>
      <label className="lx-field">
        <span>New PIN</span>
        <input type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]*" value={f.next} onChange={digits("next")} />
      </label>
      <label className="lx-field">
        <span>New PIN again</span>
        <input type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]*" value={f.again} onChange={digits("again")} aria-invalid={mismatch} />
      </label>
      {mismatch && (
        <p className="lx-alert" role="alert">
          The two new PINs don&rsquo;t match.
        </p>
      )}
      <div className="lx-stick">
        <button className="lx-btn lx-primary" disabled={!ready} onClick={save}>
          {busy ? "Saving…" : ready ? "Save new PIN" : "Fill all three boxes"}
        </button>
      </div>
    </>
  );
}

function SendScreen({ cell, ctx }: { cell: Cell; ctx: Ctx }) {
  const {
    data,
    busy,
    go,
    back,
    run,
    post,
    ensureMeeting,
    currentWeek,
    cellById,
    reviewQueue,
    leaderOf,
    Header,
    Alert,
    PersonRow,
    summary,
  } = ctx;
  void [
    busy,
    go,
    back,
    run,
    post,
    ensureMeeting,
    currentWeek,
    cellById,
    reviewQueue,
    leaderOf,
    Header,
    Alert,
    PersonRow,
    summary,
  ];
  const w = currentWeek(cell);
  const [note, setNote] = useState(w.meeting?.notes || "");
  return (
    <>
      <Header
        sub={longDate(w.date)}
        back="This week"
        onBack={() => back(cell)}
      />
      <h1 className="lx-title">Check and send</h1>
      <Alert />
      {w.correction && (
        <p className="lx-notice lx-warn">
          <Icon n="ret" s={20} />
          <span>
            <b>Sent back:</b> “{w.correction}”
          </span>
        </p>
      )}
      {summary(w)}
      <label className="lx-field">
        <span>
          Anything to tell your reviewer? <i>(optional)</i>
        </span>
        <textarea
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={2000}
        />
      </label>
      <div className="lx-stick">
        <button
          className="lx-btn lx-primary"
          disabled={busy || !w.attendance.length}
          onClick={() =>
            run(async () => {
              let m = w.meeting!;
              if ((m.notes || "") !== note) {
                m = await post({
                  action: "attendance",
                  meeting_id: m.id,
                  version: m.version,
                  notes: note,
                  rows: w.attendance.map((a) =>
                    a.member_id
                      ? { member_id: a.member_id, status: a.status }
                      : {
                          visit_id: a.visitor_name!.slice(6),
                          status: a.status,
                        },
                  ),
                });
              }
              await post({
                action: "submit",
                meeting_id: m.id,
                version: m.version,
              });
              go({ name: "sent", cellId: cell.id });
            })
          }
        >
          <Icon n="send" s={20} /> Send for approval
        </button>
      </div>
    </>
  );
}

function ReviewScreen({ meetingId, ctx }: { meetingId: string; ctx: Ctx }) {
  const {
    data,
    busy,
    go,
    back,
    run,
    post,
    ensureMeeting,
    currentWeek,
    cellById,
    reviewQueue,
    leaderOf,
    Header,
    Alert,
    PersonRow,
    summary,
  } = ctx;
  void [
    busy,
    go,
    back,
    run,
    post,
    ensureMeeting,
    currentWeek,
    cellById,
    reviewQueue,
    leaderOf,
    Header,
    Alert,
    PersonRow,
    summary,
  ];
  const m = data!.meetings.find((x) => x.id === meetingId);
  if (!m) return <><ScreenTheme /><p className="lx-lead">This report is no longer waiting.</p></>;
  const cell = cellById(m.cell_id);
  const w = weekView(data!, cell, m.meeting_date);
  const pos = reviewQueue.findIndex((x) => x.id === m.id) + 1;
  const leader = leaderOf(cell.id);
  const canApprove = data!.approvable?.includes(m.id);
  return (
    <>
      <Header
        sub={`${cell.name} · ${longDate(m.meeting_date)}`}
        back="This week"
        title="Check the report"
      />
      <Alert />
      <div className="lx-who">
        <span className="lx-ainit t1" aria-hidden="true">
          {(leader?.name || cell.name)
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((x) => x[0]!.toUpperCase())
            .join("")}
        </span>
        <span className="lx-pt">
          <b>{leader?.name || "The cell leader"}</b>
          <small>
            Cell Leader
            {m.submitted_at
              ? ` · sent ${new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(m.submitted_at))}`
              : ""}
            {reviewQueue.length > 1 ? ` · ${pos || 1} of ${reviewQueue.length}` : ""}
          </small>
        </span>
        <span className="lx-chip wait">{canApprove ? "Waiting for you" : "Waiting"}</span>
      </div>
      <div className="lx-mtiles">
        <div className="t3">
          <b>{came(w.attendance)}</b>
          <span>Came</span>
        </div>
        <div className="t2">
          <b>{absent(w.attendance)}</b>
          <span>Absent</span>
        </div>
        <div className="t4">
          <b>{w.visits.length}</b>
          <span>{w.visits.length === 1 ? "Visitor" : "Visitors"}</span>
        </div>
        <div className="t1">
          <b>{ctx.extras.photos.filter((p) => p.meeting_id === m.id && p.url).length}</b>
          <span>Photos</span>
        </div>
      </div>
      <div className="lx-card lx-kv">
        {w.visits.length > 0 && (
          <div>
            <span>Visitors</span>
            <b>{w.visits.map(visitName).join(", ")}</b>
          </div>
        )}
        {(["offering", "dues", "expense"] as Kind[]).map((k) => (
          <div key={k}>
            <span>{k === "expense" ? "Expenses" : KIND_LABEL[k]}</span>
            <b>{w.money[k].length ? naira(total(w.money[k])) : "None"}</b>
          </div>
        ))}
        <div>
          <span>Notes</span>
          <b>{m.notes || "None"}</b>
        </div>
      </div>
      {ctx.extras.photos.some((p) => p.meeting_id === m.id && p.url) && (
        <section className="lx-card">
          <h2>Photos</h2>
          <div className="lx-gallery">
            {ctx.extras.photos
              .filter((p) => p.meeting_id === m.id && p.url)
              .map((p) => (
                <a
                  key={p.id}
                  href={p.url!}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <img
                    src={p.url!}
                    alt={p.caption || "Meeting photo"}
                    loading="lazy"
                  />
                </a>
              ))}
          </div>
        </section>
      )}
      {!canApprove && (
        <p className="lx-notice">
          <Icon n="info" s={20} />
          <span>
            You can send this back, but approval is for the Area Leader.
          </span>
        </p>
      )}
      <div className="lx-stick">
        <div className="lx-two">
          <button
            className="lx-btn lx-sendback"
            disabled={busy}
            onClick={() => go({ name: "sendBack", meetingId: m.id })}
          >
            Send back
          </button>
          <button
            className="lx-btn lx-primary"
            disabled={busy || !canApprove}
            onClick={() =>
              run(async () => {
                await post({
                  action: "approve",
                  meeting_id: m.id,
                  version: m.version,
                });
                go({ name: "approved", meetingId: m.id });
              })
            }
          >
            Approve
          </button>
        </div>
      </div>
    </>
  );
}

function SendBackScreen({ meetingId, ctx }: { meetingId: string; ctx: Ctx }) {
  const {
    data,
    busy,
    go,
    back,
    run,
    post,
    ensureMeeting,
    currentWeek,
    cellById,
    reviewQueue,
    leaderOf,
    Header,
    Alert,
    PersonRow,
    summary,
  } = ctx;
  void [
    busy,
    go,
    back,
    run,
    post,
    ensureMeeting,
    currentWeek,
    cellById,
    reviewQueue,
    leaderOf,
    Header,
    Alert,
    PersonRow,
    summary,
  ];
  const m = data!.meetings.find((x) => x.id === meetingId);
  const [reason, setReason] = useState("");
  if (!m) return <><ScreenTheme /><p className="lx-lead">This report is no longer waiting.</p></>;
  const cell = cellById(m.cell_id);
  const leader = leaderOf(cell.id);
  const first = (leader?.name || "the leader").split(" ")[0];
  return (
    <>
      <Header
        sub={`${cell.name} · ${longDate(m.meeting_date)}`}
        back="Report"
        onBack={() => go({ name: "review", meetingId })}
      />
      <h1 className="lx-title">Send back</h1>
      <Alert />
      <label className="lx-field">
        <span>What should {first} fix?</span>
        <textarea
          rows={4}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={2000}
        />
        <small className="lx-hint">
          {first} will see this message at the top of the report.
        </small>
      </label>
      <div className="lx-stick">
        <button
          className="lx-btn lx-primary"
          disabled={busy || reason.trim().length < 5}
          onClick={() =>
            run(async () => {
              await post({
                action: "correction",
                meeting_id: m.id,
                version: m.version,
                reason: reason.trim(),
              });
              go({ name: "home" });
            })
          }
        >
          <Icon n="ret" s={20} /> Send back to {first}
        </button>
      </div>
    </>
  );
}

// keep unused-import lint quiet for helpers referenced only in some roles
void sameWeek;

/* ---------- v4.14 screens ---------- */
async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => bad(Error("That file isn't a photo we can read."));
      i.src = url;
    });
    const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((ok, bad) =>
      canvas.toBlob(
        (b) => (b ? ok(b) : bad(Error("Couldn't prepare the photo."))),
        "image/jpeg",
        0.78,
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

function PhotosScreen({ cell, ctx }: { cell: Cell; ctx: Ctx }) {
  const {
    busy,
    back,
    run,
    ensureMeeting,
    currentWeek,
    Header,
    Alert,
    extras,
    setError,
  } = ctx;
  const w = currentWeek(cell);
  const photos = w.meeting
    ? extras.photos.filter((p) => p.meeting_id === w.meeting!.id)
    : [];
  const [caption, setCaption] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const locked = !editable(w.meeting);
  async function add(file: File) {
    await run(async () => {
      const blob = await shrink(file);
      if (blob.size > 2 * 1024 * 1024)
        throw Error(
          "That photo is too large even after shrinking. Try another one.",
        );
      const m = await ensureMeeting(w);
      const form = new FormData();
      form.append(
        "file",
        new File([blob], "photo.jpg", { type: "image/jpeg" }),
      );
      form.append("meeting_id", m.id);
      form.append("caption", caption.trim());
      const r = await fetch("/api/home-cell/photos", {
        method: "PUT",
        body: form,
      });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(plainError(String(x.message || "")));
    });
  }
  return (
    <>
      <Header
        sub={longDate(w.date)}
        back="This week"
        onBack={() => back(cell)}
      />
      <h1 className="lx-title">Photos</h1>
      <Alert />
      <p className="lx-lead">
        Up to 3 photos from the meeting. Your Area Leader and the Coordinator
        will see them.
      </p>
      <div className="lx-photos">
        {[0, 1, 2].map((i) => {
          const p = photos[i];
          return p ? (
            <div className="lx-photo has" key={p.id}>
              {p.url ? (
                <img src={p.url} alt={p.caption || "Meeting photo"} />
              ) : (
                <span>Photo saved</span>
              )}
              {!locked && (
                <button
                  aria-label={"Remove photo " + (i + 1)}
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const r = await fetch(
                        "/api/home-cell/photos?photo=" + p.id,
                        { method: "DELETE" },
                      );
                      const x = await r.json().catch(() => ({}));
                      if (!r.ok)
                        throw Error(plainError(String(x.message || "")));
                    })
                  }
                >
                  ×
                </button>
              )}
            </div>
          ) : (
            <button
              className="lx-photo"
              key={"empty" + i}
              disabled={busy || locked || photos.length !== i}
              onClick={() => input.current?.click()}
            >
              <span>
                <Icon n="plus" s={28} />
                <br />
                Add photo
              </span>
            </button>
          );
        })}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (!f.type.startsWith("image/")) return setError("Choose a photo.");
          void add(f);
        }}
      />
      {!locked && photos.length < 3 && (
        <label className="lx-field">
          <span>
            What&rsquo;s happening in the photo? <i>(optional)</i>
          </span>
          <input
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            maxLength={300}
            placeholder="e.g. Praise time"
          />
        </label>
      )}
      {locked && (
        <p className="lx-notice">
          <Icon n="info" s={20} />
          <span>
            This report has been sent, so photos can&rsquo;t be changed.
          </span>
        </p>
      )}
      <p className="lx-small lx-muted" style={{ margin: 0 }}>
        Photos are made smaller on your phone before sending, so they use little
        data.
      </p>
      <div className="lx-stick">
        <button className="lx-btn lx-primary" onClick={() => back(cell)}>
          <Icon n="check" s={20} /> Done
        </button>
      </div>
    </>
  );
}

function EditCellScreen({ cell, ctx }: { cell: Cell; ctx: Ctx }) {
  const { busy, go, run, Header, Alert, extras } = ctx;
  const d = extras.directions[cell.id];
  const [address, setAddress] = useState(cell.address || "");
  const [landmark, setLandmark] = useState(d?.landmark || "");
  const [map, setMap] = useState(d?.map_url || "");
  return (
    <>
      <Header
        sub={cell.name}
        back="Cells"
        onBack={() => go({ name: "cells" })}
      />
      <h1 className="lx-title">Where it meets</h1>
      <Alert />
      <label className="lx-field">
        <span>Street address</span>
        <input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          maxLength={600}
        />
      </label>
      <label className="lx-field">
        <span>How to find it</span>
        <textarea
          rows={3}
          value={landmark}
          onChange={(e) => setLandmark(e.target.value)}
          maxLength={600}
          placeholder="e.g. Behind the market car park. White gate with a mango tree."
        />
      </label>
      <label className="lx-field">
        <span>
          Google Maps link <i>(optional)</i>
        </span>
        <input
          value={map}
          onChange={(e) => setMap(e.target.value)}
          maxLength={500}
          inputMode="url"
          placeholder="https://maps.app.goo.gl/…"
        />
        <small className="lx-hint">
          In Google Maps, drop a pin on the house, tap Share, then Copy link.
        </small>
      </label>
      <div className="lx-stick">
        <button
          className="lx-btn lx-primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const r = await fetch("/api/home-cell/directions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  cell_id: cell.id,
                  address,
                  landmark,
                  map_url: map,
                }),
              });
              const x = await r.json().catch(() => ({}));
              if (!r.ok) throw Error(plainError(String(x.message || "")));
              go({ name: "cells" });
            })
          }
        >
          Save
        </button>
      </div>
    </>
  );
}

function AreaReportScreen({
  month,
  areaId,
  ctx,
}: {
  month: string;
  areaId: string;
  ctx: Ctx;
}) {
  const [revision, setRevision] = useState(0);
  const monthly = useMonthlyReport(month, revision);
  const { Header } = ctx;
  if (!monthly.value)
    return (
      <>
        <Header
          sub="Monthly report"
          back="This week"
          onBack={() => ctx.go({ name: "home" })}
        />
        <h1 className="lx-title">{monthLabel(month)}</h1>
        {monthly.error ? (
          <>
            <p role="alert">{monthly.error}</p>
            <button className="lx-btn" onClick={monthly.retry}>
              Retry loading month
            </button>
          </>
        ) : (
          <p role="status">Loading the complete month…</p>
        )}
      </>
    );
  return (
    <AreaReportForm
      month={month}
      areaId={areaId}
      ctx={{ ...ctx, data: monthly.value.data, extras: monthly.value.extras }}
      refreshMonth={() => setRevision((n) => n + 1)}
    />
  );
}
function AreaReportForm({
  month,
  areaId,
  ctx,
  refreshMonth,
}: {
  month: string;
  areaId: string;
  ctx: Ctx;
  refreshMonth: () => void;
}) {
  const { data, busy, go, run, Header, Alert, extras, areaName } = ctx;
  const report: AreaReport | undefined = extras.areaReports.find(
    (r) => r.area_id === areaId && r.report_month === month,
  );
  const cells = data.cells.filter((c) => c.area_id === areaId);
  const n = numbersFor(data, cells, month);
  const [notes, setNotes] = useState({
    high: report?.notes.high || "",
    concern: report?.notes.concern || "",
    prayer: report?.notes.prayer || "",
    care: report?.notes.care || "",
  });
  const status = report?.status || "none";
  const canEdit =
    status === "none" ||
    status === "draft" ||
    status === "correction_requested";
  async function save(action: "save" | "submit") {
    await run(async () => {
      const r = await fetch("/api/home-cell/area-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          area_id: areaId,
          report_month: month,
          version: report?.version ?? null,
          notes,
        }),
      });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(plainError(String(x.message || "")));
      refreshMonth();
    });
  }
  const field = (k: keyof typeof notes, label: string, hint: string) => (
    <label className="lx-field" key={k}>
      <span>
        {label} {hint && <i>({hint})</i>}
      </span>
      <textarea
        rows={3}
        value={notes[k]}
        disabled={!canEdit}
        onChange={(e) => setNotes((x) => ({ ...x, [k]: e.target.value }))}
        maxLength={3000}
      />
    </label>
  );
  const due = reportDue(month);
  const [year, monthNumber] = todayIso().split("-").map(Number);
  const oldestMonth = new Date(Date.UTC(year, monthNumber - 25, 1))
    .toISOString()
    .slice(0, 10);
  return (
    <>
      <Header
        sub={`${areaName(areaId)} · monthly report`}
        back="This week"
        onBack={() => go({ name: "home" })}
      />
      <h1 className="lx-title">{monthLabel(month)}</h1>
      <Alert />
      <div className="lx-two">
        <button
          className="lx-btn"
          disabled={month <= oldestMonth}
          onClick={() =>
            go({ name: "areaReport", month: previousMonth(month) })
          }
        >
          <Icon n="back" s={18} /> Earlier
        </button>
        <button
          className="lx-btn"
          disabled={
            month >= previousMonth(new Date().toISOString().slice(0, 10))
          }
          onClick={() =>
            go({
              name: "areaReport",
              month: (() => {
                const [y, mo] = month.split("-").map(Number);
                return (
                  new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7) + "-01"
                );
              })(),
            })
          }
        >
          Later <Icon n="next" s={18} />
        </button>
      </div>
      {status === "submitted" && (
        <div className="lx-statusbox warn">
          <Icon n="send" s={20} />
          <span>
            <b>Sent to the Coordinator.</b> You&rsquo;ll see here when
            it&rsquo;s approved.
          </span>
        </div>
      )}
      {status === "approved" && (
        <div className="lx-statusbox ok">
          <Icon n="check" s={20} />
          <span>
            <b>Approved by the Coordinator.</b>
          </span>
        </div>
      )}
      {status === "correction_requested" && (
        <div className="lx-statusbox info">
          <Icon n="ret" s={20} />
          <span>
            <b>Sent back:</b> “{report?.review_reason}”
          </span>
        </div>
      )}
      {canEdit && (
        <p className="lx-small lx-muted" style={{ margin: 0 }}>
          Due by {longDate(due)}.
        </p>
      )}
      <section className="lx-card lx-list">
        <div className="lx-line">
          <span>Meetings held</span>
          <b>
            {n.held} of {n.possible}
          </b>
        </div>
        <div className="lx-line">
          <span>People each meeting</span>
          <b>{n.avg} on average</b>
        </div>
        <div className="lx-line">
          <span>Visitors</span>
          <b>{n.visitors}</b>
        </div>
        <div className="lx-line">
          <span>Offering · dues</span>
          <b>
            {naira(n.offering)} · {naira(n.dues)}
          </b>
        </div>
        <div className="lx-line">
          <span>Spent</span>
          <b>{naira(n.expense)}</b>
        </div>
      </section>
      <p className="lx-small lx-muted" style={{ margin: "-6px 0 0" }}>
        These numbers fill in from your cells&rsquo; weekly reports.
      </p>
      <section className="lx-card lx-plain">
        <span className="lx-label">WHAT THE COORDINATOR SHOULD KNOW</span>
        {field("high", "Good news", "growth, testimonies, visitors who stayed")}
        {field("concern", "Concerns", "missed meetings, problems")}
        {field("prayer", "Prayer points", "")}
        {field("care", "People who need a pastor's visit", "name and cell")}
      </section>
      {canEdit && (
        <div className="lx-stick">
          <div className="lx-two">
            <button
              className="lx-btn"
              disabled={busy}
              onClick={() => save("save")}
            >
              Save for later
            </button>
            <button
              className="lx-btn lx-primary"
              disabled={busy}
              onClick={() => save("submit")}
            >
              <Icon n="send" s={20} />{" "}
              {status === "correction_requested" ? "Send again" : "Send"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/* v4.18: greeting, initials and the week strip for the redesigned home screen. */
function greeting() {
  const h = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Africa/Lagos" }).format(new Date()),
  );
  return h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening";
}
function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0]!.toUpperCase())
    .join("");
}
function WeekStrip({ date, today }: { date: string; today: string }) {
  const dow = (new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7;
  const monday = addDays(date, -dow);
  const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return (
    <ol className="lx-strip" aria-label="Meeting day this week">
      {names.map((n, i) => {
        const d = addDays(monday, i);
        const on = d === date;
        return (
          <li key={d} className={(on ? "on" : "") + (d === today ? " today" : "")} aria-current={on ? "date" : undefined}>
            <span>{n}</span>
            <b>{Number(d.slice(8))}</b>
          </li>
        );
      })}
    </ol>
  );
}
