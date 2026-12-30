import { NextRequest } from "next/server";
import { withRoute } from "@/lib/home-cell/route";
import { actor, audit } from "@/lib/home-cell/admin";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { isMemberId } from "@/lib/members/model";
import { readJson } from "@/lib/reliability/json";
import { monthBounds, lagosToday, isMonth, REASONS, VISITS_NEEDED } from "@/lib/home-cell/area-report";
export const dynamic = "force-dynamic";

/*
 * v4.25 — Area Leader monthly report (migration 063).
 * GET  ?month=YYYY-MM[&area=<id>]  visits and new members for the areas the caller can see.
 * POST {action:"visit_add"|"visit_remove"|"member_report", ...}  Area Leaders of that area (or a Church Admin).
 * Coordinators and Church Admins read every area. Nothing personal goes in logs.
 */
type Actor = Awaited<ReturnType<typeof actor>>;
const missing = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /hco_area_(visits|newmember_reports)/.test(e.message || ""));
const RUN_063 = "Run migration 063 to switch on Area Leader monthly reports.";

function leaderAreas(a: Actor) {
  return [...new Set(a.assignments.filter((x) => x.role === "area_leader" && x.area_id).map((x) => x.area_id as string))];
}
async function visibleAreas(a: Actor, wanted: string | null) {
  const all = a.churchAdmin || a.coordinator;
  let ids = all ? null : leaderAreas(a);
  if (ids && !ids.length) return { error: "FORBIDDEN" as const };
  if (wanted) {
    if (ids && !ids.includes(wanted)) return { error: "FORBIDDEN" as const };
    ids = [wanted];
  }
  let q = a.db.from("hco_areas").select("id,name").eq("is_active", true).order("name");
  if (ids) q = q.in("id", ids);
  const r = await q;
  if (r.error) return { error: "DATA" as const };
  return { areas: (r.data || []) as { id: string; name: string }[] };
}

