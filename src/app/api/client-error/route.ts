import { NextRequest } from "next/server";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { readJson } from "@/lib/reliability/json";
import { adminDb } from "@/lib/home-cell/admin";
import { createClient } from "@/lib/supabase/server";
import {
  ERROR_KINDS,
  browserFamily,
  scrubMessage,
  scrubPage,
} from "@/lib/reliability/scrub";

/** Screens report crashes here. Never stores contact details or record IDs. */
export async function POST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ ok: false }, 403);
  try {
    const b = await readJson(req, 2048);
    const kind = ERROR_KINDS.find((k) => k === b.kind);
    const message = scrubMessage(b.message);
    if (!kind || !message) return authJSON({ ok: false }, 400);
    const secret =
      process.env.HCO_RATE_LIMIT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!secret) return authJSON({ ok: false }, 503);
    const ip =
      process.env.NETLIFY === "true"
        ? req.headers.get("x-nf-client-connection-ip")?.trim()
        : undefined;
    const db = adminDb();
    const bucket = createHmac("sha256", secret)
      .update("client-error:" + (ip && isIP(ip) ? ip : "shared-unknown"))
      .digest("hex");
    const limit = await db.rpc("hco_rate_limit", {
      p_bucket: bucket,
      p_limit: 40,
      p_window: 600,
    });
    if (limit.error || !limit.data?.allowed) return authJSON({ ok: false }, 429);
    const { error } = await db.rpc("vbc_client_error_log", {
      p: {
        kind,
        message,
        page: scrubPage(b.page),
        version: String(b.version || "unknown").replace(/[^0-9a-z.+-]/gi, "").slice(0, 24) || "unknown",
        browser: browserFamily(req.headers.get("user-agent")),
      },
    });
    if (error) return authJSON({ ok: false }, 503);
    return authJSON({ ok: true });
  } catch {
    return authJSON({ ok: false }, 400);
  }
}

/** Church Office administrators: errors from the last 14 days. */
export async function GET(req: NextRequest) {
  const days = Math.min(90, Math.max(1, Number(req.nextUrl.searchParams.get("days")) || 14));
  try {
    const client = await createClient();
    const {
      data: { user },
    } = await client.auth.getUser();
    if (!user) return authJSON({ message: "Sign in again to continue." }, 401);
    const { data, error } = await client.rpc("vbc_client_errors_recent", { p_days: days });
    if (error?.code === "42501")
      return authJSON({ message: "App health is for Church Office administrators." }, 403);
    if (error)
      return authJSON({ message: "App health is unavailable. Check migration 061." }, 503);
    return authJSON({ errors: data ?? [], days });
  } catch {
    return authJSON({ message: "Could not load app health. Please try again." }, 400);
  }
}
