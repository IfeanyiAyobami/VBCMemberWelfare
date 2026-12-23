import { NextRequest } from "next/server";
import { actor } from "@/lib/home-cell/admin";
import { withRoute } from "@/lib/home-cell/route";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { isMemberId } from "@/lib/members/model";

export const dynamic = "force-dynamic";
const denied = () => authJSON({ message: "You don’t have access to this record. Refresh My people." }, 403);
const invalid = () => authJSON({ message: "Check the details and try again." }, 400);

async function handle(req: NextRequest) {
  const save = req.method === "POST";
  if (save && !hasSameOrigin(req)) return denied();
  let a;
  try {
    a = await actor();
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    if (reason === "UNAUTHENTICATED") return authJSON({ message: "Please sign in again." }, 401);
    if (["NO_ACCESS","SUSPENDED","FORBIDDEN","PASSWORD_CHANGE_REQUIRED"].includes(reason)) return denied();
    throw error;
  }
  const body = save ? await req.json() : null;
  const action = save ? "save" : req.nextUrl.searchParams.get("action");
  const id = save ? body?.membership : req.nextUrl.searchParams.get("membership");
  if (!save && !["progress","list","detail"].includes(action || "")) return invalid();
  if (action === "progress") {
    if (!a.coordinator || a.user.app_metadata?.hco_cell_login_for) return denied();
  } else {
    if (a.churchAdmin || a.coordinator || !a.assignments.some(r => r.role === "cell_leader")) return denied();
    if (action !== "list" && !isMemberId(id)) return invalid();
  }
  if (save && (!body?.fields || typeof body.fields !== "object" || Array.isArray(body.fields)
      || Object.keys(body).some(k => k !== "membership" && k !== "fields"))) return invalid();

  const { data, error } = await a.db.rpc("hco_member_verification", {
    p_actor: a.user.id, p_action: action, p_membership: action === "detail" || save ? id : null,
    p_data: save ? body.fields : {},
  });
  if (!error) return authJSON(data);
  if (error.code === "42501") return denied();
  if (error.code === "23505") return authJSON({
    message: "That number is already in use. Use a personal number or leave it blank if shared.",
  }, 409);
  if (error.code === "40001") return authJSON({
    message: "This record has changed. Reload the latest details before saving.", stale: true,
  }, 409);
  if (error.message === "BAD_PHONE")
    return authJSON({ message: "Check the phone number. Use 11 digits in Nigeria or include the country code." }, 400);
  if (error.message === "BAD_BIRTHDAY") return authJSON({ message: "Choose a valid birthday month and day." }, 400);
  if (error.code === "22023" || error.code === "23514") return invalid();
  return authJSON({ message: "Member verification is unavailable. Try again later or contact your Coordinator." }, 503);
}
export const GET = withRoute("member-verification", "GET", handle);
export const POST = withRoute("member-verification", "POST", handle);
