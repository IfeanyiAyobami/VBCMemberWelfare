// v4.17 — attendance sheets, totals and Top Attendants from hco_attendance_report (migration 046).
// Rules (shown to users in "How it is counted"):
//  * Only sessions that were held count. No-meeting weeks and cancelled services are listed, never counted.
//  * A person only counts for sessions while they belonged to that Home Cell (or where they were marked).
//  * No mark = "not recorded". It is never counted as absent.
//  * Attendance % = came ÷ recorded. Coverage = recorded ÷ sessions they could have attended.
//  * Top Attendants needs at least MIN_RECORDED recorded sessions and MIN_COVERAGE coverage, so one
//    recorded session out of many can never rank someone at 100%.
//  * Late was retired on 8 Dec 2026; older "late" marks arrive as "present".
// Labels duplicated from ./services (kept equal by tests/attendance-report-helper.mjs) so this file has no runtime imports.
export const REPORT_KIND_LABELS: Record<string, string> = {
  home_cell: "Home Cell meeting",
  sunday: "Sunday service",
  tuesday: "Tuesday midweek service",
  thursday: "Thursday midweek service",
  leadership_training: "Leadership Training (3rd Saturday)",
  door_to_door: "Door-to-door evangelism",
  cell_evangelism: "Home Cell evangelism (5th Sunday)",
};
export const MIN_RECORDED = 3;
export const MIN_COVERAGE = 0.5;
export type RSession = { id: string; source: "meeting" | "service"; cell_id: string; kind: string; date: string; status: "held" | "not_held"; report_status: string };
export type RMember = { id: string; name: string; cell_id: string; phone: string | null; joined_at: string; left_at: string | null; active: boolean };
export type RCell = { id: string; name: string; area_id: string; area: string };
export type ReportData = { scope: string; from: string; to: string; cells: RCell[]; sessions: RSession[]; marks: [string, string, "present" | "absent"][]; members: RMember[] };
export type Stat = { eligible: number; recorded: number; came: number; absent: number; notRecorded: number; rate: number | null; coverage: number | null };
export type PersonRow = Stat & { id: string; name: string; phone: string | null; cells: string[]; byKind: Record<string, Stat>; qualifies: boolean; rank: number | null; cellsDetail: { cell_id: string }[] };
export type SessionRow = { session: RSession; cell: string; area: string; came: number; absent: number; notRecorded: number; eligible: number };
export const kindLabel = (k: string) => REPORT_KIND_LABELS[k] || k;
const d10 = (s: string | null) => (s ? s.slice(0, 10) : null);
const empty = (): Stat => ({ eligible: 0, recorded: 0, came: 0, absent: 0, notRecorded: 0, rate: null, coverage: null });
function finish(s: Stat) {
  s.notRecorded = s.eligible - s.recorded;
  s.rate = s.recorded ? s.came / s.recorded : null;
  s.coverage = s.eligible ? s.recorded / s.eligible : null;
  return s;
}
export function buildReport(data: ReportData) {
  const mark = new Map<string, "present" | "absent">();
  for (const [sid, mid, st] of data.marks) mark.set(sid + "|" + mid, st); // one value per person per session
  const cellById = new Map(data.cells.map((c) => [c.id, c]));
  const held = data.sessions.filter((s) => s.status === "held");
  const byCell = new Map<string, RSession[]>();
  for (const s of held) byCell.set(s.cell_id, [...(byCell.get(s.cell_id) || []), s]);
  const people = new Map<string, PersonRow>();
  const eligibleKeys = new Set<string>();
  for (const m of data.members) {
    const p = people.get(m.id) || { id: m.id, name: m.name, phone: m.phone, cells: [], byKind: {}, qualifies: false, rank: null, cellsDetail: [], ...empty() };
    if (!p.cells.includes(cellById.get(m.cell_id)?.name || "")) p.cells.push(cellById.get(m.cell_id)?.name || "");
    p.cellsDetail.push({ cell_id: m.cell_id });
    for (const s of byCell.get(m.cell_id) || []) {
      const key = s.id + "|" + m.id;
      if (eligibleKeys.has(key)) continue; // never double-count overlapping membership rows
      const st = mark.get(key);
      const during = d10(m.joined_at)! <= s.date && (!m.left_at || d10(m.left_at)! >= s.date);
      if (!during && !st) continue;
      eligibleKeys.add(key);
      const k = (p.byKind[s.kind] ||= empty());
      for (const t of [p, k]) {
        t.eligible++;
        if (st) {
          t.recorded++;
          if (st === "present") t.came++;
          else t.absent++;
        }
      }
    }
    people.set(m.id, p);
  }
  const persons = [...people.values()].map((p) => {
    finish(p);
    Object.values(p.byKind).forEach(finish);
    p.qualifies = p.recorded >= MIN_RECORDED && (p.coverage ?? 0) >= MIN_COVERAGE;
    return p;
  });
  const ranked = persons
    .filter((p) => p.qualifies)
    .sort((a, b) => b.came - a.came || (b.rate ?? 0) - (a.rate ?? 0) || a.name.localeCompare(b.name));
  ranked.forEach((p, i) => (p.rank = i > 0 && ranked[i - 1].came === p.came && ranked[i - 1].rate === p.rate ? ranked[i - 1].rank : i + 1));
  const sessions: SessionRow[] = data.sessions.map((s) => {
    const c = cellById.get(s.cell_id);
    let came = 0, absent = 0, eligible = 0;
    if (s.status === "held")
      for (const m of people.values())
        if (eligibleKeys.has(s.id + "|" + m.id)) {
          eligible++;
          const st = mark.get(s.id + "|" + m.id);
          if (st === "present") came++;
          else if (st === "absent") absent++;
        }
    return { session: s, cell: c?.name || "", area: c?.area || "", came, absent, eligible, notRecorded: eligible - came - absent };
  });
  const kinds = [...new Set(data.sessions.map((s) => s.kind))];
  const byKind = kinds.map((k) => {
    const rows = sessions.filter((r) => r.session.kind === k);
    const heldRows = rows.filter((r) => r.session.status === "held");
    const t = { kind: k, held: heldRows.length, notHeld: rows.length - heldRows.length, came: 0, absent: 0, notRecorded: 0 };
    for (const r of heldRows) { t.came += r.came; t.absent += r.absent; t.notRecorded += r.notRecorded; }
    return t;
  });
  return { persons: persons.sort((a, b) => a.name.localeCompare(b.name)), ranked, notEnough: persons.filter((p) => !p.qualifies && p.eligible > 0), sessions, byKind, held, eligibleKeys, mark };
}
export const pct = (v: number | null) => (v === null ? "—" : Math.round(v * 100) + "%");
export const HOW_COUNTED = [
  "Only sessions that were held are counted. No-meeting weeks and cancelled services are listed but never counted.",
  "A person only counts for sessions while they belonged to that Home Cell, or where they were marked.",
  "No mark means “not recorded”. It is never counted as absent.",
  "Attendance % = times they came ÷ sessions recorded for them.",
  "Coverage = sessions recorded for them ÷ sessions they could have attended.",
  `Top Attendants needs at least ${MIN_RECORDED} recorded sessions and at least ${Math.round(MIN_COVERAGE * 100)}% coverage. Everyone else is listed as “not enough records”.`,
  "Ranking: most times came, then highest attendance %. Equal results share a rank.",
  "“Late” is no longer used. Older late marks count as came.",
];
/** Rows for CSV / Excel. Phone numbers stay as text. */
export function exportSheets(data: ReportData, localPhone: (p: string | null) => string) {
  const r = buildReport(data);
  const heldSorted = [...r.held].sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
  const cellName = new Map(data.cells.map((c) => [c.id, c.name]));
  const matrixHead = ["Name", "Phone", "Home Cell", ...heldSorted.map((s) => `${s.date} ${kindLabel(s.kind)} (${cellName.get(s.cell_id) || ""})`), "Came", "Absent", "Not recorded", "Attendance %", "Coverage"];
  const matrix = [matrixHead, ...r.persons.map((p) => [
    p.name, localPhone(p.phone), p.cells.join(", "),
    ...heldSorted.map((s) => {
      const key = s.id + "|" + p.id;
      if (!r.eligibleKeys.has(key)) return "";
      const st = r.mark.get(key);
      return st === "present" ? "Came" : st === "absent" ? "Absent" : "Not recorded";
    }),
    p.came, p.absent, p.notRecorded, pct(p.rate), pct(p.coverage),
  ])];
  const totals = [["Date", "Service", "Home Cell", "Area", "Held?", "Came", "Absent", "Not recorded", "Could attend"],
    ...r.sessions.slice().sort((a, b) => a.session.date.localeCompare(b.session.date)).map((s) => [s.session.date, kindLabel(s.session.kind), s.cell, s.area, s.session.status === "held" ? "Held" : "Not held", s.session.status === "held" ? s.came : "", s.session.status === "held" ? s.absent : "", s.session.status === "held" ? s.notRecorded : "", s.session.status === "held" ? s.eligible : ""])];
  const service = [["Service", "Sessions held", "Not held", "Came", "Absent", "Not recorded"], ...r.byKind.map((k) => [kindLabel(k.kind), k.held, k.notHeld, k.came, k.absent, k.notRecorded])];
  const kinds = r.byKind.map((k) => k.kind);
  const top = [["Rank", "Name", "Home Cell", "Came", "Recorded", "Could attend", "Attendance %", "Coverage", ...kinds.map((k) => kindLabel(k) + " (came/recorded)")],
    ...r.ranked.map((p) => [p.rank, p.name, p.cells.join(", "), p.came, p.recorded, p.eligible, pct(p.rate), pct(p.coverage), ...kinds.map((k) => (p.byKind[k] ? `${p.byKind[k].came}/${p.byKind[k].recorded}` : ""))]),
    [], ["Not enough records to rank"], ...r.notEnough.map((p) => ["", p.name, p.cells.join(", "), p.came, p.recorded, p.eligible, pct(p.rate), pct(p.coverage)])];
  const how = [["How it is counted"], ...HOW_COUNTED.map((x) => [x]), [], ["Period", `${data.from} to ${data.to}`], ["Times are Africa/Lagos calendar dates."]];
  return { matrix, totals, service, top, how, report: r };
}
