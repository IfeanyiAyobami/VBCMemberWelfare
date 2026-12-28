import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { readJson } from "@/lib/reliability/json";

export const dynamic = "force-dynamic";

async function call(op: string, p: Record<string, unknown> = {}) {
  const client = await createClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return authJSON({ message: "Sign in again to continue." }, 401);
  const { data, error } = await client.rpc("vbc_friend_digest", { op, p });
  if (!error) return authJSON(data);
  if (error.code === "42501") return authJSON({ message: "Morning reminders are for Friends." }, 403);
  if (error.code === "22023") return authJSON({ message: "Enter your WhatsApp number, e.g. 0803 555 0199." }, 400);
  return authJSON({ message: "Morning reminders are unavailable. Check migration 061." }, 503);
}
export async function GET() {
  try {
    return await call("status");
  } catch {
    return authJSON({ message: "Please try again." }, 400);
  }
}
/** A Friend opts in or out of the 7am WhatsApp reminder for their own number. */
export async function POST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin." }, 403);
  try {
    const { op, phone } = await readJson(req, 512);
    if (op !== "join" && op !== "leave") return authJSON({ message: "Choose an action." }, 400);
    return await call(op, op === "join" ? { phone: String(phone || "") } : {});
  } catch {
    return authJSON({ message: "Please try again." }, 400);
  }
}
