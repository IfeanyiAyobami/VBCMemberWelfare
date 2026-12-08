import type { NextRequest } from "next/server";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { PayloadError, readJson } from "@/lib/reliability/json";
import { isUuid, rpcFailure, signIn, staffClient } from "@/lib/journey/rpc-route";
export const dynamic = "force-dynamic";
// v4.17 recent-convert care (migration 044).
const ACTIONS = ["start", "assign", "checkup", "step", "note", "profile", "status", "steps_config"];
export async function GET(req: NextRequest) {
  try {
    const c = await staffClient();
    if (!c) return signIn();
    const p = req.nextUrl.searchParams;
    const id = p.get("id");
    if (id) {
      if (!isUuid(id)) return authJSON({ message: "Invalid person." }, 400);
      const r = await c.rpc("care_convert_read", { p_id: id });
      return r.error ? rpcFailure(r.error, "044") : authJSON(r.data);
    }
    if (p.get("matches")) {
      const r = await c.rpc("care_convert_matches", {
        p_phone: (p.get("phone") || "").slice(0, 40),
        p_first: (p.get("first") || "").slice(0, 120),
        p_last: (p.get("last") || "").slice(0, 120),
      });
      return r.error ? rpcFailure(r.error, "044") : authJSON({ matches: r.data });
    }
    const filter = p.get("filter") || "mine";
    const search = p.get("search") || "";
    if (!["mine", "unassigned", "overdue", "all", "completed"].includes(filter) || search.length > 120)
      return authJSON({ message: "Invalid filter." }, 400);
    const r = await c.rpc("care_convert_list", { p_filter: filter, p_search: search });
    return r.error ? rpcFailure(r.error, "044") : authJSON(r.data);
  } catch {
    return authJSON({ message: "Convert care is unavailable. Please try again." }, 503);
  }
}
export async function POST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin." }, 403);
  try {
    const b = await readJson(req, 12000);
    if (!ACTIONS.includes(String(b.action)) || !isUuid(b.requestId) || !b.data || typeof b.data !== "object" || Array.isArray(b.data))
      return authJSON({ message: "Invalid request." }, 400);
    const c = await staffClient();
    if (!c) return signIn();
    const r = await c.rpc("care_convert_write", { p_action: b.action, p_data: b.data, p_request: b.requestId });
    return r.error ? rpcFailure(r.error, "044") : authJSON(r.data);
  } catch (e) {
    return authJSON(
      { message: e instanceof PayloadError ? e.message : "Not saved. Check your connection and try again." },
      e instanceof PayloadError ? e.status : 503,
    );
  }
}
