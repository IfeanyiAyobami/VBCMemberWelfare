import type { NextRequest } from "next/server";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { PayloadError, readJson } from "@/lib/reliability/json";
import { isUuid, rpcFailure, signIn, staffClient } from "@/lib/journey/rpc-route";
export const dynamic = "force-dynamic";
// v4.17 new member / IHF details (migration 044).
export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("memberId");
    if (!isUuid(id)) return authJSON({ message: "Invalid person." }, 400);
    const c = await staffClient();
    if (!c) return signIn();
    const r = await c.rpc("care_member_profile_read", { p_member: id });
    return r.error ? rpcFailure(r.error, "044") : authJSON(r.data);
  } catch {
    return authJSON({ message: "Details unavailable. Please try again." }, 503);
  }
}
export async function POST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin." }, 403);
  try {
    const b = await readJson(req, 8000);
    if (!isUuid(b.memberId) || !b.data || typeof b.data !== "object" || Array.isArray(b.data))
      return authJSON({ message: "Invalid request." }, 400);
    const c = await staffClient();
    if (!c) return signIn();
    const r = await c.rpc("care_member_profile_write", { p_member: b.memberId, p_data: b.data });
    return r.error ? rpcFailure(r.error, "044") : authJSON(r.data);
  } catch (e) {
    return authJSON({ message: e instanceof PayloadError ? e.message : "Not saved. Try again." }, e instanceof PayloadError ? e.status : 503);
  }
}
