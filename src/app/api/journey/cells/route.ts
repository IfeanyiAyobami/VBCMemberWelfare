import { getStaffSession } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { authJSON } from "@/lib/auth/http";
export const dynamic = "force-dynamic";
// Active Home Cells for the "officially joined" form. Read-only; needs migration 042.
export async function GET() {
  try {
    const client = await createClient();
    const session = await getStaffSession(client);
    if (session.status !== "ready")
      return authJSON({ message: "Sign in with an active staff account." }, 403);
    const { data, error } = await client.rpc("care_journey_cells");
    if (error?.code === "PGRST202") return authJSON({ cells: [], ready: false });
    if (error)
      return authJSON(
        { message: error.code === "42501" ? "Not authorized." : "Home Cell list unavailable." },
        error.code === "42501" ? 403 : 503,
      );
    return authJSON({ cells: Array.isArray(data) ? data : [], ready: true });
  } catch {
    return authJSON({ message: "Home Cell list unavailable." }, 503);
  }
}
