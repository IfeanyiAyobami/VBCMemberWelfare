import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { readJson, PayloadError } from "@/lib/reliability/json";
export const dynamic = "force-dynamic";
function failure(error: { code?: string; message?: string }) {
  return authJSON(
    {
      message: ["42501", "22023", "23505"].includes(error.code || "")
        ? error.message
        : "CFC service unavailable. Check migrations 031 and 032.",
    },
    error.code === "42501"
      ? 403
      : error.code === "22023" || error.code === "23505"
        ? 400
        : 503,
  );
}
export async function GET(req: NextRequest) {
  try {
    const c = await createClient();
    const { data, error } = await c.rpc("care_cfc_read", {
      p_search: req.nextUrl.searchParams.get("search") || "",
    });
    if (error) return failure(error);
    // v4.15: joined people not yet in a class. Empty until migration 042 is run.
    const waiting = await c.rpc("care_cfc_waiting", {
      p_search: req.nextUrl.searchParams.get("search") || "",
    });
    return authJSON({
      ...(data as Record<string, unknown>),
      waiting: !waiting.error && Array.isArray(waiting.data) ? waiting.data : [],
    });
  } catch {
    return authJSON({ message: "CFC dashboard unavailable." }, 503);
  }
}
export async function POST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin." }, 403);
  try {
    const b = await readJson(req, 8192);
    if (
      typeof b.action !== "string" ||
      !b.data ||
      typeof b.data !== "object" ||
      Array.isArray(b.data)
    )
      return authJSON({ message: "Invalid CFC request." }, 400);
    const c = await createClient();
    // v4.17: add an existing (including legacy) member to the CFC waiting list (migration 043).
    if (b.action === "waitlist_add") {
      const d = b.data as Record<string, unknown>;
      if (typeof d.member !== "string" || !/^[0-9a-f-]{36}$/i.test(d.member))
        return authJSON({ message: "Choose a person from the list." }, 400);
      const r = await c.rpc("care_cfc_waitlist_add", {
        p_member: d.member,
        p_note: typeof d.note === "string" ? d.note.slice(0, 500) : null,
      });
      if (r.error?.code === "PGRST202")
        return authJSON(
          { message: "Run migration 043 to add people to the waiting list." },
          503,
        );
      return r.error ? failure(r.error) : authJSON({ ok: true, ...r.data });
    }
    const { data, error } = await c.rpc("care_cfc_write", {
      p_action: b.action,
      p_data: b.data,
    });
    return error ? failure(error) : authJSON({ ok: data === true });
  } catch (e) {
    return authJSON(
      {
        message:
          e instanceof PayloadError
            ? e.message
            : "Unable to save. Your form is unchanged; check the saved record before retrying.",
      },
      e instanceof PayloadError ? e.status : 503,
    );
  }
}
