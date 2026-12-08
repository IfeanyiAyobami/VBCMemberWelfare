import type { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { PayloadError, readJson } from "@/lib/reliability/json";
import { isUuid, rpcFailure, signIn, staffClient } from "@/lib/journey/rpc-route";
import { parseCsv, previewRows, type ImportKind, type PreviewRow } from "@/lib/journey/care-import";
export const dynamic = "force-dynamic";
// v4.17 reviewed import of recent-convert / IHF spreadsheets (migration 049).
// step "preview": nothing is saved. step "commit": only with the typed confirmation, row by row, safe to retry.
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
// A stable request id per reviewed row: sending the same import twice never saves anything twice.
function rowRequest(kind: string, file: string, r: PreviewRow) {
  const h = createHash("sha256").update(JSON.stringify([kind, file, r.row, r.data, r.decision, r.memberId || null])).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
export async function POST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin." }, 403);
  try {
    const b = await readJson(req, 600_000);
    const kind = b.kind as ImportKind;
    const file = typeof b.file === "string" ? b.file.slice(0, 120) : "spreadsheet";
    if (!["convert", "ihf"].includes(kind)) return authJSON({ message: "Choose recent converts or IHF list." }, 400);
    const c = await staffClient();
    if (!c) return signIn();
    if (b.step === "preview") {
      if (typeof b.csv !== "string" || b.csv.length > 500_000) return authJSON({ message: "Choose a CSV file under 500 KB." }, 400);
      const rows = parseCsv(b.csv);
      if (rows.length < 2) return authJSON({ message: "The file has no rows under the heading row." }, 400);
      if (rows.length > 1001) return authJSON({ message: "Import up to 1,000 rows at a time." }, 400);
      const p = previewRows(kind, rows, b.dayFirst !== false, today());
      // Duplicate check against the database (phone or exact name). Ambiguous matches need a decision.
      for (const r of p.rows) {
        if (r.errors.length) continue;
        const m = await c.rpc("care_convert_matches", { p_phone: r.data.phone || "", p_first: r.data.first, p_last: r.data.last });
        if (m.error) return rpcFailure(m.error, "044");
        r.matches = (m.data as PreviewRow["matches"]) || [];
        if (r.matches.length) {
          r.decision = "";
          r.warnings.push("Possible match already in the database: choose what to do");
        }
      }
      return authJSON({ kind, file, mapping: p.mapping, unknownHeaders: p.unknownHeaders, rows: p.rows });
    }
    if (b.step === "commit") {
      const rows = b.rows as PreviewRow[];
      if (!Array.isArray(rows) || !rows.length || rows.length > 1000) return authJSON({ message: "Nothing to import." }, 400);
      if (b.confirm !== `IMPORT ${rows.filter((r) => r.decision !== "skip").length}`) return authJSON({ message: "Type the confirmation exactly as shown." }, 400);
      if (rows.some((r) => !["new", "existing", "shared_phone", "skip"].includes(r.decision) || (r.decision === "existing" && !isUuid(r.memberId))))
        return authJSON({ message: "Choose what to do for every highlighted row." }, 400);
      const counts = { created: 0, matched: 0, skipped: 0, failed: 0 };
      const failures: { row: number; message: string }[] = [];
      for (const r of rows) {
        const res = await c.rpc("care_import_row", { p_kind: kind, p_data: { ...r.data, file, row: r.row, decision: r.decision, memberId: r.memberId || null }, p_request: rowRequest(kind, file, r) });
        if (res.error) {
          counts.failed++;
          failures.push({ row: r.row, message: ["22023", "23505", "42501"].includes(res.error.code || "") ? res.error.message : "Not saved; try again." });
        } else counts[(res.data as { status: keyof typeof counts }).status] = (counts[(res.data as { status: keyof typeof counts }).status] || 0) + 1;
      }
      return authJSON({ counts, failures });
    }
    return authJSON({ message: "Invalid request." }, 400);
  } catch (e) {
    return authJSON({ message: e instanceof PayloadError ? e.message : "Import stopped. Rows already saved stay saved; sending the same file again will not duplicate them." }, e instanceof PayloadError ? e.status : 503);
  }
}
