import { NextRequest } from "next/server";
import { withRoute } from "@/lib/home-cell/route";
import { actor } from "@/lib/home-cell/admin";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { mapV417 } from "@/lib/home-cell/service-errors";
export const dynamic = "force-dynamic";
// v4.17 door-to-door dates and one-off rescheduled/cancelled service dates (migration 045).
const day = /^\d{4}-\d{2}-\d{2}$/;
async function handleGET(req: NextRequest) {
  let a;
  try { a = await actor(); } catch { return authJSON({ message: "Sign in again." }, 401); }
  const from = req.nextUrl.searchParams.get("from") || "", to = req.nextUrl.searchParams.get("to") || "";
  if (!day.test(from) || !day.test(to)) return authJSON({ message: "Invalid request." }, 400);
  const r = await a.db.rpc("hco_service_dates_read", { p_actor: a.user.id, p_from: from, p_to: to });
  if (r.error) {
    const m = mapV417(r.error.message);
    return m ? authJSON({ message: m[0] }, m[1]) : authJSON({ message: r.error.code === "PGRST202" ? "Run migration 045 first." : "Dates unavailable." }, 503);
  }
  return authJSON(r.data);
}
async function handlePOST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin" }, 403);
  let a;
  try { a = await actor(); } catch { return authJSON({ message: "Sign in again." }, 401); }
  const b = (await req.json()) as Record<string, unknown>;
  if (!["add", "cancel", "remove"].includes(String(b.action)) || !day.test(String(b.date)) || typeof b.kind !== "string")
    return authJSON({ message: "Choose a service and date." }, 400);
  const r = await a.db.rpc("hco_service_dates_write", {
    p_actor: a.user.id,
    p_data: { action: b.action, kind: b.kind, date: b.date, note: typeof b.note === "string" ? b.note.slice(0, 300) : "", replaces: typeof b.replaces === "string" && day.test(b.replaces) ? b.replaces : "" },
  });
  if (r.error) {
    const m = mapV417(r.error.message);
    return m ? authJSON({ message: m[0] }, m[1]) : authJSON({ message: "Not saved. Try again." }, 503);
  }
  return authJSON({ ok: true });
}
export const GET = withRoute("service-dates", "GET", handleGET);
export const POST = withRoute("service-dates", "POST", handlePOST);
