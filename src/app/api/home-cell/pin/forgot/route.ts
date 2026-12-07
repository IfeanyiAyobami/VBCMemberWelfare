// v4.15: send a one-time email code so a Home Cell leader can reset a forgotten PIN.
// The answer is the same whether or not the account exists, so it can't be used to find leaders.
import { NextRequest } from "next/server";
import { withRoute } from "@/lib/home-cell/route";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { readJson, PayloadError } from "@/lib/reliability/json";
import { adminDb } from "@/lib/home-cell/admin";
import { authRateLimit } from "@/lib/home-cell/rate-limit";
import { loginIdentity } from "@/lib/home-cell/identity";
import { codeClient, SENT_MESSAGE } from "@/lib/home-cell/pin-recovery";
export const dynamic = "force-dynamic";
async function handlePOST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin." }, 403);
  try {
    const limited = await authRateLimit(req, "recover");
    if (limited) return limited;
    const b = await readJson(req, 1024);
    const identity = typeof b.identifier === "string" && b.identifier.length <= 254 ? loginIdentity(b.identifier) : null;
    if (!identity) return authJSON({ message: "Enter the email or phone number you sign in with." }, 400);
    const key = identity.email || identity.phone;
    const accountLimit = await authRateLimit(req, "recover", "pin-forgot:" + key);
    if (accountLimit) return accountLimit;
    const t = await adminDb().rpc("hco_leader_pin_recovery_target", { p_identity: key });
    if (t.error) throw Error("RECOVERY_UNAVAILABLE");
    if (t.data?.email) {
      const { error } = await codeClient().auth.signInWithOtp({ email: t.data.email, options: { shouldCreateUser: false } });
      if (error) {
        console.error(JSON.stringify({ event: "hco_pin_code_send_failed", status: error.status }));
        if (error.status === 429)
          return authJSON({ message: "Too many codes requested. Wait a few minutes, or ask your Coordinator to reset your PIN." }, 429);
      }
    }
    return authJSON({ message: SENT_MESSAGE });
  } catch (e) {
    if (e instanceof PayloadError) return authJSON({ message: e.message }, e.status);
    return authJSON({ message: "PIN reset is temporarily unavailable. Ask your Coordinator to reset your PIN." }, 503);
  }
}
export const POST = withRoute("pin-forgot", "POST", handlePOST);
