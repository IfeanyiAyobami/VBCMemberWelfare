/* v4.14 — month and area numbers shared by the Area Leader report, the Area overview and the Coordinator app. */
import type { Cell, WorkspaceData } from "./model";
import { addDays, came, todayIso, total, weekday } from "./leader-week";

/** Meeting days (by each cell's meeting weekday) in a month, up to and including today. */
export function meetingDays(cell: Pick<Cell, "meeting_day">, month: string, today = todayIso()) {
  const days: string[] = [];
  let d = month.slice(0, 7) + "-01";
  while (d.slice(0, 7) === month.slice(0, 7) && d <= today) {
    if (weekday(d) === cell.meeting_day) days.push(d);
    d = addDays(d, 1);
  }
  return days;
}
export type Numbers = {
  held: number;
  possible: number;
  noMeeting: number;
  people: number;
  avg: number;
  visitors: number;
  offering: number;
  dues: number;
  expense: number;
};
export function numbersFor(data: WorkspaceData, cells: Cell[], month: string, today = todayIso()): Numbers {
  const ids = new Set(cells.map((c) => c.id));
  const meetings = data.meetings.filter((m) => ids.has(m.cell_id) && m.meeting_date.startsWith(month.slice(0, 7)));
  const recorded = meetings.filter((m) => m.status !== "no_meeting" && data.attendance.some((a) => a.meeting_id === m.id));
  const mids = new Set(recorded.map((m) => m.id));
  const att = data.attendance.filter((a) => mids.has(a.meeting_id));
  const fin = data.finances.filter((f) => !f.voided_at && mids.has(f.meeting_id));
  const people = came(att);
  return {
    held: recorded.length,
    possible: cells.reduce((s, c) => s + meetingDays(c, month, today).length, 0),
    noMeeting: meetings.filter((m) => m.status === "no_meeting").length,
    people,
    avg: recorded.length ? Math.round(people / recorded.length) : 0,
    visitors: data.visits.filter((v) => v.meeting_id && mids.has(v.meeting_id)).length,
    offering: total(fin.filter((f) => f.kind === "offering")),
    dues: total(fin.filter((f) => f.kind === "dues")),
    expense: total(fin.filter((f) => f.kind === "expense")),
  };
}
/** People present at each of the last n meeting weeks across the given cells (oldest first). */
export function weeklyTotals(data: WorkspaceData, cells: Cell[], weeks: string[]) {
  const ids = new Set(cells.map((c) => c.id));
  return weeks.map((start) => {
    const end = addDays(start, 6);
    const ms = data.meetings.filter((m) => ids.has(m.cell_id) && m.meeting_date >= start && m.meeting_date <= end);
    const mids = new Set(ms.map((m) => m.id));
    return came(data.attendance.filter((a) => mids.has(a.meeting_id)));
  });
}
/** v4.14.3 — members and visitors present in each week (oldest first), for the stacked weekly chart. */
export function weeklySplit(data: WorkspaceData, cells: Cell[], weeks: string[]) {
  const ids = new Set(cells.map((c) => c.id));
  return weeks.map((start) => {
    const end = addDays(start, 6);
    const mids = new Set(
      data.meetings
        .filter((m) => ids.has(m.cell_id) && m.meeting_date >= start && m.meeting_date <= end)
        .map((m) => m.id),
    );
    const att = data.attendance.filter((a) => mids.has(a.meeting_id));
    return { members: came(att.filter((a) => a.member_id)), visitors: came(att.filter((a) => !a.member_id)) };
  });
}
