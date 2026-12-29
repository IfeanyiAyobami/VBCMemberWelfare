import { NextRequest } from "next/server";
import { withRoute } from "@/lib/home-cell/route";
import { actor } from "@/lib/home-cell/admin";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { isMemberId } from "@/lib/members/model";
import { mapV417 } from "@/lib/home-cell/service-errors";
export const dynamic = "force-dynamic";
// v4.17 church service and outreach attendance by Cell Leaders (migration 045).
const day = /^\d{4}-\d{2}-\d{2}$/;
const KINDS = ["sunday", "tuesday", "thursday", "leadership_training", "cell_evangelism", "door_to_door"];
async function handleGET(req: NextRequest) {
  let a;
  try { a = await actor(); } catch { return authJSON({ message: "Sign in again." }, 401); }
  const p = req.nextUrl.searchParams;
  const cell = p.get("cell"), from = p.get("from") || "", to = p.get("to") || "";
  if (!isMemberId(cell) || !day.test(from) || !day.test(to)) return authJSON({ message: "Invalid request." }, 400);
  const r = await a.db.rpc("hco_service_read", { p_actor: a.user.id, p_cell: cell, p_from: from, p_to: to });
  if (r.error) {
    const m = mapV417(r.error.message);
    if (m) return authJSON({ message: m[0] }, m[1]);
    // Error code only (no names, IDs or query text), so a failing read can be diagnosed from the logs.
    console.warn(JSON.stringify({ event: "hco_services_read_failed", code: r.error.code || "unknown" }));
    if (r.error.code === "25006") return authJSON({ message: "Run migration 062 so PIN sign-ins can record church services." }, 503);
    return authJSON({ message: r.error.code === "PGRST202" ? "Run migration 045 to record church services." : "Service attendance unavailable. Try again." }, 503);
  }
  return authJSON(r.data);
}
async function handlePOST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin" }, 403);
  let a;
  try { a = await actor(); } catch { return authJSON({ message: "Sign in again." }, 401); }
  const b = (await req.json()) as Record<string, unknown>;
  const marks = b.marks as Record<string, unknown> | undefined;
  if (
    !isMemberId(b.cell_id) || !KINDS.includes(String(b.kind)) || !day.test(String(b.date)) || !Number.isInteger(b.version) ||
    (marks && (typeof marks !== "object" || Object.keys(marks).length > 400 || Object.entries(marks).some(([k, v]) => !isMemberId(k) || !(v === null || v === "present" || v === "absent"))))
  )
    return authJSON({ message: "Check the form and try again." }, 400);
  const r = await a.db.rpc("hco_service_write", {
    p_actor: a.user.id,
    p_data: { cell_id: b.cell_id, kind: b.kind, date: b.date, version: b.version, status: b.status === "cancelled" ? "cancelled" : "held", note: typeof b.note === "string" ? b.note.slice(0, 1000) : "", reason: typeof b.reason === "string" ? b.reason.slice(0, 500) : "", marks: marks || {} },
  });
  if (r.error) {
    const m = mapV417(r.error.message);
    return m ? authJSON({ message: m[0] }, m[1]) : authJSON({ message: "Not saved. Nothing was changed; try again." }, 503);
  }
  return authJSON({ ok: true, session: r.data });
}
export const GET = withRoute("services", "GET", handleGET);
export const POST = withRoute("services", "POST", handlePOST);
