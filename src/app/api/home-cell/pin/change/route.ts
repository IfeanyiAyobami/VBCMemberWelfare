// v4.15: a signed-in Home Cell leader changes their own four-digit PIN after entering the current one.
import { NextRequest } from "next/server";
import { withRoute } from "@/lib/home-cell/route";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { readJson, PayloadError } from "@/lib/reliability/json";
import { actor, adminDb } from "@/lib/home-cell/admin";
import { authRateLimit } from "@/lib/home-cell/rate-limit";
import { checkPin, hashPin, validPin, weakPin } from "@/lib/home-cell/pin";
export const dynamic = "force-dynamic";
async function handlePOST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin." }, 403);
  try {
    const b = await readJson(req, 1024);
    const a = await actor().catch(() => null);
    if (!a) return authJSON({ message: "Sign in again to change your PIN." }, 401);
    const limit = await authRateLimit(req, "login", "pin-change:" + a.user.id);
    if (limit) return limit;
    if (!validPin(b.current) || !validPin(b.next))
      return authJSON({ message: "Enter your current PIN and a new PIN, each exactly four digits." }, 400);
    if (weakPin(b.next))
      return authJSON({ message: "That PIN is too easy to guess. Avoid repeated digits and runs like 1234." }, 400);
    const secret = process.env.HOME_CELL_PIN_SECRET;
    if (!secret || secret.length < 32) return authJSON({ message: "PIN changes are not configured." }, 503);
    const db = adminDb();
    const t = await db.rpc("hco_leader_pin_attempt_user", { p_user: a.user.id });
    if (t.error) throw Error("PROTECTION_UNAVAILABLE");
    if (t.data?.locked)
      return authJSON({ message: "Too many tries. Wait 15 minutes, or ask your Coordinator to reset your PIN." }, 429);
    if (!t.data?.user_id)
      return authJSON({ message: "Only leaders who sign in with a PIN can change one here." }, 403);
    const okCurrent = await checkPin(b.current, t.data.pin_hash, secret);
    if (!okCurrent) return authJSON({ message: "Your current PIN is not right. Try again." }, 400);
    if (await checkPin(b.next, t.data.pin_hash, secret))
      return authJSON({ message: "Choose a PIN different from your current one." }, 400);
    const saved = await db.rpc("hco_leader_pin_self_save", {
      p_user: a.user.id,
      p_version: t.data.version,
      p_hash: await hashPin(b.next, secret),
    });
    if (saved.error)
      return authJSON(
        {
          message: String(saved.error.message).includes("HCO_PIN_CHANGED_ELSEWHERE")
            ? "Your PIN was changed somewhere else. Sign in again with the new PIN."
            : "Your PIN could not be changed. Ask your Coordinator to check your access.",
        },
        409,
      );
    return authJSON({ message: "PIN changed. Use your new PIN next time you sign in." });
  } catch (e) {
    if (e instanceof PayloadError) return authJSON({ message: e.message }, e.status);
    return authJSON({ message: "PIN changes are temporarily unavailable. Please try again." }, 503);
  }
}
export const POST = withRoute("pin-change", "POST", handlePOST);
