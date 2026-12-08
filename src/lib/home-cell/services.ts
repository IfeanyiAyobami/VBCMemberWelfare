// v4.17 church service / outreach kinds recorded by Cell Leaders (migration 045).
export const SERVICE_KINDS = [
  ["sunday", "Sunday service"],
  ["tuesday", "Tuesday midweek service"],
  ["thursday", "Thursday midweek service"],
  ["leadership_training", "Leadership Training (3rd Saturday)"],
  ["door_to_door", "Door-to-door evangelism"],
  ["cell_evangelism", "Home Cell evangelism (5th Sunday)"],
] as const;
export type ServiceKind = (typeof SERVICE_KINDS)[number][0];
export const serviceLabel = (k: string) => SERVICE_KINDS.find(([v]) => v === k)?.[1] || k;
export const homeCellMeetingLabel = "Home Cell meeting";
/** Same calendar rule as care_private.hco_service_regular (no overrides). Used for tests and labels only. */
export function regularServiceDate(kind: string, iso: string): boolean {
  const [y, m, d] = iso.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  if (kind === "sunday") return dow === 0;
  if (kind === "tuesday") return dow === 2;
  if (kind === "thursday") return dow === 4;
  if (kind === "leadership_training") return dow === 6 && d >= 15 && d <= 21;
  if (kind === "cell_evangelism") return dow === 0 && d >= 29;
  return false;
}
