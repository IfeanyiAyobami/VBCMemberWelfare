import { passwordPOST } from "@/lib/home-cell/password-login";
import { withRoute } from "@/lib/home-cell/route";
import { saveLoginPreference } from "@/lib/auth/login-preference";
import { NextRequest } from "next/server";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { readJson, PayloadError } from "@/lib/reliability/json";
import { adminDb } from "@/lib/home-cell/admin";
import { authRateLimit } from "@/lib/home-cell/rate-limit";
import { loginIdentity } from "@/lib/home-cell/identity";
import { createClient } from "@/lib/supabase/server";
import { checkPin, validPin } from "@/lib/home-cell/pin";
export const dynamic = "force-dynamic";
// Log only fixed stages and provider error codes. Never raw errors, identifiers or tokens.
function safeProviderCode(error: unknown): string | null {
  if (!error || typeof error !== "object" || !("code" in error)) return null;
  const code = (error as { code?: unknown }).code;
  if (typeof code !== "string") return null;
  return /^(?:[0-9A-Z]{5}|PGRST[0-9]{3})$/.test(code) || ["unexpected_failure", "user_not_found", "email_not_confirmed", "otp_expired", "over_request_rate_limit", "over_email_send_rate_limit", "validation_failed", "bad_jwt", "not_admin", "user_banned"].includes(code) ? code : "other_provider_error";
}
async function handlePOST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin." }, 403);
  let stage = "read_request";
  let providerCode: string | null = null;
  try {
    // Read the body once. Reading a clone and abandoning the original left
    // oversized requests hanging instead of answering 413 (fixed in v4.12).
    const b = await readJson(req, 4096);
    if (b.mode === "staff")
      return passwordPOST(
        new NextRequest(req.url, {
          method: "POST",
          headers: req.headers,
          body: JSON.stringify(b),
        }),
      );
    stage = "rate_limit";
    const limit = await authRateLimit(req, "login");
    if (limit) return limit;
    const identity =
      typeof b.identifier === "string" && b.identifier.length <= 254
        ? loginIdentity(b.identifier)
        : null;
    if (!identity || !validPin(b.pin))
      return authJSON(
        {
          message:
            "Enter an email or phone number and exactly four PIN digits.",
        },
        400,
      );
    const secret = process.env.HOME_CELL_PIN_SECRET;
    if (!secret || secret.length < 32)
      return authJSON(
        { message: "Home Cell leader sign-in is not configured." },
        503,
      );
    stage = "admin_client";
    const db = adminDb();
    stage = "pin_lookup";
    const a = await db.rpc("hco_leader_pin_attempt", {
      p_identity: identity.email || identity.phone,
    });
    if (a.error) { providerCode = safeProviderCode(a.error); throw Error("PROTECTION_UNAVAILABLE"); }
    stage = "pin_verification";
    const r = a.data;
    const accepted = await checkPin(
      b.pin,
      r?.pin_hash || "0".repeat(32) + ":" + "0".repeat(128),
      secret,
    );
    if (!accepted || !r?.user_id)
      return authJSON(
        {
          message:
            "Unable to sign in. Check your details or ask the administrator to reset your PIN if attempts are locked.",
        },
        401,
      );
    stage = "access_completion";
    const allowed = await db.rpc("hco_leader_pin_complete", {
      p_user: r.user_id,
      p_version: r.version,
    });
    if (allowed.error || allowed.data !== true)
      return authJSON(
        {
          message:
            "Unable to sign in. Ask the administrator to check your Home Cell leader access.",
        },
        401,
      );
    stage = "auth_user_lookup";
    const user = await db.auth.admin.getUserById(r.user_id);
    if (user.error || !user.data.user?.email) { providerCode = safeProviderCode(user.error); throw Error("ACCOUNT_UNAVAILABLE"); }
    // Generate a server-only one-time token after successful PIN verification. No email is sent.
    stage = "session_link";
    const link = await db.auth.admin.generateLink({
      type: "magiclink",
      email: user.data.user.email,
    });
    if (link.error || !link.data.properties?.hashed_token) { providerCode = safeProviderCode(link.error); throw Error("SESSION_UNAVAILABLE"); }
    stage = "session_client";
    const client = await createClient({ remember: b.remember === true });
    stage = "session_verification";
    const signed = await client.auth.verifyOtp({
      type: "magiclink",
      token_hash: link.data.properties.hashed_token,
    });
    if (signed.error || signed.data.user?.id !== r.user_id) {
      providerCode = safeProviderCode(signed.error);
      await client.auth.signOut({ scope: "local" });
      throw Error("SESSION_UNAVAILABLE");
    }
    stage = "session_preference";
    await saveLoginPreference(b.remember === true);
    return authJSON({ next: "/home-cell" });
  } catch (e) {
    if (!(e instanceof PayloadError)) {
      const known = ["PROTECTION_UNAVAILABLE", "ACCOUNT_UNAVAILABLE", "SESSION_UNAVAILABLE", "HCO_SERVER_NOT_CONFIGURED"];
      const reason = e instanceof Error && known.includes(e.message) ? e.message : "UNEXPECTED_FAILURE";
      console.error(JSON.stringify({ event: "hco_login_failure", stage, reason, provider_code: providerCode }));
    }
    return authJSON(
      {
        message:
          e instanceof PayloadError
            ? e.message
            : "Home Cell leader sign-in is temporarily unavailable.",
      },
      e instanceof PayloadError ? e.status : 503,
    );
  }
}

export const POST = withRoute("login", "POST", handlePOST);
