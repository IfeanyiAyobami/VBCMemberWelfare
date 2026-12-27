import { type NextRequest } from "next/server";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { getStaffSession } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { readJson, PayloadError } from "@/lib/reliability/json";
export const dynamic = "force-dynamic";
// Read-only POST keeps searches and person identifiers out of access logs.
export async function POST(req: NextRequest) {
  if (!hasSameOrigin(req))
    return authJSON({ message: "Use the Member Care website." }, 403);
  try {
    const { action, ...p } = await readJson(req, 2048);
    const db = await createClient(),
      session = await getStaffSession(db);
    if (session.status !== "ready")
      return authJSON(
        { message: "Please sign in again." },
        session.status === "unavailable" ? 503 : 401,
      );
    if (p.viewer !== session.staff.user_id)
      return authJSON(
        { message: "The signed-in account changed. Reload this page." },
        403,
      );
    if (
      typeof action !== "string" ||
      ![
        "home",
        "person",
        "people",
        "metrics",
        "imports",
        "messages",
        "security",
      ].includes(action)
    )
      return authJSON({ message: "Choose a dashboard view." }, 400);
    const { data, error } = await db.rpc("vbc_work", { action, p });
    if (error?.code === "42501")
      return authJSON(
        { message: "This view is outside your current access." },
        403,
      );
    if (error || !data) throw Error();
    return authJSON(data);
  } catch (e) {
    return e instanceof PayloadError
      ? authJSON({ message: e.message }, e.status)
      : authJSON(
          {
            message:
              "Could not load your work. Retry or ask the office to check update 058.",
          },
          503,
        );
  }
}
