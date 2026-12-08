import { NextRequest } from "next/server";
import { withRoute } from "@/lib/home-cell/route";
import { actor } from "@/lib/home-cell/admin";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { isMemberId } from "@/lib/members/model";
export const dynamic = "force-dynamic";
// v4.17 manual WhatsApp notices to Cell and Area Leaders after placement (migration 048). Nothing is sent from the server.
const MSG: Record<string, [string, number]> = {
  HCO_COORDINATOR_OR_ADMIN_REQUIRED: ["Only the Home Cell Coordinator or a Church Admin can do this.", 403],
  HCO_NOTICE_NOT_FOUND: ["That message is no longer in the list. Refresh.", 404],
  HCO_NOTICE_ALREADY_DONE: ["Someone already marked this message. Refresh.", 409],
  HCO_NOTICE_REASON_REQUIRED: ["Say why you are not sending it.", 400],
};
const map = (m?: string) => MSG[Object.keys(MSG).find((k) => (m || "").includes(k)) || ""];
async function handleGET(req: NextRequest) {
  let a;
  try { a = await actor(); } catch { return authJSON({ message: "Sign in again." }, 401); }
  const status = req.nextUrl.searchParams.get("status") === "done" ? "done" : "to_send";
  const r = await a.db.rpc("hco_notices_read", { p_actor: a.user.id, p_status: status });
  if (r.error) { const m = map(r.error.message); return m ? authJSON({ message: m[0] }, m[1]) : authJSON({ message: r.error.code === "PGRST202" ? "Run migration 048 to prepare leader messages." : "Messages unavailable." }, 503); }
  return authJSON({ items: r.data, status });
}
async function handlePOST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin" }, 403);
  let a;
  try { a = await actor(); } catch { return authJSON({ message: "Sign in again." }, 401); }
  const b = (await req.json()) as Record<string, unknown>;
  if (!isMemberId(b.id) || !["sent_manually", "skipped"].includes(String(b.status))) return authJSON({ message: "Choose what to do." }, 400);
  const r = await a.db.rpc("hco_notice_mark", { p_actor: a.user.id, p_id: b.id, p_status: b.status, p_reason: typeof b.reason === "string" ? b.reason.slice(0, 300) : null });
  if (r.error) { const m = map(r.error.message); return m ? authJSON({ message: m[0] }, m[1]) : authJSON({ message: "Not saved. Try again." }, 503); }
  return authJSON({ ok: true });
}
export const GET = withRoute("assignment-notices", "GET", handleGET);
export const POST = withRoute("assignment-notices", "POST", handlePOST);
