import { NextRequest } from "next/server";
import { withRoute } from "@/lib/home-cell/route";
import { actor } from "@/lib/home-cell/admin";
import { authJSON } from "@/lib/auth/http";
import { isMemberId } from "@/lib/members/model";
import { isMonth, lagosToday } from "@/lib/home-cell/area-report";
import { mapV417 } from "@/lib/home-cell/service-errors";
import {
  CATEGORIES, AWARD_TITLE, AWARD_RULE, cellRows, rank, totals, areaRows, faithful, periodRange, previousRange, periodTitle, mondayAfter,
  type PData, type PSession, type Category,
} from "@/lib/home-cell/performance";
export const dynamic = "force-dynamic";

/*
 * v4.26 — Home Cell performance and end-of-month awards.
 * GET ?period=month|quarter|year&month=YYYY-MM[&area=<id>][&cell=<id>]
 * Coordinators and Church Admins see every cell; Area Leaders see their own area. The attendance
 * numbers come from hco_attendance_report, which applies the same scope in the database.
 * Read-only. Names leave the server only for the signed-in manager's own scope.
 */
const KINDS = ["home_cell", "sunday", "tuesday", "thursday", "door_to_door", "cell_evangelism"];
type Actor = Awaited<ReturnType<typeof actor>>;
type Report = { cells: PData["cells"]; sessions: PSession[]; marks: PData["marks"]; members: PData["members"] };
const lagosDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const addDays = (d: string, n: number) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

async function report(a: Actor, from: string, to: string, area: string | null, cell: string | null) {
  const r = await a.db.rpc("hco_attendance_report", { p_actor: a.user.id, p_from: from, p_to: to, p_area: area, p_cell: cell, p_kinds: KINDS, p_member: null });
  if (r.error) return { error: r.error };
  return { data: r.data as Report };
}
async function extras(a: Actor, rep: Report, from: string, to: string, today: string) {
  const ids = rep.cells.map((c) => c.id);
  if (!ids.length) return { visits: [], placed: [], reports: [] };
  const start = new Date(Date.parse(from + "T00:00:00+01:00")).toISOString();
  const end = new Date(Date.parse(addDays(to, 1) + "T00:00:00+01:00")).toISOString();
  const [v, q, m, c] = await Promise.all([
    a.db.from("hco_visits").select("cell_id").in("cell_id", ids).gte("visited_at", start).lt("visited_at", end),
    a.db.from("hco_assignment_queue").select("assigned_cell_id").eq("status", "assigned").in("assigned_cell_id", ids).gte("decided_at", start).lt("decided_at", end),
    a.db.from("hco_meetings").select("cell_id,meeting_date,status,submitted_at").in("cell_id", ids).gte("meeting_date", from).lte("meeting_date", to),
    a.db.from("hco_cells").select("id,meeting_day").in("id", ids),
  ]);
  if (v.error || q.error || m.error || c.error) return null;
  const last = to < today ? to : today;
  const reports = (c.data || []).map((cell) => {
    let expected = 0;
    for (let d = from; d <= last; d = addDays(d, 1)) if (new Date(d + "T12:00:00Z").getUTCDay() === cell.meeting_day && mondayAfter(d) <= today) expected++;
    const onTime = (m.data || []).filter(
      (x) => x.cell_id === cell.id && x.status !== "draft" && x.submitted_at && mondayAfter(x.meeting_date) <= today && lagosDate(x.submitted_at) <= mondayAfter(x.meeting_date),
    ).length;
    return { cell_id: cell.id, expected, onTime: Math.min(onTime, expected) };
  });
  return {
    visits: (v.data || []).map((x) => ({ cell_id: x.cell_id as string })),
    placed: (q.data || []).map((x) => ({ cell_id: x.assigned_cell_id as string })),
    reports,
  };
}

