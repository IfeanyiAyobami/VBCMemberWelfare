import "server-only";
import { createClient as createSupabase } from "@supabase/supabase-js";
/** A throwaway Supabase client: no cookies, no stored session. Used only to send and check a PIN reset code. */
export function codeClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw Error("SUPABASE_NOT_CONFIGURED");
  return createSupabase(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}
export const SENT_MESSAGE =
  "If that account can reset its PIN by email, a code is on its way to the email address on the account. No email after a few minutes? Ask your Coordinator to reset your PIN.";
