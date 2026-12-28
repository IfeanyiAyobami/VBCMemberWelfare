import { createClient } from "@/lib/supabase/server";
import { authJSON } from "@/lib/auth/http";

export const dynamic = "force-dynamic";

/** Visitors whose first conversation is late, for their Friend and the Coordinator. */
export async function GET() {
  try {
    const client = await createClient();
    const {
      data: { user },
    } = await client.auth.getUser();
    if (!user) return authJSON({ message: "Sign in again to continue." }, 401);
    const { data, error } = await client.rpc("vbc_first_contact_alerts");
    if (error?.code === "42501") return authJSON({ mine: [], team: null, hours: 48 });
    if (error) return authJSON({ message: "Alerts are unavailable. Check migration 061." }, 503);
    return authJSON(data);
  } catch {
    return authJSON({ message: "Could not load alerts." }, 400);
  }
}
