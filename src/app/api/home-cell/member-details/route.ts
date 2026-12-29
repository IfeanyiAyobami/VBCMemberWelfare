import { NextRequest } from "next/server";
import { withRoute } from "@/lib/home-cell/route";
import { authJSON } from "@/lib/auth/http";
import { workspaceScope } from "@/lib/home-cell/workspace";
import { isMemberId } from "@/lib/members/model";
export const dynamic = "force-dynamic";

/** v4.24.1: the Church member record behind one Home Cell membership, for Coordinators, Area Leaders
 * and Church Admins. Scoped to the cells the caller can see; read-only; no consent evidence or notes. */
const denied = () => authJSON({ message: "You don’t have access to this member. Refresh People." }, 403);
async function handleGET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("membership");
  if (!isMemberId(id)) return authJSON({ message: "Member not found." }, 404);
  let a;
  try {
    a = await workspaceScope(req.nextUrl.searchParams.get("scope"));
  } catch {
    return denied();
  }
  if (!a.manager) return denied();
  const cellIds = new Set(a.cells.map((c) => c.id));
  const link = await a.db
    .from("hco_member_cells")
    .select("id,member_id,cell_id,active")
    .eq("id", id)
    .maybeSingle();
  if (link.error) return authJSON({ message: "Member details are unavailable. Try again." }, 503);
  if (!link.data || !link.data.active || !cellIds.has(link.data.cell_id)) return denied();
  const [m, prefs, history] = await Promise.all([
    a.db
      .from("care_members")
      .select("id,other_names,surname,phone,email,status,occupation,residential_address,joined_on,birthday_month,birthday_day,anniversary_month,anniversary_day")
      .eq("id", link.data.member_id)
      .is("archived_at", null)
      .maybeSingle(),
    a.db
      .from("care_preferences")
      .select("contact_consent,sms_opt_in,email_opt_in")
      .eq("member_id", link.data.member_id)
      .maybeSingle(),
    a.db
      .from("hco_member_cells")
      .select("cell_id,active")
      .eq("member_id", link.data.member_id),
  ]);
  if (m.error) return authJSON({ message: "Member details are unavailable. Try again." }, 503);
  if (!m.data) return authJSON({ message: "Member not found." }, 404);
  const r = m.data;
  const md = (mo: number | null, d: number | null) => (mo && d ? { month: mo, day: d } : null);
  return authJSON({
    member: {
      first: r.other_names || "",
      last: r.surname || "",
      phone: r.phone || "",
      email: r.email || "",
      status: r.status || "",
      occupation: r.occupation || "",
      address: r.residential_address || "",
      joined: r.joined_on || null,
      birthday: md(r.birthday_month, r.birthday_day),
      anniversary: md(r.anniversary_month, r.anniversary_day),
      consent: prefs.data ? prefs.data.contact_consent === true : null,
      otherCells: (history.data || []).filter((h) => h.active && h.cell_id !== link.data!.cell_id && cellIds.has(h.cell_id)).map((h) => h.cell_id),
    },
  });
}
export const GET = withRoute("member-details", "GET", handleGET);
