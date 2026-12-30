/* v4.25 — Area Leader monthly report: shared rules for the route, the Area Leader app and the Coordinator. */
export const VISITS_NEEDED = 2;
export const REASONS: [string, string][] = [
  ["unreachable", "Couldn’t reach them"],
  ["away", "Travelled / away"],
  ["wrong_address", "Wrong address"],
  ["other_cell", "Prefers another cell"],
  ["not_ready", "Not ready yet"],
  ["other", "Other"],
];
export const reasonLabel = (k: string | null | undefined) => REASONS.find(([x]) => x === k)?.[1] || "";
export function lagosToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
export const isMonth = (m: unknown): m is string => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
export function monthBounds(month: string) {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, "0")}` };
}
export function monthName(month: string, long = true) {
  return new Date(month + "-15T12:00:00Z").toLocaleDateString("en-GB", { month: long ? "long" : "short", year: long ? "numeric" : undefined, timeZone: "UTC" });
}
export function lastMonths(today: string, n = 3) {
  const out: string[] = [];
  const d = new Date(today.slice(0, 7) + "-15T12:00:00Z");
  for (let i = 0; i < n; i++) {
    out.push(d.toISOString().slice(0, 7));
    d.setUTCMonth(d.getUTCMonth() - 1);
  }
  return out;
}
export type AreaVisit = { id: string; cell_id: string; visited_on: string; remarks: string; recorded_by: string; own: boolean };
export type AreaMember = {
  queue_id: string; name: string; phone: string; joined_on: string | null; placed_on: string; cell_id: string; came: number; carried: boolean;
  report: { status: "joined" | "not_yet"; reason: string | null; action: string | null; check_on: string | null; updated_at: string } | null;
};
export type AreaReport = { id: string; name: string; cells: { id: string; name: string }[]; visits: AreaVisit[]; members: AreaMember[] };
export type AreaReportData = { month: string; today: string; needed: number; canEdit: string[]; areas: AreaReport[] };
/** Visits that count: one per cell per month, and not the visitor's own cell. */
export function countedVisits(visits: AreaVisit[], by?: string) {
  const cells = new Set<string>();
  for (const v of visits) if (!v.own && (!by || v.recorded_by === by)) cells.add(v.cell_id);
  return cells.size;
}
export const inCell = (m: AreaMember) => m.report?.status === "joined";
export const toReport = (m: AreaMember) => !m.report;
/** Days left in the month (0 on the last day). */
export function daysLeft(today: string) {
  const { end } = monthBounds(today.slice(0, 7));
  return Math.round((Date.parse(end + "T12:00:00Z") - Date.parse(today + "T12:00:00Z")) / 864e5);
}
