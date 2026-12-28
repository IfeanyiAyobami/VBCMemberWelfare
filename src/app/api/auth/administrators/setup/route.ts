import type { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { getSupabaseConfig } from "@/lib/auth/config";
import { boundedFetch } from "@/lib/reliability/fetch";
import { adminDb } from "@/lib/home-cell/admin";
import { authRateLimit } from "@/lib/home-cell/rate-limit";
import { readJson, PayloadError } from "@/lib/reliability/json";

const invalid = () =>
  authJSON(
    {
      message:
        "This setup link is invalid, expired or already used. Ask the church office for help.",
    },
    400,
  );
export async function POST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin." }, 403);
  try {
    const { token, password } = await readJson(req, 4096);
    if (typeof token !== "string" || !/^[a-zA-Z0-9_-]{32,256}$/.test(token))
      return invalid();
    if (
      typeof password !== "string" ||
      password.length < 12 ||
      Buffer.byteLength(password) > 72 ||
      !/[a-z]/.test(password) ||
      !/[A-Z]/.test(password) ||
      !/[0-9]/.test(password) ||
      !/[^a-zA-Z0-9\s]/.test(password)
    )
      return authJSON(
        {
          message:
            "Use at least 12 characters with upper and lower case, a number and a symbol (maximum 72 bytes).",
        },
        400,
      );
    const limited = await authRateLimit(req, "recover");
    if (limited) return limited;
    const cfg = getSupabaseConfig();
    if (!cfg.ready) return invalid();
    // Keep the one-time recovery session isolated from any signed-in user on this device.
    const auth = createClient(cfg.url, cfg.key, {
      global: { fetch: boundedFetch },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }).auth;
    const result = await auth.verifyOtp({
      type: "recovery",
      token_hash: token,
    });
    const user = result.data.user;
    if (result.error || !user) return invalid();
    try {
      if (user.app_metadata?.office_setup_pending !== true) return invalid();
      const db = adminDb();
      const check = await db
        .from("care_staff")
        .select("role,is_active")
        .eq("user_id", user.id)
        .maybeSingle();
      if (
        check.error ||
        check.data?.role !== "administrator" ||
        !check.data.is_active
      )
        return invalid();
      const changed = await db.auth.admin.updateUserById(user.id, {
        password,
        app_metadata: { office_setup_pending: false },
      });
      if (changed.error) throw Error("UPDATE");
      return authJSON({ ready: true });
    } finally {
      await auth.signOut({ scope: "local" });
    }
  } catch (e) {
    return e instanceof PayloadError
      ? authJSON({ message: e.message }, e.status)
      : authJSON(
          {
            message:
              "Could not confirm setup. Try signing in or contact the church office.",
          },
          503,
        );
  }
}
