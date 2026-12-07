// v4.15: check the emailed code, then save the leader's new PIN. Signs the PIN identity out on other devices.
import { NextRequest } from "next/server";
import { withRoute } from "@/lib/home-cell/route";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { readJson, PayloadError } from "@/lib/reliability/json";
import { adminDb } from "@/lib/home-cell/admin";
import { authRateLimit } from "@/lib/home-cell/rate-limit";
import { loginIdentity } from "@/lib/home-cell/identity";
import { hashPin, validPin, weakPin } from "@/lib/home-cell/pin";
import { codeClient } from "@/lib/home-cell/pin-recovery";
export const dynamic = "force-dynamic";
const WRONG = "That code is not right or has expired. Check the latest email, or request a new code.";
async function handlePOST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin." }, 403);
  try {
    const limited = await authRateLimit(req, "recover");
    if (limited) return limited;
    const b = await readJson(req, 1024);
    const identity = typeof b.identifier === "string" && b.identifier.length <= 254 ? loginIdentity(b.identifier) : null;
    const code = typeof b.code === "string" ? b.code.replace(/\s/g, "") : "";
    if (!identity || !/^\d{6,10}$/.test(code) || !validPin(b.next))
      return authJSON({ message: "Enter the code from the email and a new four-digit PIN." }, 400);
    if (weakPin(b.next))
      return authJSON({ message: "That PIN is too easy to guess. Avoid repeated digits and runs like 1234." }, 400);
    const key = identity.email || identity.phone;
    const accountLimit = await authRateLimit(req, "recover", "pin-reset:" + key);
    if (accountLimit) return accountLimit;
    const secret = process.env.HOME_CELL_PIN_SECRET;
    if (!secret || secret.length < 32) return authJSON({ message: "PIN reset is not configured." }, 503);
    const db = adminDb();
    const t = await db.rpc("hco_leader_pin_recovery_target", { p_identity: key });
    if (t.error) throw Error("RECOVERY_UNAVAILABLE");
    if (!t.data?.email || !t.data?.user_id) return authJSON({ message: WRONG }, 400);
    const c = codeClient();
    const v = await c.auth.verifyOtp({ email: t.data.email, token: code, type: "email" });
    const verifiedId = v.data?.user?.id;
    await c.auth.signOut({ scope: "local" }).catch(() => undefined);
    if (v.error || !verifiedId || verifiedId !== t.data.owner_id) return authJSON({ message: WRONG }, 400);
    const saved = await db.rpc("hco_leader_pin_recover_save", { p_user: t.data.user_id, p_hash: await hashPin(b.next, secret) });
    if (saved.error || saved.data !== true)
      return authJSON({ message: "Your PIN could not be reset. Ask your Coordinator to check your access." }, 409);
    return authJSON({ message: "PIN reset. Sign in with your new PIN.", next: "/home-cell/login" });
  } catch (e) {
    if (e instanceof PayloadError) return authJSON({ message: e.message }, e.status);
    return authJSON({ message: "PIN reset is temporarily unavailable. Ask your Coordinator to reset your PIN." }, 503);
  }
}
export const POST = withRoute("pin-reset", "POST", handlePOST);
