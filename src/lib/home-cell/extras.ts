/** v4.14 additions shared by the leader app and the Coordinator app. */
export type Directions = { landmark: string | null; map_url: string | null };
export type AreaReportNotes = { high?: string; concern?: string; prayer?: string; care?: string };
export type AreaReport = {
  id: string;
  area_id: string;
  report_month: string;
  status: "draft" | "submitted" | "approved" | "correction_requested";
  notes: AreaReportNotes;
  submitted_by: string | null;
  submitted_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_reason: string | null;
  version: number;
};
export type MeetingPhoto = { id: string; meeting_id: string; caption: string | null; url: string | null; created_at: string };
export type Extras = {
  ready: boolean;
  directions: Record<string, Directions>;
  areaReports: AreaReport[];
  photos: MeetingPhoto[];
};
export const EMPTY_EXTRAS: Extras = { ready: false, directions: {}, areaReports: [], photos: [] };

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const MAP_LINK = /^https:\/\/(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|maps\.google\.[a-z.]+\/|(www\.)?google\.[a-z.]+\/maps)/i;

/** Google Maps search link for a written address, used when no pinned link is saved. */
export function directionsUrl(address: string | null, d?: Directions | null) {
  if (d?.map_url && MAP_LINK.test(d.map_url)) return d.map_url;
  if (!address) return "";
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(address + ", Ibadan");
}
/** First day of a month as YYYY-MM-01. */
export function monthStart(iso: string) {
  return iso.slice(0, 7) + "-01";
}
export function previousMonth(iso: string) {
  const [y, m] = iso.slice(0, 7).split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return d.toISOString().slice(0, 7) + "-01";
}
export function monthLabel(iso: string) {
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso.slice(0, 7) + "-01T00:00:00Z"));
}
/** Last day of the month after the report month: when an area report is due. */
export function reportDue(month: string) {
  const [y, m] = month.slice(0, 7).split("-").map(Number);
  return new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
}
export const REPORT_STATUS: Record<string, [string, string]> = {
  none: ["Not sent", "bad"],
  draft: ["Not sent", "bad"],
  submitted: ["Waiting for Coordinator", "warn"],
  approved: ["Approved", "ok"],
  correction_requested: ["Sent back", "info"],
};
/** WhatsApp link with an optional Nigerian phone number and a ready message. */
export function waShare(text: string, phone?: string | null) {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.startsWith("0")) d = "234" + d.slice(1);
  return "https://wa.me/" + d + "?text=" + encodeURIComponent(text);
}
