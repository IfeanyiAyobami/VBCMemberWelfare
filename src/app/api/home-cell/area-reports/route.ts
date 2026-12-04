import { withRoute } from "@/lib/home-cell/route";
import { NextRequest } from "next/server";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { workspaceScope } from "@/lib/home-cell/workspace";
import { UUID } from "@/lib/home-cell/extras";
export const dynamic = "force-dynamic";
async function handlePOST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin" }, 403);
  try {
    const a = await workspaceScope(null);
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return authJSON({ message: "Invalid request" }, 400);
    if (!["save", "submit", "approve", "correction"].includes(body.action)) return authJSON({ message: "Unsupported action" }, 400);
    if (typeof body.area_id !== "string" || !UUID.test(body.area_id) || typeof body.report_month !== "string" || !/^\d{4}-\d{2}-01$/.test(body.report_month))
      return authJSON({ message: "Choose an area and month." }, 400);
    if (!a.cells.some((c) => c.area_id === body.area_id)) return authJSON({ message: "Outside your workspace" }, 403);
    const notes: Record<string, string> = {};
    if (body.notes && typeof body.notes === "object" && !Array.isArray(body.notes))
      for (const k of ["high", "concern", "prayer", "care"]) if (typeof body.notes[k] === "string") notes[k] = body.notes[k].slice(0, 3000);
    const { data, error } = await a.db.rpc("hco_area_report_write", {
      p_actor: a.user.id,
      p_action: body.action,
      p_data: {
        area_id: body.area_id,
        report_month: body.report_month,
        version: Number.isInteger(body.version) ? body.version : null,
        notes,
        reason: typeof body.reason === "string" ? body.reason.slice(0, 2000) : "",
      },
    });
    if (error)
      return authJSON(
        {
          message:
            error.code === "42883" || error.code === "PGRST202"
              ? "Run migration 036 to turn on monthly area reports."
              : error.message.includes("HCO_")
                ? error.message
                : "Unable to save. Refresh and try again.",
        },
        error.code === "42501" ? 403 : 409,
      );
    return authJSON({ ok: true, result: data });
  } catch {
    return authJSON({ message: "Please sign in with active Home Cell access." }, 403);
  }
}
export const POST = withRoute("area-reports", "POST", handlePOST);
