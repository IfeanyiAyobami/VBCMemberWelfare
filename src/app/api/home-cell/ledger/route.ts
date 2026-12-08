import { NextRequest } from "next/server";
import { withRoute } from "@/lib/home-cell/route";
import { actor } from "@/lib/home-cell/admin";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { isMemberId } from "@/lib/members/model";
import { mapV417 } from "@/lib/home-cell/service-errors";
export const dynamic = "force-dynamic";
// v4.17 cell running balance, remittances and expense approval (migration 047).
const ACTIONS = ["remittance_submit", "remittance_confirm", "remittance_reject", "expense_approve", "expense_reject", "opening", "adjustment", "reverse"];
function fail(e: { message?: string; code?: string }) {
  const m = mapV417(e.message);
  if (m) return authJSON({ message: m[0] }, m[1]);
  return authJSON({ message: e.code === "PGRST202" ? "Run migration 047 to switch on cell balances." : "Not available right now. Nothing was changed; try again." }, 503);
}
async function handleGET(req: NextRequest) {
  let a;
  try { a = await actor(); } catch { return authJSON({ message: "Sign in again." }, 401); }
  const cell = req.nextUrl.searchParams.get("cell");
  if (!isMemberId(cell)) return authJSON({ message: "Choose a Home Cell." }, 400);
  const r = await a.db.rpc("hco_ledger_read", { p_actor: a.user.id, p_cell: cell });
  return r.error ? fail(r.error) : authJSON(r.data);
}
async function handlePOST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin" }, 403);
  let a;
  try { a = await actor(); } catch { return authJSON({ message: "Sign in again." }, 401); }
  const b = (await req.json()) as Record<string, unknown>;
  const s = (k: string, n: number) => (typeof b[k] === "string" ? (b[k] as string).slice(0, n) : "");
  if (!ACTIONS.includes(String(b.action)) || (b.id != null && !isMemberId(b.id)) || (b.cell_id != null && !isMemberId(b.cell_id)) || (b.request_id != null && !isMemberId(b.request_id)) ||
    (b.amount != null && !/^\d{1,12}(\.\d{1,2})?$/.test(String(b.amount))))
    return authJSON({ message: "Check the form and try again." }, 400);
  const r = await a.db.rpc("hco_ledger_write", {
    p_actor: a.user.id,
    p_data: { action: b.action, id: b.id ?? null, cell_id: b.cell_id ?? null, request_id: b.request_id ?? null, amount: b.amount != null ? String(b.amount) : null,
      date: s("date", 10), method: s("method", 20), reference: s("reference", 120), receiving_officer: s("receiving_officer", 120), note: s("note", 1000), direction: b.direction === "in" ? "in" : "out" },
  });
  return r.error ? fail(r.error) : authJSON({ ok: true, result: r.data });
}
export const GET = withRoute("ledger", "GET", handleGET);
export const POST = withRoute("ledger", "POST", handlePOST);
