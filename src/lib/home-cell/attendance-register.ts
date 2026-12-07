import type { Attendance, Membership } from "./model";

/** Keep recorded members in a register after they transfer. Never expand the people directory. */
export function registerMembers(memberships: Membership[], attendance: Attendance[], cellId: string, meetingId?: string): Membership[] {
  const result = new Map(memberships.filter(m => m.cell_id === cellId).map(m => [m.member_id, m]));
  for (const row of attendance) {
    if (!meetingId || row.meeting_id !== meetingId || !row.member_id || result.has(row.member_id)) continue;
    const known = memberships.find(m => m.member_id === row.member_id)?.care_members;
    result.set(row.member_id, {
      id: "recorded:" + row.member_id, member_id: row.member_id, cell_id: cellId,
      care_members: known || { id: row.member_id, other_names: "Previously recorded member", surname: "(" + row.member_id.slice(-6) + ")", phone: null, email: null, status: "member" },
    });
  }
  return [...result.values()];
}
