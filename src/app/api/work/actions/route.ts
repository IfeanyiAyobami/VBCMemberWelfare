import { type NextRequest } from "next/server";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { createClient } from "@/lib/supabase/server";
import { getStaffSession } from "@/lib/auth/staff";
import { readJson } from "@/lib/reliability/json";
export async function POST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin." }, 403);
  try {
    const { op, viewer, ...p } = await readJson(req, 8192);
    const client = await createClient(),
      session = await getStaffSession(client);
    if (session.status !== "ready" || session.staff.user_id !== viewer)
      return authJSON({ message: "Sign in again. Your account changed." }, 403);
    if (typeof op !== "string") throw Error();
    if (op.startsWith("mfa_")) {
      if (session.staff.role !== "administrator")
        return authJSON({ message: "Administrator required." }, 403);
      const factors = await client.auth.mfa.listFactors();
      if (factors.error) throw Error();
      const factor = factors.data.totp.find((f) => f.status === "verified");
      if (op === "mfa_setup") {
        if (factor) return authJSON({ factor: factor.id });
        const setup = await client.auth.mfa.enroll({
          factorType: "totp",
          issuer: "Vine Branch Member Care",
        });
        if (setup.error) throw Error();
        return authJSON({
          factor: setup.data.id,
          secret: setup.data.totp.secret,
        });
      }
      if (
        op === "mfa_verify" &&
        typeof p.factor === "string" &&
        typeof p.code === "string" &&
        /^\d{6}$/.test(p.code)
      ) {
        const { error } = await client.auth.mfa.challengeAndVerify({
          factorId: p.factor,
          code: p.code,
        });
        return error
          ? authJSON(
              { message: "Code not accepted. Try your latest code." },
              400,
            )
          : authJSON({ ok: true });
      }
      return authJSON({ message: "Enter six digits." }, 400);
    }
    const { data, error } = await client.rpc("vbc_actions", { op, p });
    if (error) {
      const messages: Record<string, string> = {
        SAFETY_REQUIRED:
          "Ask the office to verify the safe contact route first. For a guardian, confirm who you contacted.",
        VISIT_PERMISSION: "A recorded yes for a home visit is required.",
        PAIR_REQUIRED: "Select a second worker.",
        "42501": "Access denied. Check your role and verification.",
        "23505": "Already recorded. Refresh to check the record.",
        P0002: "Already reviewed or no longer available.",
        "22023": "Check the details, permissions and dates.",
      };
      return authJSON(
        {
          message:
            messages[error.message] ||
            messages[error.code] ||
            "Could not confirm. Keep this screen open and retry.",
        },
        error.code === "42501" ? 403 : 409,
      );
    }
    return authJSON(data);
  } catch {
    return authJSON({ message: "Service unavailable. Please retry." }, 503);
  }
}
