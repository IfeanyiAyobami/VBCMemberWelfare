import { NextRequest } from "next/server";
import { withRoute } from "@/lib/home-cell/route";
import { actor } from "@/lib/home-cell/admin";
import { authJSON, preventCaching } from "@/lib/auth/http";
import { isMemberId } from "@/lib/members/model";
import { mapV417 } from "@/lib/home-cell/service-errors";
import { exportSheets, type ReportData } from "@/lib/home-cell/attendance-report";
import { csv, localPhone } from "@/lib/export/csv";
import { workbook } from "@/lib/export/xlsx";
export const dynamic = "force-dynamic";
// v4.17 coordinator attendance sheets: JSON for the screen, CSV or real Excel for download (migration 046).
// Same permissions as the screen: the database function limits cells to the signed-in person's scope.
const day = /^\d{4}-\d{2}-\d{2}$/;
const KINDS = ["home_cell", "sunday", "tuesday", "thursday", "leadership_training", "cell_evangelism", "door_to_door"];
async function handleGET(req: NextRequest) {
  let a;
  try { a = await actor(); } catch { return authJSON({ message: "Sign in again." }, 401); }
  const p = req.nextUrl.searchParams;
  const from = p.get("from") || "", to = p.get("to") || "";
  const area = p.get("area") || null, cell = p.get("cell") || null, member = p.get("member") || null;
  const kinds = (p.get("kinds") || "").split(",").filter(Boolean);
  const format = p.get("format") || "json";
  if (!day.test(from) || !day.test(to) || (area && !isMemberId(area)) || (cell && !isMemberId(cell)) || (member && !isMemberId(member)) ||
    kinds.some((k) => !KINDS.includes(k)) || !["json", "csv", "xlsx"].includes(format))
    return authJSON({ message: "Check the filters and try again." }, 400);
  const r = await a.db.rpc("hco_attendance_report", { p_actor: a.user.id, p_from: from, p_to: to, p_area: area, p_cell: cell, p_kinds: kinds.length ? kinds : null, p_member: member });
  if (r.error) {
    const m = mapV417(r.error.message);
    if (m) return authJSON({ message: m[0] }, m[1]);
    return authJSON({ message: r.error.code === "PGRST202" ? "Run migration 046 to switch on attendance sheets." : "Attendance sheets unavailable. Try again." }, 503);
  }
  if (format === "json") return authJSON(r.data);
  const sheets = exportSheets(r.data as ReportData, localPhone);
  const name = `vbc-attendance-${from}-to-${to}`;
  let res: Response;
  if (format === "csv") {
    const which = p.get("sheet") || "matrix";
    const rows = which === "totals" ? sheets.totals : which === "top" ? sheets.top : which === "service" ? sheets.service : sheets.matrix;
    res = new Response(csv(rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}-${which}.csv"` } });
  } else {
    const book = workbook([
      { name: "Attendance sheet", rows: sheets.matrix, widths: [26, 14, 18, ...sheets.matrix[0].slice(3).map(() => 14)] },
      { name: "Session totals", rows: sheets.totals, widths: [12, 30, 20, 20, 10, 8, 8, 12, 12] },
      { name: "By service", rows: sheets.service, widths: [34, 14, 10, 8, 8, 12] },
      { name: "Top attendants", rows: sheets.top, widths: [6, 26, 18, 8, 10, 12, 12, 10] },
      { name: "How it is counted", rows: sheets.how, widths: [110], header: false },
    ]);
    res = new Response(book as unknown as BodyInit, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${name}.xlsx"` } });
  }
  preventCaching(res);
  return res;
}
export const GET = withRoute("attendance-report", "GET", handleGET);
