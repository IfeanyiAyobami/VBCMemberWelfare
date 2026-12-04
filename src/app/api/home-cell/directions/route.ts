import { withRoute } from "@/lib/home-cell/route";
import { NextRequest } from "next/server";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { workspaceScope } from "@/lib/home-cell/workspace";
import { MAP_LINK, UUID } from "@/lib/home-cell/extras";
export const dynamic = "force-dynamic";
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
async function handlePOST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin" }, 403);
  try {
    const a = await workspaceScope(null);
    const body = await req.json().catch(() => null);
    if (!body || typeof body.cell_id !== "string" || !UUID.test(body.cell_id)) return authJSON({ message: "Choose a home cell." }, 400);
    if (!a.cells.some((c) => c.id === body.cell_id)) return authJSON({ message: "Outside your workspace" }, 403);
    const map = text(body.map_url, 500);
    if (map && !MAP_LINK.test(map)) return authJSON({ message: "Paste a link from Google Maps (it starts with https://maps.app.goo.gl/ or https://www.google.com/maps)." }, 400);
    const { data, error } = await a.db.rpc("hco_cell_directions_write", {
      p_actor: a.user.id,
      p_cell: body.cell_id,
      p_address: text(body.address, 600),
      p_landmark: text(body.landmark, 600),
      p_map_url: map,
    });
    if (error)
      return authJSON(
        {
          message:
            error.code === "42883" || error.code === "PGRST202"
              ? "Run migration 036 to save directions."
              : error.message.includes("HCO_")
                ? error.message
                : "Unable to save directions.",
        },
        error.code === "42501" ? 403 : 409,
      );
    return authJSON({ ok: true, result: data });
  } catch {
    return authJSON({ message: "Please sign in with active Home Cell access." }, 403);
  }
}
export const POST = withRoute("directions", "POST", handlePOST);
