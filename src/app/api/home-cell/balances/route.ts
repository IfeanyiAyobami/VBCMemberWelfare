import { withRoute } from "@/lib/home-cell/route";
import { actor } from "@/lib/home-cell/admin";
import { authJSON } from "@/lib/auth/http";
import { mapV417 } from "@/lib/home-cell/service-errors";
export const dynamic = "force-dynamic";
// v4.17 every cell in your scope with its balance and any open ₦20,000 alert (migration 047).
async function handleGET() {
  let a;
  try { a = await actor(); } catch { return authJSON({ message: "Sign in again." }, 401); }
  const r = await a.db.rpc("hco_balances_read", { p_actor: a.user.id });
  if (r.error) {
    const m = mapV417(r.error.message);
    return m ? authJSON({ message: m[0] }, m[1]) : authJSON({ message: r.error.code === "PGRST202" ? "Run migration 047 to switch on cell balances." : "Balances unavailable." }, 503);
  }
  return authJSON(r.data);
}
export const GET = withRoute("balances", "GET", handleGET);
