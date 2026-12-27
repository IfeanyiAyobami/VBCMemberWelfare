import { withRoute } from "@/lib/home-cell/route";
import { publicLoginEmail } from "@/lib/home-cell/phone-usernames";
import { NextRequest } from "next/server";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { workspaceScope } from "@/lib/home-cell/workspace";
import { normalizeMemberPhone, validMilestone } from "@/lib/members/model";
export const dynamic = "force-dynamic";
async function handleGET(req: NextRequest) {
  try {
    const a = await workspaceScope(req.nextUrl.searchParams.get("scope"));
    const from =
      req.nextUrl.searchParams.get("from") ||
      new Date().toISOString().slice(0, 8) + "01";
    const to =
      req.nextUrl.searchParams.get("to") ||
      new Date().toISOString().slice(0, 10);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(to) ||
      from > to
    )
      return authJSON({ message: "Choose a valid date range" }, 400);
    const filteredCells = a.cells.filter(
      (c) =>
        (!req.nextUrl.searchParams.get("cell") ||
          c.id === req.nextUrl.searchParams.get("cell")) &&
        (!req.nextUrl.searchParams.get("area") ||
          c.area_id === req.nextUrl.searchParams.get("area")),
    );
    const ids = filteredCells.map((c) => c.id),
      areaIds = [...new Set(a.cells.map((c) => c.area_id))];
    const limit = 50000;
    // Every request uses the actor's already-filtered cells. Never return a truncated register.
    async function pages<T>(
      make: (
        lo: number,
        hi: number,
      ) => PromiseLike<{
        data: T[] | null;
        count: number | null;
        error: { code: string } | null;
      }>,
    ) {
      const data: T[] = [];
      let total: number | null = null;
      while (data.length < limit) {
        const part = await make(data.length, data.length + 499);
        if (part.error) return { ...part, data };
        if (total !== null && part.count !== total) throw Error("DATA_CHANGED");
        total = part.count;
        data.push(...(part.data || []));
        if (!part.data?.length || total === null || data.length >= total) break;
      }
      return { data, count: total, error: null };
    }
    const [areas, memberships, meetings, visits, announcements] =
      await Promise.all([
        a.db
          .from("hco_areas")
          .select("id,name", { count: "exact" })
          .in("id", areaIds)
          .order("name"),
        pages((lo, hi) =>
          a.db
            .from("hco_member_cells")
            .select(
              "id,member_id,cell_id,care_members(id,other_names,surname,phone,email,status)",
              { count: "exact" },
            )
            .eq("active", true)
            .in("cell_id", ids)
            .order("id")
            .range(lo, hi),
        ),
        pages((lo, hi) =>
          a.db
            .from("hco_meetings")
            .select("*", { count: "exact" })
            .in("cell_id", ids)
            .gte("meeting_date", from)
            .lte("meeting_date", to)
            .order("meeting_date", { ascending: false })
            .order("id")
            .range(lo, hi),
        ),
        pages((lo, hi) =>
          a.db
            .from("hco_visits")
            .select(
              "*,care_members(id,other_names,surname,phone,email,status),care_guest_submissions(id,other_names,surname,phone,email)",
              { count: "exact" },
            )
            .in("cell_id", ids)
            .gte("visited_at", from + "T00:00:00+01:00")
            .lte("visited_at", to + "T23:59:59.999+01:00")
            .order("visited_at", { ascending: false })
            .order("id")
            .range(lo, hi),
        ),
        pages((lo, hi) =>
          a.db
            .from("hco_announcements")
            .select("*", { count: "exact" })
            .or(
              [
                "and(area_id.is.null,cell_id.is.null)",
                ...(ids.length ? [`cell_id.in.(${ids.join(",")})`] : []),
                ...(areaIds.length
                  ? [`area_id.in.(${areaIds.join(",")})`]
                  : []),
              ].join(","),
            )
            .order("created_at", { ascending: false })
            .order("id")
            .range(lo, hi),
        ),
      ]);
    const results = [areas, memberships, meetings, visits, announcements];
    if (results.some((r) => r.error)) {
      const missing = results.some(
        (r) =>
          r.error?.code === "42P01" ||
          r.error?.code === "42703" ||
          r.error?.code === "PGRST204",
      );
      return authJSON(
        {
          message: missing
            ? "Run migration 011 before opening the new workspace."
            : "Workspace data is unavailable. Check server configuration and database access.",
        },
        503,
      );
    }
    if (
      results.some(
        (r) =>
          (r.data?.length || 0) >= limit ||
          (r.count !== null && r.count > (r.data?.length || 0)),
      )
    )
      return authJSON(
        {
          message:
            "This range contains too many records. Choose a shorter date range.",
        },
        422,
      );
    const meetingIds = meetings.data?.map((m) => m.id) || [];
    const groups: string[][] = [];
    for (let i = 0; i < meetingIds.length; i += 60)
      groups.push(meetingIds.slice(i, i + 60));
    async function records(table: string, order?: string) {
      const data: Record<string, unknown>[] = [];
      for (let i = 0; i < groups.length; i += 3) {
        const results = await Promise.all(
          groups
            .slice(i, i + 3)
            .map((g) =>
              pages((lo, hi) =>
                a.db
                  .from(table)
                  .select("*", { count: "exact" })
                  .in("meeting_id", g)
                  .order("id")
                  .range(lo, hi),
              ),
            ),
        );
        for (const r of results) {
          if (r.error || (r.count !== null && r.count !== r.data.length))
            throw Error("DATA_UNAVAILABLE");
          data.push(...r.data);
        }
        if (data.length >= limit) break;
      }
      if (order)
        data.sort((a, b) => String(b[order]).localeCompare(String(a[order])));
      return { data, count: data.length, error: null };
    }
    const [attendance, finances, corrections] = await Promise.all([
      records("hco_attendance"),
      records("hco_finances", "created_at"),
      records("hco_corrections", "requested_at"),
    ]);
    if ([attendance, finances, corrections].some((r) => r.error))
      throw Error("DATA_UNAVAILABLE");
    if (
      [attendance, finances, corrections].some(
        (r) =>
          (r.data?.length || 0) >= limit ||
          (r.count !== null && r.count > (r.data?.length || 0)),
      )
    )
      return authJSON(
        { message: "Choose a shorter range to load complete records." },
        422,
      );
    // v4.12: who leads each cell, the area Coordinators, and which reports this
    // person may approve or send back (mirrors hco_workspace_write exactly).
    const roleRows = await a.db
      .from("hco_assignments")
      .select("user_id,role,area_id,cell_id")
      .eq("active", true)
      .in("role", ["cell_leader", "area_leader", "coordinator"])
      .or(
        [
          "role.eq.coordinator",
          ...(a.cells.length
            ? [`cell_id.in.(${a.cells.map((c) => c.id).join(",")})`]
            : []),
          ...(areaIds.length ? [`area_id.in.(${areaIds.join(",")})`] : []),
        ].join(",") || "user_id.is.null",
      )
      .limit(2000);
    const linksResult = await a.db
      .from("hco_cell_logins")
      .select("owner_id,leader_user_id");
    if (
      linksResult.error &&
      !["42P01", "PGRST205"].includes(linksResult.error.code)
    )
      throw Error("DATA_UNAVAILABLE");
    const links = linksResult.data || [];
    const identity = (id: string) =>
      links.find((x) => x.leader_user_id === id)?.owner_id || id;
    const roles: {
      user_id: string;
      role: string;
      area_id: string | null;
      cell_id: string | null;
    }[] = roleRows.error
      ? []
      : [
          ...new Map(
            (roleRows.data || []).map((r) => {
              const v = { ...r, user_id: identity(r.user_id) };
              return [
                [v.user_id, v.role, v.area_id, v.cell_id].join(":"),
                v,
              ] as const;
            }),
          ).values(),
        ];
    const mine = (
      role: string,
      key: "area_id" | "cell_id",
      value: string | null,
    ) => a.assignments.some((x) => x.role === role && x[key] === value);
    const leadsCell = (user: string, cell: string) =>
      roles.some(
        (r) =>
          r.user_id === user && r.role === "cell_leader" && r.cell_id === cell,
      );
    const cellArea = (cell: string) =>
      a.cells.find((c) => c.id === cell)?.area_id || null;
    const independentReviewers: Record<string, string[]> = {};
    const approvable: string[] = [],
      reviewable: string[] = [];
    for (const m of meetings.data || []) {
      if (m.status !== "submitted") continue;
      const area = cellArea(m.cell_id);
      independentReviewers[m.id] = roles
        .filter(
          (r) =>
            r.role === "area_leader" &&
            r.area_id === area &&
            !leadsCell(r.user_id, m.cell_id) &&
            r.user_id !== identity(m.submitted_by),
        )
        .map((r) => r.user_id);
      const own =
        leadsCell(identity(a.user.id), m.cell_id) ||
        mine("cell_leader", "cell_id", m.cell_id) ||
        identity(m.submitted_by) === identity(a.user.id);
      if (own) continue;
      const manage =
        a.churchAdmin ||
        a.coordinator ||
        mine("coordinator", "area_id", area) ||
        mine("area_leader", "area_id", area);
      if (manage) reviewable.push(m.id);
      const independentAreaLeader = roles.some(
        (r) =>
          r.role === "area_leader" &&
          r.area_id === area &&
          !leadsCell(r.user_id, m.cell_id),
      );
      if (
        a.churchAdmin ||
        mine("area_leader", "area_id", area) ||
        ((a.coordinator || mine("coordinator", "area_id", area)) &&
          !independentAreaLeader)
      )
        approvable.push(m.id);
    }
    const people = [...new Set(roles.map((r) => r.user_id))];
    const identities: Record<string, { name: string; phone: string }> = {};
    const bulk = people.length
      ? await a.db.rpc("vbc_leader_labels", { ids: people })
      : null;
    if (Array.isArray(bulk?.data)) {
      for (const row of bulk.data)
        if (people.includes(row.uid))
          identities[row.uid] = {
            name: row.label || publicLoginEmail(row.mail) || "Leader",
            phone: row.mobile || "",
          };
    } else
      for (let i = 0; i < people.length; i += 8) {
        await Promise.all(
          people.slice(i, i + 8).map(async (id) => {
            try {
              const { data } = await a.db.auth.admin.getUserById(id);
              if (data?.user)
                identities[id] = {
                  name: String(
                    data.user.user_metadata?.full_name ||
                      publicLoginEmail(data.user.email) ||
                      "Leader",
                  ),
                  phone: String(
                    data.user.app_metadata?.hco_phone_username ||
                      (data.user.phone
                        ? "+" + data.user.phone.replace(/\D/g, "")
                        : ""),
                  ),
                };
            } catch {
              /* names are optional; the screens fall back to the cell name */
            }
          }),
        );
      }
    const people_roles = roles.map((r) => ({
      ...r,
      name: identities[r.user_id]?.name || "",
      phone: identities[r.user_id]?.phone || "",
    }));
    // v4.15: tell the leader app whether this account signs in with a PIN (so it may offer "Change my PIN").
    const pinRow = await a.db
      .from("hco_leader_pin_accounts")
      .select("user_id")
      .eq("user_id", a.user.id)
      .maybeSingle();
    return authJSON({
      userId: a.user.id,
      leaderLoginOnly: !!a.user.app_metadata?.hco_cell_login_for,
      pinLogin: !pinRow.error && !!pinRow.data,
      approvable,
      independentReviewers,
      reviewable,
      roles: people_roles,
      email:
        publicLoginEmail(a.user.email) ||
        a.user.app_metadata?.hco_phone_username ||
        a.user.phone ||
        "Leadership workspace",
      churchAdmin: a.churchAdmin,
      manager: a.manager,
      assignments: a.assignments,
      scope: a.scope,
      areas: areas.data,
      cells: a.cells,
      memberships: memberships.data,
      meetings: meetings.data,
      attendance: attendance.data,
      finances: finances.data,
      visits: visits.data,
      corrections: corrections.data,
      announcements: announcements.data,
      from,
      to,
    });
  } catch (e) {
    return authJSON(
      {
        message:
          e instanceof Error &&
          ["UNAUTHENTICATED", "FORBIDDEN", "SUSPENDED"].includes(e.message)
            ? "Please sign in with active Home Cell access."
            : "Workspace unavailable. Check Supabase server configuration.",
      },
      403,
    );
  }
}
async function handlePOST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin" }, 403);
  try {
    const a = await workspaceScope(req.nextUrl.searchParams.get("scope"));
    const raw = await req.text();
    if (Buffer.byteLength(raw, "utf8") > 32768)
      return authJSON({ message: "Request too large" }, 413);
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body))
      return authJSON({ message: "Invalid request" }, 400);
    const actions = [
      "meeting",
      "attendance",
      "finance",
      "void_finance",
      "submit",
      "approve",
      "correction",
      "assign_member",
      "visitor",
      "followup",
      "announcement",
      "cell",
      "no_meeting",
      "undo_no_meeting",
      "reopen_week",
    ];
    if (!actions.includes(body.action))
      return authJSON({ message: "Unsupported action" }, 400);
    if (
      body.action === "visitor" &&
      !body.member_id &&
      !body.guest_submission_id
    ) {
      const phone =
        typeof body.phone === "string"
          ? normalizeMemberPhone(body.phone)
          : null;
      if (!phone)
        return authJSON({ message: "Enter a valid phone number" }, 400);
      body.phone = phone;
      if (body.whatsapp) {
        const w =
          typeof body.whatsapp === "string"
            ? normalizeMemberPhone(body.whatsapp)
            : null;
        if (!w)
          return authJSON(
            { message: "Enter a valid WhatsApp number or leave it blank." },
            400,
          );
        body.whatsapp = w;
      }
      for (const key of ["birthday", "anniversary"])
        if (body[key] && !validMilestone(body[key]))
          return authJSON(
            { message: "Use MM-DD for birthday and anniversary." },
            400,
          );
    }
    const cell = body.cell_id
      ? a.cells.find((c) => c.id === body.cell_id)
      : null;
    if (body.cell_id && !cell && body.action !== "cell")
      return authJSON({ message: "Outside your workspace" }, 403);
    if (body.action === "assign_member")
      return authJSON(
        {
          message:
            "Use Members → Find existing member to preview the assignment or submit a transfer request.",
        },
        409,
      );
    const { data, error } = await a.db.rpc("hco_workspace_write", {
      p_actor: a.user.id,
      p_action: body.action,
      p_data: body,
    });
    if (error)
      return authJSON(
        {
          message:
            error.code === "42883" || error.code === "PGRST202"
              ? "Run migrations 011 and 033 to enable this workflow."
              : error.message.includes("HCO_")
                ? error.message
                : "Unable to save. Check fields and refresh before retrying.",
        },
        error.code === "42501" ? 403 : 409,
      );
    return authJSON({ ok: true, result: data });
  } catch {
    return authJSON(
      { message: "Unable to save. Check access and request fields." },
      403,
    );
  }
}

export const GET = withRoute("workspace", "GET", handleGET);
export const POST = withRoute("workspace", "POST", handlePOST);
