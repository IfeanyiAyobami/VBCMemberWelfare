import { withRoute } from "@/lib/home-cell/route";
import { NextRequest } from "next/server";
import { authJSON } from "@/lib/auth/http";
import { workspaceScope } from "@/lib/home-cell/workspace";
import type { Extras } from "@/lib/home-cell/extras";
export const dynamic = "force-dynamic";
const MISSING = ["42P01", "42703", "PGRST204", "PGRST205"];
async function handleGET(req: NextRequest) {
  try {
    const a = await workspaceScope(req.nextUrl.searchParams.get("scope"));
    const from = req.nextUrl.searchParams.get("from") || "";
    const to = req.nextUrl.searchParams.get("to") || "";
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(to) ||
      from > to
    )
      return authJSON({ message: "Choose a valid date range" }, 400);
    const ids = a.cells.map((c) => c.id);
    const areaIds = [...new Set(a.cells.map((c) => c.area_id))];
    // Cell scope is not authority to read private monthly area notes.
    const reportAreaIds =
      a.churchAdmin || a.coordinator
        ? areaIds
        : areaIds.filter((id) =>
            a.assignments.some(
              (r) => r.role === "area_leader" && r.area_id === id,
            ),
          );
    const out: Extras = {
      ready: true,
      directions: {},
      areaReports: [],
      photos: [],
    };
    if (!ids.length) return authJSON(out);
    const [dirs, reports, meetings] = await Promise.all([
      a.db.from("hco_cells").select("id,landmark,map_url").in("id", ids),
      reportAreaIds.length
        ? a.db
            .from("hco_area_reports")
            .select(
              "id,area_id,report_month,status,notes,submitted_by,submitted_at,reviewed_by,reviewed_at,review_reason,version",
            )
            .in("area_id", reportAreaIds)
            .gte("report_month", from.slice(0, 7) + "-01")
            .lte("report_month", to.slice(0, 7) + "-01")
            .order("report_month", { ascending: false })
            .limit(501)
        : Promise.resolve({ data: [], error: null }),
      a.db
        .from("hco_meetings")
        .select("id")
        .in("cell_id", ids)
        .gte("meeting_date", from)
        .lte("meeting_date", to)
        .limit(5000),
    ]);
    // Before migration 036 the screens still work; they just hide the new parts.
    if ([dirs, reports].some((r) => r.error && MISSING.includes(r.error.code)))
      return authJSON({ ...out, ready: false });
    if (dirs.error || reports.error || meetings.error)
      throw Error("DATA_UNAVAILABLE");
    if (
      (reports.data?.length || 0) > 500 ||
      (meetings.data?.length || 0) >= 5000
    )
      return authJSON(
        { message: "Choose a shorter range to load complete records." },
        422,
      );
    for (const d of dirs.data || [])
      out.directions[d.id] = { landmark: d.landmark, map_url: d.map_url };
    out.areaReports = reports.data || [];
    const meetingIds = (meetings.data || []).map((m) => m.id);
    if (meetingIds.length) {
      const photos = await a.db
        .from("hco_meeting_photos")
        .select("id,meeting_id,caption,storage_path,created_at")
        .in("meeting_id", meetingIds)
        .order("created_at", { ascending: false })
        .limit(601);
      if (photos.error && !MISSING.includes(photos.error.code))
        throw Error("DATA_UNAVAILABLE");
      if ((photos.data?.length || 0) > 600)
        return authJSON(
          { message: "Choose a shorter range to load all photos." },
          422,
        );
      const rows = photos.data || [];
      let signed: { path: string | null; signedUrl: string | null }[] = [];
      if (rows.length) {
        const s = await a.db.storage
          .from("hco-meeting-photos")
          .createSignedUrls(
            rows.map((p) => p.storage_path),
            3600,
          );
        signed = s.error || !s.data ? [] : s.data;
      }
      out.photos = rows.map((p) => ({
        id: p.id,
        meeting_id: p.meeting_id,
        caption: p.caption,
        created_at: p.created_at,
        url: signed.find((x) => x.path === p.storage_path)?.signedUrl || null,
      }));
    }
    return authJSON(out);
  } catch (e) {
    return authJSON(
      {
        message:
          e instanceof Error &&
          ["UNAUTHENTICATED", "FORBIDDEN", "SUSPENDED"].includes(e.message)
            ? "Please sign in with active Home Cell access."
            : "Extra details are unavailable right now.",
      },
      e instanceof Error &&
        ["UNAUTHENTICATED", "FORBIDDEN", "SUSPENDED"].includes(e.message)
        ? 403
        : 503,
    );
  }
}
export const GET = withRoute("extras", "GET", handleGET);
