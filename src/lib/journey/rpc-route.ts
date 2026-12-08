import "server-only";
import { getStaffSession } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { authJSON } from "@/lib/auth/http";
/** Shared helpers for v4.17 Follow Through routes. Database messages for 22023/23505/42501/40001 are written for people. */
export async function staffClient() {
  const client = await createClient();
  const session = await getStaffSession(client);
  return session.status === "ready" ? client : null;
}
export function rpcFailure(error: { code?: string; message?: string }, migration: string) {
  const code = error.code || "";
  if (code === "PGRST202")
    return authJSON({ message: `Run migration ${migration} to switch this on.` }, 503);
  const status =
    code === "42501" ? 403 : code === "40001" || code === "23505" ? 409 : code.startsWith("22") ? 400 : 503;
  return authJSON(
    { message: status === 503 ? "Service unavailable. Please try again." : error.message || "Unable to save." },
    status,
  );
}
export const isUuid = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export const signIn = () => authJSON({ message: "Sign in with an active staff account." }, 403);