async function handleGET(req: NextRequest) {
  let a: Actor;
  try {
    a = await actor();
  } catch {
    return authJSON({ message: "Sign in again." }, 401);
  }
  const month = req.nextUrl.searchParams.get("month") || lagosToday().slice(0, 7);
  const wanted = req.nextUrl.searchParams.get("area");
  if (!isMonth(month) || (wanted && !isMemberId(wanted))) return authJSON({ message: "Choose a month." }, 400);
  const v = await visibleAreas(a, wanted);
  if ("error" in v) return v.error === "FORBIDDEN" ? authJSON({ message: "Only Area Leaders and the Coordinator can see area reports." }, 403) : authJSON({ message: "Area reports are unavailable. Try again." }, 503);
  const areaIds = v.areas.map((x) => x.id);
  if (!areaIds.length) return authJSON({ month, areas: [], canEdit: [], needed: VISITS_NEEDED });
  const { start, end } = monthBounds(month);
  const cellsR = await a.db.from("hco_cells").select("id,area_id,name").in("area_id", areaIds).eq("is_active", true).order("name");
  if (cellsR.error) return authJSON({ message: "Area reports are unavailable. Try again." }, 503);
  const cells = cellsR.data || [];
  const cellIds = cells.map((c) => c.id);
  const areaOfCell = new Map(cells.map((c) => [c.id, c.area_id as string]));

  const visitsR = await a.db
    .from("hco_area_visits")
    .select("id,area_id,cell_id,visited_on,remarks,recorded_by,created_at")
    .in("area_id", areaIds)
    .is("removed_at", null)
    .gte("visited_on", start)
    .lte("visited_on", end)
    .order("visited_on", { ascending: false });
  if (missing(visitsR.error)) return authJSON({ message: RUN_063 }, 503);
  if (visitsR.error) return authJSON({ message: "Area reports are unavailable. Try again." }, 503);
  const visits = visitsR.data || [];

  // A visit to a cell the visitor leads does not count toward the 2.
  const visitors = [...new Set(visits.map((x) => x.recorded_by))];
  const ownR = visitors.length
    ? await a.db.from("hco_assignments").select("user_id,cell_id").eq("role", "cell_leader").in("user_id", visitors)
    : { data: [], error: null };
  const own = new Set((ownR.data || []).map((x) => x.user_id + ":" + x.cell_id));

  // New members: placed in one of these cells this month, plus earlier ones (last 120 days) not yet in a cell.
  const since = new Date(Date.parse(start + "T00:00:00+01:00") - 120 * 864e5).toISOString();
  const endTs = new Date(Date.parse(end + "T23:59:59.999+01:00")).toISOString();
  const startTs = new Date(Date.parse(start + "T00:00:00+01:00")).toISOString();
  const qR = cellIds.length
    ? await a.db
        .from("hco_assignment_queue")
        .select("id,member_id,joined_on,assigned_cell_id,decided_at")
        .eq("status", "assigned")
        .in("assigned_cell_id", cellIds)
        .gte("decided_at", since)
        .lte("decided_at", endTs)
    : { data: [], error: null };
  if (qR.error) return authJSON({ message: "Area reports are unavailable. Try again." }, 503);
  const queue = qR.data || [];
  const qIds = queue.map((x) => x.id);
  const repR = qIds.length
    ? await a.db.from("hco_area_newmember_reports").select("queue_id,status,reason,action,check_on,updated_at,updated_by").in("queue_id", qIds)
    : { data: [], error: null };
  if (missing(repR.error)) return authJSON({ message: RUN_063 }, 503);
  if (repR.error) return authJSON({ message: "Area reports are unavailable. Try again." }, 503);
  const reports = new Map((repR.data || []).map((r) => [r.queue_id, r]));
  const thisMonth = queue.filter((x) => x.decided_at >= startTs);
  const carried = queue.filter((x) => x.decided_at < startTs && reports.get(x.id)?.status !== "joined");
  const items = [...thisMonth, ...carried];
  const memberIds = [...new Set(items.map((x) => x.member_id))];
  const peopleR = memberIds.length
    ? await a.db.from("care_members").select("id,other_names,surname,phone").in("id", memberIds)
    : { data: [], error: null };
  if (peopleR.error) return authJSON({ message: "Area reports are unavailable. Try again." }, 503);
  const people = new Map((peopleR.data || []).map((p) => [p.id, p]));

  // How many times each person has come to their cell since being placed (read from cell attendance).
  const came = new Map<string, number>();
  if (items.length) {
    const firstDay = items.map((x) => x.decided_at.slice(0, 10)).sort()[0];
    const mR = await a.db
      .from("hco_meetings")
      .select("id,cell_id,meeting_date")
      .in("cell_id", [...new Set(items.map((x) => x.assigned_cell_id))])
      .gte("meeting_date", firstDay);
    const meetings = new Map((mR.data || []).map((m) => [m.id, m]));
    if (meetings.size) {
      const atR = await a.db
        .from("hco_attendance")
        .select("meeting_id,member_id,status")
        .in("meeting_id", [...meetings.keys()])
        .in("member_id", memberIds)
        .in("status", ["present", "late"]);
      for (const it of items) {
        const n = (atR.data || []).filter((r) => {
          const m = meetings.get(r.meeting_id);
          return r.member_id === it.member_id && m && m.cell_id === it.assigned_cell_id && m.meeting_date >= it.decided_at.slice(0, 10);
        }).length;
        came.set(it.id, n);
      }
    }
  }
  const editable = a.churchAdmin ? areaIds : leaderAreas(a).filter((x) => areaIds.includes(x));
  return authJSON({
    month,
    today: lagosToday(),
    needed: VISITS_NEEDED,
    canEdit: editable,
    areas: v.areas.map((ar) => ({
      id: ar.id,
      name: ar.name,
      cells: cells.filter((c) => c.area_id === ar.id).map((c) => ({ id: c.id, name: c.name })),
      visits: visits
        .filter((x) => x.area_id === ar.id)
        .map((x) => ({ id: x.id, cell_id: x.cell_id, visited_on: x.visited_on, remarks: x.remarks, recorded_by: x.recorded_by, own: own.has(x.recorded_by + ":" + x.cell_id) })),
      members: items
        .filter((x) => areaOfCell.get(x.assigned_cell_id) === ar.id)
        .map((x) => {
          const p = people.get(x.member_id);
          const r = reports.get(x.id);
          return {
            queue_id: x.id,
            name: p ? [p.other_names, p.surname].filter(Boolean).join(" ") || "Member" : "Member",
            phone: p?.phone || "",
            joined_on: x.joined_on,
            placed_on: x.decided_at.slice(0, 10),
            cell_id: x.assigned_cell_id,
            came: came.get(x.id) || 0,
            carried: x.decided_at < startTs,
            report: r ? { status: r.status, reason: r.reason, action: r.action, check_on: r.check_on, updated_at: r.updated_at } : null,
          };
        }),
    })),
  });
}