async function handleGET(req: NextRequest) {
  let a: Actor;
  try {
    a = await actor();
  } catch {
    return authJSON({ message: "Sign in again." }, 401);
  }
  const global = a.churchAdmin || a.coordinator;
  const mine = [...new Set(a.assignments.filter((x) => x.role === "area_leader" && x.area_id).map((x) => x.area_id as string))];
  if (!global && !mine.length) return authJSON({ message: "Only the Coordinator and Area Leaders can see cell performance." }, 403);
  const p = req.nextUrl.searchParams;
  const today = lagosToday();
  const period = (p.get("period") || "month") as "month" | "quarter" | "year";
  const month = p.get("month") || today.slice(0, 7);
  const area = p.get("area") || null, cell = p.get("cell") || null;
  if (!["month", "quarter", "year"].includes(period) || !isMonth(month) || month > today.slice(0, 7) || (area && !isMemberId(area)) || (cell && !isMemberId(cell)))
    return authJSON({ message: "Check the period and try again." }, 400);
  if (area && !global && !mine.includes(area)) return authJSON({ message: "You can only see your own area." }, 403);

  const cur = periodRange(period, month), prev = previousRange(period, month);
  const [now, before] = await Promise.all([report(a, cur.from, cur.to, area, null), report(a, prev.from, prev.to, area, null)]);
  if ("error" in now || "error" in before) {
    const e = ("error" in now ? now.error : (before as { error: { message: string; code?: string } }).error) as { message: string; code?: string };
    const m = mapV417(e.message);
    if (m) return authJSON({ message: m[0] }, m[1]);
    return authJSON({ message: e.code === "PGRST202" ? "Run migration 046 to switch on attendance sheets." : "Cell performance is unavailable. Try again." }, 503);
  }
  const [xNow, xBefore] = await Promise.all([extras(a, now.data, cur.from, cur.to, today), extras(a, before.data, prev.from, prev.to, today)]);
  if (!xNow || !xBefore) return authJSON({ message: "Cell performance is unavailable. Try again." }, 503);
  const dNow: PData = { ...now.data, ...xNow }, dBefore: PData = { ...before.data, ...xBefore };
  const rows = cellRows(dNow);
  const rankings = Object.fromEntries(CATEGORIES.map((g) => [g, rank(rows, g)])) as Record<Category, ReturnType<typeof rank>>;
  const people = faithful(dNow);
  const awards = (["services", "evangelism", "invited", "cell"] as Category[]).map((g) => ({
    category: g,
    title: AWARD_TITLE[g]!,
    rule: AWARD_RULE[g]!,
    winners: rankings[g].ranked.filter((r) => (g === "invited" ? (r.scores.invited.count || 0) > 0 : (r.value ?? 0) > 0)).slice(0, 3)
      .map((r) => ({ id: r.id, name: r.name, area: r.area, members: r.members, label: r.label, detail: r.detail, rank: r.rank })),
  }));
  const areaList = [...new Map(rows.map((r) => [r.area_id, { id: r.area_id, name: r.area }])).values()].sort((x, y) => x.name.localeCompare(y.name));

  let scorecard = null;
  if (cell) {
    const me = rows.find((r) => r.id === cell);
    if (!me) return authJSON({ message: "That cell is not in your area." }, 403);
    // Six months of church services, and the last 8 Sunday services, for this cell.
    const six = periodRange("month", month);
    const startSix = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 6, 1)).toISOString().slice(0, 10);
    const hist = await report(a, startSix, six.to, null, cell);
    if ("error" in hist) return authJSON({ message: "Cell performance is unavailable. Try again." }, 503);
    const h = hist.data;
    const months: { month: string; value: number | null }[] = [];
    for (let i = 5; i >= 0; i--) {
      const t = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 - i, 1));
      const mm = `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
      const r = cellRows({ ...h, sessions: h.sessions.filter((s) => s.date.startsWith(mm)), visits: [], placed: [], reports: [] }).find((x) => x.id === cell);
      months.push({ month: mm, value: r?.scores.services.value ?? null });
    }
    const sundays = h.sessions.filter((s) => s.kind === "sunday" && s.status === "held" && s.date <= six.to).sort((x, y) => x.date.localeCompare(y.date)).slice(-8);
    const mark = new Map(h.marks.map(([sid, mid, st]) => [sid + "|" + mid, st]));
    const seen = new Set<string>();
    const grid = h.members
      .filter((m) => !m.left_at && !seen.has(m.id) && seen.add(m.id))
      .map((m) => {
        const row = sundays.map((s) => (mark.get(s.id + "|" + m.id) === "present" ? 1 : 0));
        const lastThree = row.slice(-3);
        return { id: m.id, name: m.name, row, slipping: row.length >= 4 && lastThree.every((x) => x === 0) && row.slice(0, -3).some((x) => x === 1) };
      })
      .sort((x, y) => x.name.localeCompare(y.name));
    const ranks = Object.fromEntries(CATEGORIES.map((g) => [g, rankings[g].ranked.find((r) => r.id === cell)?.rank ?? null]));
    scorecard = { cell: me, ranks, months, weeks: sundays.map((s) => s.date), grid, of: rows.length };
  }
  return authJSON({
    period, month, title: periodTitle(period, month), from: cur.from, to: cur.to, today,
    areas: areaList, area,
    totals: totals(rows), before: totals(cellRows(dBefore)),
    cells: rows.length,
    rankings: Object.fromEntries(CATEGORIES.map((g) => [g, {
      ranked: rankings[g].ranked.map((r) => ({ id: r.id, name: r.name, area: r.area, members: r.members, rank: r.rank, value: r.value, label: r.label, detail: r.detail })),
      notEnough: rankings[g].notEnough.map((r) => ({ id: r.id, name: r.name, area: r.area, why: r.why })),
    }])),
    areaRanking: areaRows(rows),
    awards,
    faithful: people.map((x) => ({ id: x.id, name: x.name, cell: x.cell, came: x.came, possible: x.possible })),
    scorecard,
  });
}
export const GET = withRoute("performance", "GET", handleGET);
