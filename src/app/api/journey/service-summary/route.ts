import type { NextRequest } from "next/server";
import { authJSON } from "@/lib/auth/http";
import { isUuid, rpcFailure, signIn, staffClient } from "@/lib/journey/rpc-route";
export const dynamic = "force-dynamic";
// v4.17 one person's church service attendance for Follow Through (migration 045).
export async function GET(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("memberId");
    if (!isUuid(id)) return authJSON({ message: "Invalid person." }, 400);
    const c = await staffClient();
    if (!c) return signIn();
    const r = await c.rpc("care_member_service_summary", { p_member: id, p_days: 90 });
    return r.error ? rpcFailure(r.error, "045") : authJSON(r.data);
  } catch {
    return authJSON({ message: "Attendance unavailable." }, 503);
  }
}