async function handlePOST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin" }, 403);
  let a: Actor;
  try {
    a = await actor();
  } catch {
    return authJSON({ message: "Sign in again." }, 401);
  }
  let b: Record<string, unknown>;
  try {
    b = await readJson(req, 8192);
  } catch {
    return authJSON({ message: "Send the report again." }, 400);
  }
  const mine = a.churchAdmin ? null : leaderAreas(a);
  const allowed = (area: string) => mine === null || mine.includes(area);
  const today = lagosToday();
  if (b.action === "visit_add") {
    const remarks = typeof b.remarks === "string" ? b.remarks.trim() : "";
    const date = typeof b.visited_on === "string" ? b.visited_on : "";
    if (!isMemberId(b.cell_id) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return authJSON({ message: "Choose the cell and the date." }, 400);
    if (remarks.length < 3 || remarks.length > 2000) return authJSON({ message: "Write a few words about the visit (up to 2,000 letters)." }, 400);
    const earliest = new Date(Date.parse(today + "T12:00:00Z") - 62 * 864e5).toISOString().slice(0, 10);
    if (date > today || date < earliest) return authJSON({ message: "Choose a date in the last two months, not in the future." }, 400);
    const c = await a.db.from("hco_cells").select("id,area_id,is_active").eq("id", b.cell_id).maybeSingle();
    if (c.error) return authJSON({ message: "Visits are unavailable. Try again." }, 503);
    if (!c.data?.is_active) return authJSON({ message: "Choose an open Home Cell from the list." }, 400);
    if (!allowed(c.data.area_id)) return authJSON({ message: "You can record visits only for cells in your area." }, 403);
    const requestId = isMemberId(b.request_id) ? b.request_id : null;
    const ins = await a.db
      .from("hco_area_visits")
      .insert({ area_id: c.data.area_id, cell_id: c.data.id, visited_on: date, remarks, recorded_by: a.user.id, request_id: requestId })
      .select("id")
      .single();
    if (ins.error?.code === "23505") return authJSON({ ok: true, duplicate: true });
    if (missing(ins.error)) return authJSON({ message: RUN_063 }, 503);
    if (ins.error) return authJSON({ message: "The visit was not saved. Try again." }, 503);
    await audit(a.user.id, null, "area_visit_add", { visit: ins.data.id, cell: c.data.id, date }).catch(() => undefined);
    return authJSON({ ok: true, id: ins.data.id });
  }
  if (b.action === "visit_remove") {
    if (!isMemberId(b.id)) return authJSON({ message: "Visit not found." }, 404);
    const v = await a.db.from("hco_area_visits").select("id,area_id,recorded_by,removed_at").eq("id", b.id).maybeSingle();
    if (missing(v.error)) return authJSON({ message: RUN_063 }, 503);
    if (!v.data || v.data.removed_at) return authJSON({ message: "Visit not found." }, 404);
    if (!a.churchAdmin && v.data.recorded_by !== a.user.id) return authJSON({ message: "Only the person who recorded this visit can remove it." }, 403);
    const u = await a.db.from("hco_area_visits").update({ removed_at: new Date().toISOString(), removed_by: a.user.id }).eq("id", v.data.id);
    if (u.error) return authJSON({ message: "The visit was not removed. Try again." }, 503);
    await audit(a.user.id, null, "area_visit_remove", { visit: v.data.id }).catch(() => undefined);
    return authJSON({ ok: true });
  }
  if (b.action === "member_report") {
    const status = b.status === "joined" ? "joined" : b.status === "not_yet" ? "not_yet" : "";
    const reason = typeof b.reason === "string" && REASONS.some(([k]) => k === b.reason) ? b.reason : null;
    const act = typeof b.action_text === "string" ? b.action_text.trim() : "";
    const checkOn = typeof b.check_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.check_on) ? b.check_on : null;
    if (!isMemberId(b.queue_id) || !status) return authJSON({ message: "Choose Joined a cell or Not yet." }, 400);
    if (status === "not_yet" && (!reason || act.length < 3 || act.length > 1000))
      return authJSON({ message: "Say why, and what you are doing about it (a few words)." }, 400);
    const q = await a.db.from("hco_assignment_queue").select("id,status,assigned_cell_id").eq("id", b.queue_id).maybeSingle();
    if (q.error) return authJSON({ message: "The update was not saved. Try again." }, 503);
    if (!q.data || q.data.status !== "assigned" || !q.data.assigned_cell_id) return authJSON({ message: "This person is no longer placed in a cell. Refresh." }, 404);
    const c = await a.db.from("hco_cells").select("area_id").eq("id", q.data.assigned_cell_id).maybeSingle();
    if (c.error || !c.data) return authJSON({ message: "The update was not saved. Try again." }, 503);
    if (!allowed(c.data.area_id)) return authJSON({ message: "You can report only on new members in your area." }, 403);
    const up = await a.db.from("hco_area_newmember_reports").upsert({
      queue_id: q.data.id,
      area_id: c.data.area_id,
      status,
      reason: status === "joined" ? null : reason,
      action: status === "joined" ? null : act,
      check_on: status === "joined" ? null : checkOn,
      updated_by: a.user.id,
      updated_at: new Date().toISOString(),
    });
    if (missing(up.error)) return authJSON({ message: RUN_063 }, 503);
    if (up.error) return authJSON({ message: "The update was not saved. Try again." }, 503);
    await audit(a.user.id, null, "area_newmember_report", { queue: q.data.id, status }).catch(() => undefined);
    return authJSON({ ok: true });
  }
  return authJSON({ message: "Choose what to save." }, 400);
}
export const GET = withRoute("area-report", "GET", handleGET);
export const POST = withRoute("area-report", "POST", handlePOST);
