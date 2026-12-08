import { NextRequest } from "next/server";
import { withRoute } from "@/lib/home-cell/route";
import { actor } from "@/lib/home-cell/admin";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { isMemberId } from "@/lib/members/model";
export const dynamic = "force-dynamic";
// v4.17 — new official members waiting for the Home Cell Coordinator to choose a cell (migration 043).
const MESSAGES: Record<string, [string, number]> = {
  HCO_COORDINATOR_OR_ADMIN_REQUIRED: ["Only the Home Cell Coordinator or a Church Admin can place new members.", 403],
  HCO_QUEUE_STALE_REFRESH_FIRST: ["Someone else changed this person a moment ago. Refresh, check, then try again.", 409],
  HCO_QUEUE_ALREADY_DECIDED: ["This person has already been placed. Refresh to see where.", 409],
  HCO_QUEUE_ITEM_NOT_FOUND: ["This person is no longer in the list. Refresh.", 404],
  HCO_CELL_NOT_FOUND: ["Choose an open Home Cell from the list.", 400],
  HCO_MEMBER_OR_CELL_INACTIVE: ["This person's record is archived. Check the People register.", 409],
  HCO_ADDRESS_REQUIRED: ["Type where they live (at least 5 letters). Add a landmark if you can.", 400],
  HCO_ADDRESS_ALREADY_RECORDED: ["An address is already saved. Change it from the People register.", 409],
  HCO_NO_EXISTING_CELL_CHOOSE_ONE: ["They are not in any Home Cell yet. Choose one.", 400],
  HCO_MEMBER_HAS_CELL_GIVE_MOVE_REASON: ["They already belong to a Home Cell. To move them, say why (at least 5 letters). The move is then reviewed like any other transfer.", 400],
  HCO_TRANSFER_ALREADY_PENDING: ["A move for this person is already waiting for review in Transfers.", 409],
  HCO_INVALID_DECISION: ["Choose what to do.", 400],
};
function mapped(message: string) {
  const key = Object.keys(MESSAGES).find((k) => message.includes(k));
  return key ? MESSAGES[key] : null;
}
async function handleGET(req: NextRequest) {
  let a;
  try {
    a = await actor();
  } catch {
    return authJSON({ message: "Sign in again." }, 401);
  }
  const status = req.nextUrl.searchParams.get("status") === "done" ? "done" : "open";
  const r = await a.db.rpc("hco_assignment_queue_read", { p_actor: a.user.id, p_status: status });
  if (r.error) {
    const m = mapped(r.error.message);
    if (m) return authJSON({ message: m[0] }, m[1]);
    return authJSON(
      { message: r.error.code === "PGRST202" ? "Run migration 043 to switch on the new-member list." : "New-member list unavailable. Try again." },
      503,
    );
  }
  return authJSON({ ...(r.data as object), status });
}
async function handlePOST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin" }, 403);
  let a;
  try {
    a = await actor();
  } catch {
    return authJSON({ message: "Sign in again." }, 401);
  }
  const b = (await req.json()) as Record<string, unknown>;
  if (
    !isMemberId(b.id) ||
    !["assign", "keep", "address"].includes(String(b.decision)) ||
    !Number.isInteger(b.version) ||
    (b.cellId != null && !isMemberId(b.cellId)) ||
    (b.text != null && (typeof b.text !== "string" || b.text.length > 2000))
  )
    return authJSON({ message: "Choose what to do and try again." }, 400);
  if (b.decision === "assign" && !b.cellId) return authJSON({ message: "Choose a Home Cell." }, 400);
  const r = await a.db.rpc("hco_assignment_decide", {
    p_actor: a.user.id,
    p_id: b.id,
    p_decision: b.decision,
    p_version: b.version,
    p_cell: b.cellId ?? null,
    p_text: typeof b.text === "string" ? b.text.trim() : null,
  });
  if (r.error) {
    const m = mapped(r.error.message);
    return m ? authJSON({ message: m[0] }, m[1]) : authJSON({ message: "Could not save. Nothing was changed; try again." }, 503);
  }
  return authJSON({ ok: true, item: r.data });
}
export const GET = withRoute("assignment-queue", "GET", handleGET);
export const POST = withRoute("assignment-queue", "POST", handlePOST);
