import type { NextRequest } from "next/server";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { PayloadError, readJson } from "@/lib/reliability/json";
import { rpcFailure, signIn, staffClient } from "@/lib/journey/rpc-route";
export const dynamic = "force-dynamic";
// v4.17 care team memberships (migration 044). Team rows never grant access on their own.
export async function GET() {
  try {
    const c = await staffClient();
    if (!c) return signIn();
    const r = await c.rpc("care_team_read");
    return r.error ? rpcFailure(r.error, "044") : authJSON(r.data);
  } catch {
    return authJSON({ message: "Teams unavailable. Please try again." }, 503);
  }
}
export async function POST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin." }, 403);
  try {
    const b = await readJson(req, 2000);
    if (!["add", "end", "availability"].includes(String(b.action)) || !b.data || typeof b.data !== "object")
      return authJSON({ message: "Invalid request." }, 400);
    const c = await staffClient();
    if (!c) return signIn();
    const r = await c.rpc("care_team_write", { p_action: b.action, p_data: b.data });
    return r.error ? rpcFailure(r.error, "044") : authJSON(r.data);
  } catch (e) {
    return authJSON({ message: e instanceof PayloadError ? e.message : "Not saved. Try again." }, e instanceof PayloadError ? e.status : 503);
  }
}
