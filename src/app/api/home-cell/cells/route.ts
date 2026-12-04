import { NextRequest } from "next/server";
import { withRoute } from "@/lib/home-cell/route";
import { workspaceScope } from "@/lib/home-cell/workspace";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { UUID, MAP_LINK } from "@/lib/home-cell/extras";
export const dynamic = "force-dynamic";
async function create(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin" }, 403);
  const a = await workspaceScope(null).catch(() => null);
  if (!a)
    return authJSON(
      { message: "Please sign in with active Home Cell access." },
      403,
    );
  if (!a.churchAdmin && !a.coordinator)
    return authJSON(
      { message: "Coordinator or Church Admin access required." },
      403,
    );
  const b = await req.json();
  if (
    typeof b.request_id !== "string" ||
    !UUID.test(b.request_id) ||
    typeof b.area_id !== "string" ||
    !UUID.test(b.area_id)
  )
    return authJSON({ message: "Choose an area." }, 400);
  for (const [key, max] of [
    ["name", 120],
    ["address", 600],
    ["landmark", 600],
    ["map_url", 500],
  ] as const)
    if (typeof b[key] !== "string" || b[key].length > max)
      return authJSON({ message: "Check the cell details." }, 400);
  if (!b.name.trim() || (b.map_url && !MAP_LINK.test(b.map_url)))
    return authJSON(
      {
        message:
          "Enter a name and a valid Google Maps link, or leave the link blank.",
      },
      400,
    );
  const { data, error } = await a.db.rpc("hco_cell_create", {
    p_actor: a.user.id,
    p_request: b.request_id,
    p_data: {
      name: b.name.trim(),
      area_id: b.area_id,
      address: b.address.trim(),
      landmark: b.landmark.trim(),
      map_url: b.map_url.trim(),
    },
  });
  if (error)
    return authJSON(
      {
        message: ["42883", "PGRST202"].includes(error.code)
          ? "Run migration 037 before adding home cells."
          : error.message.includes("HCO_")
            ? error.message
            : "The cell was not saved. Retry with the same details.",
      },
      error.code === "42501" ? 403 : 409,
    );
  return authJSON({ ok: true, result: data });
}
export const POST = withRoute("cells", "POST", create);
