// v4.26 — Home Cell performance and end-of-month awards (Deacon Awos, 31 Dec 2026).
// Built only from what is already recorded: attendance sheets (hco_attendance_report, migration 046),
// visitors registered in weekly reports, new members placed by the Coordinator, and weekly reports.
// Rules (shown on screen in "How it is counted"):
//  * Attendance % = times members came ÷ times they could have come (held sessions while in the cell).
//    No mark counts as not came, so cells must record attendance to be ranked fairly.
//  * Ranked by %, not totals, so a small cell can win. Equal % → the bigger cell ranks higher.
//  * A cell needs MIN_MEMBERS members and enough held sessions in the period to be ranked.
//  * Counts (people invited, new members) rank by count; equal counts → the bigger cell.
// Pure functions: no runtime imports, so tests can load this file directly.

export const MIN_MEMBERS = 5;
export const MIN_SESSIONS: Record<Category, number> = { services: 2, evangelism: 1, cell: 2, invited: 0, members: 0, ontime: 2 };
export const CATEGORIES = ["services", "evangelism", "cell", "invited", "members", "ontime"] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<Category, string> = {
  services: "Church services",
  evangelism: "Door-to-door",
  cell: "Cell meetings",
  invited: "Invited",
  members: "New members",
  ontime: "Reports on time",
};
export const AWARD_TITLE: Partial<Record<Category, string>> = {
  services: "Best church attendance",
  evangelism: "Best at door-to-door",
  invited: "Invited the most people",
  cell: "Best Home Cell attendance",
};
export const AWARD_RULE: Partial<Record<Category, string>> = {
  services: "% of members at Sun, Tue and Thu services",
  evangelism: "% of members who went out",
  invited: "Visitors brought to the cell",
  cell: "% of members at cell meetings",
};
const KIND_GROUP: Record<string, Category> = {
  sunday: "services",
  tuesday: "services",
  thursday: "services",
  door_to_door: "evangelism",
  cell_evangelism: "evangelism",
  home_cell: "cell",
};
export const PERCENT: Category[] = ["services", "evangelism", "cell", "ontime"];
export const HOW_COUNTED = [
  "Church services are Sunday, Tuesday and Thursday. Door-to-door includes the 5th-Sunday cell evangelism.",
  "Attendance % = times members came ÷ times they could have come. A person only counts while they belong to the cell.",
  "Attendance that was not marked counts as not came, so record every session.",
  `A cell needs at least ${MIN_MEMBERS} members, and at least 2 meetings or services held in the period, to be ranked.`,
  "Ranked by %, not by totals, so a small cell can win. If two cells are equal, the bigger cell ranks higher.",
  "Invited = visitors registered in the cell’s weekly reports. New members = people the Coordinator placed in the cell.",
  "Reports on time = weekly reports sent by the Monday after the meeting.",
  "Most faithful members came to every cell meeting and service they could have attended (at least 4).",
];

export type PSession = { id: string; cell_id: string; kind: string; date: string; status: "held" | "not_held" };
export type PMember = { id: string; name: string; cell_id: string; joined_at: string; left_at: string | null };
export type PCell = { id: string; name: string; area_id: string; area: string };
export type PData = {
  cells: PCell[];
  sessions: PSession[];
  marks: [string, string, "present" | "absent"][];
  members: PMember[];
  visits: { cell_id: string }[];
  placed: { cell_id: string }[];
  reports: { cell_id: string; expected: number; onTime: number }[];
};
export type Score = { value: number | null; came: number; possible: number; sessions: number; count?: number };
export type CellRow = {
  id: string;
  name: string;
  area_id: string;
  area: string;
  members: number;
  scores: Record<Category, Score>;
  split: { sunday: number | null; tuesday: number | null; thursday: number | null };
};
export type Ranked = CellRow & { rank: number; value: number | null; label: string; detail: string };

const d10 = (s: string | null) => (s ? s.slice(0, 10) : null);
const pctOf = (came: number, possible: number) => (possible ? came / possible : null);

/** Every cell's numbers for one period. */
export function cellRows(d: PData): CellRow[] {
  const mark = new Map<string, "present" | "absent">();
  for (const [sid, mid, st] of d.marks) mark.set(sid + "|" + mid, st);
  const held = d.sessions.filter((s) => s.status === "held" && KIND_GROUP[s.kind]);
  const visits = count(d.visits), placed = count(d.placed);
  const reports = new Map(d.reports.map((r) => [r.cell_id, r]));
  return d.cells.map((c) => {
    const people = d.members.filter((m) => m.cell_id === c.id);
    const groups: Record<string, { came: number; possible: number; ids: Set<string> }> = {};
    const kinds: Record<string, { came: number; possible: number }> = {};
    const seen = new Set<string>();
    for (const s of held.filter((x) => x.cell_id === c.id)) {
      const g = (groups[KIND_GROUP[s.kind]] ||= { came: 0, possible: 0, ids: new Set() });
      const k = (kinds[s.kind] ||= { came: 0, possible: 0 });
      g.ids.add(s.id);
      for (const m of people) {
        const key = s.id + "|" + m.id;
        if (seen.has(key)) continue; // a person listed twice in one cell still counts once
        const st = mark.get(key);
        const during = d10(m.joined_at)! <= s.date && (!m.left_at || d10(m.left_at)! >= s.date);
        if (!during && !st) continue;
        seen.add(key);
        g.possible++;
        k.possible++;
        if (st === "present") {
          g.came++;
          k.came++;
        }
      }
    }
    const score = (g: Category): Score => {
      const x = groups[g];
      return { value: x ? pctOf(x.came, x.possible) : null, came: x?.came || 0, possible: x?.possible || 0, sessions: x?.ids.size || 0 };
    };
    const r = reports.get(c.id);
    const members = new Set(people.filter((m) => !m.left_at).map((m) => m.id)).size;
    const k = (n: string) => (kinds[n] ? pctOf(kinds[n].came, kinds[n].possible) : null);
    return {
      id: c.id,
      name: c.name,
      area_id: c.area_id,
      area: c.area,
      members,
      scores: {
        services: score("services"),
        evangelism: score("evangelism"),
        cell: score("cell"),
        invited: { value: visits.get(c.id) || 0, came: 0, possible: 0, sessions: 0, count: visits.get(c.id) || 0 },
        members: { value: placed.get(c.id) || 0, came: 0, possible: 0, sessions: 0, count: placed.get(c.id) || 0 },
        ontime: { value: r && r.expected ? r.onTime / r.expected : null, came: r?.onTime || 0, possible: r?.expected || 0, sessions: r?.expected || 0 },
      },
      split: { sunday: k("sunday"), tuesday: k("tuesday"), thursday: k("thursday") },
    };
  });
}
function count(rows: { cell_id: string }[]) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.cell_id, (m.get(r.cell_id) || 0) + 1);
  return m;
}

export function qualifies(c: CellRow, g: Category) {
  if (c.members < MIN_MEMBERS) return false;
  if (!PERCENT.includes(g)) return true;
  return c.scores[g].sessions >= MIN_SESSIONS[g] && c.scores[g].value !== null;
}
/** Ranking for one category: qualifying cells first (equal results share a rank), then the rest. */
export function rank(rows: CellRow[], g: Category) {
  const ok = rows.filter((c) => qualifies(c, g));
  const sorted = ok.sort(
    (a, b) => (b.scores[g].value ?? -1) - (a.scores[g].value ?? -1) || b.members - a.members || a.name.localeCompare(b.name),
  );
  const ranked: Ranked[] = sorted.map((c, i) => ({ ...c, rank: i + 1, value: c.scores[g].value, label: show(c, g), detail: detail(c, g) }));
  const notEnough = rows
    .filter((c) => !qualifies(c, g))
    .map((c) => ({ ...c, why: c.members < MIN_MEMBERS ? `${c.members} member${c.members === 1 ? "" : "s"}` : `${c.scores[g].sessions} ${g === "cell" || g === "ontime" ? "meeting" : "session"}${c.scores[g].sessions === 1 ? "" : "s"} recorded` }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { ranked, notEnough };
}
export const pct = (v: number | null) => (v === null ? "—" : Math.round(v * 100) + "%");
export function show(c: CellRow, g: Category) {
  const s = c.scores[g];
  return PERCENT.includes(g) ? pct(s.value) : String(s.count ?? 0);
}
export function detail(c: CellRow, g: Category) {
  const s = c.scores[g];
  if (g === "invited") return `${s.count} visitor${s.count === 1 ? "" : "s"}`;
  if (g === "members") return `${s.count} placed`;
  if (g === "ontime") return `${s.came} of ${s.possible} on time`;
  return `${s.came} of ${s.possible}`;
}

/** Church-wide (or area-wide) totals for the four tiles. */
export function totals(rows: CellRow[]) {
  const sum = (g: Category) => rows.reduce((t, c) => ({ came: t.came + c.scores[g].came, possible: t.possible + c.scores[g].possible }), { came: 0, possible: 0 });
  const s = sum("services"), e = sum("evangelism"), m = sum("cell");
  return {
    services: pctOf(s.came, s.possible),
    evangelism: pctOf(e.came, e.possible),
    cell: pctOf(m.came, m.possible),
    invited: rows.reduce((t, c) => t + (c.scores.invited.count || 0), 0),
    members: rows.reduce((t, c) => t + (c.scores.members.count || 0), 0),
  };
}
/** Areas compared on church services. */
export function areaRows(rows: CellRow[], g: Category = "services") {
  const by = new Map<string, { id: string; name: string; came: number; possible: number }>();
  for (const c of rows) {
    const a = by.get(c.area_id) || { id: c.area_id, name: c.area, came: 0, possible: 0 };
    a.came += c.scores[g].came;
    a.possible += c.scores[g].possible;
    by.set(c.area_id, a);
  }
  return [...by.values()].map((a) => ({ ...a, value: pctOf(a.came, a.possible) })).sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || a.name.localeCompare(b.name));
}
/** People who came to every cell meeting and service they could have attended. */
export function faithful(d: PData, min = 4) {
  const mark = new Map<string, "present" | "absent">();
  for (const [sid, mid, st] of d.marks) mark.set(sid + "|" + mid, st);
  const held = d.sessions.filter((s) => s.status === "held" && KIND_GROUP[s.kind] && KIND_GROUP[s.kind] !== "evangelism");
  const cellName = new Map(d.cells.map((c) => [c.id, c.name]));
  const out = new Map<string, { id: string; name: string; cell: string; came: number; possible: number }>();
  const seen = new Set<string>();
  for (const m of d.members) {
    const p = out.get(m.id) || { id: m.id, name: m.name, cell: cellName.get(m.cell_id) || "", came: 0, possible: 0 };
    for (const s of held.filter((x) => x.cell_id === m.cell_id)) {
      const key = s.id + "|" + m.id;
      if (seen.has(key)) continue;
      const st = mark.get(key);
      const during = d10(m.joined_at)! <= s.date && (!m.left_at || d10(m.left_at)! >= s.date);
      if (!during && !st) continue;
      seen.add(key);
      p.possible++;
      if (st === "present") p.came++;
    }
    out.set(m.id, p);
  }
  return [...out.values()].filter((p) => p.possible >= min && p.came === p.possible).sort((a, b) => b.possible - a.possible || a.name.localeCompare(b.name));
}

/** The WhatsApp announcement. */
export function announcement(title: string, awards: { title: string; winners: { name: string; label: string }[] }[], people: string[]) {
  const medal = ["🥇", "🥈", "🥉"];
  const lines = [`*Home Cell Awards · ${title}* 🏆`, ""];
  for (const a of awards) {
    if (!a.winners.length) continue;
    lines.push(`*${a.title}*`);
    a.winners.slice(0, 3).forEach((w, i) => lines.push(`${medal[i]} ${w.name} (${w.label})`));
    lines.push("");
  }
  if (people.length) lines.push("*Most faithful members*", people.join(", "), "");
  lines.push("Well done everyone! 👏");
  return lines.join("\n");
}

/** Periods: a month, the quarter ending in that month, or the year to that month. */
export function periodRange(kind: "month" | "quarter" | "year", month: string) {
  const [y, m] = month.split("-").map(Number);
  const startMonth = kind === "month" ? m : kind === "quarter" ? m - 2 : 1;
  const sy = startMonth < 1 ? y - 1 : y, sm = startMonth < 1 ? startMonth + 12 : startMonth;
  const from = `${sy}-${String(sm).padStart(2, "0")}-01`;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from, to: `${month}-${String(last).padStart(2, "0")}` };
}
export function previousRange(kind: "month" | "quarter" | "year", month: string) {
  const [y, m] = month.split("-").map(Number);
  const back = kind === "month" ? 1 : kind === "quarter" ? 3 : 12;
  const t = new Date(Date.UTC(y, m - 1 - back, 1));
  return periodRange(kind, `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`);
}
export function periodTitle(kind: "month" | "quarter" | "year", month: string) {
  const [y, m] = month.split("-").map(Number);
  const name = (n: number) => new Date(Date.UTC(2000, n - 1, 1)).toLocaleString("en-GB", { month: "long", timeZone: "UTC" });
  if (kind === "month") return `${name(m)} ${y}`;
  if (kind === "year") return m === 12 ? `${y}` : `January–${name(m)} ${y}`;
  const r = periodRange("quarter", month);
  return `${name(Number(r.from.slice(5, 7)))}–${name(m)} ${y}`;
}
/** Monday after a meeting date (the reporting deadline). */
export function mondayAfter(date: string) {
  const d = new Date(date + "T12:00:00Z");
  const add = ((8 - d.getUTCDay()) % 7) || 7;
  d.setUTCDate(d.getUTCDate() + add);
  return d.toISOString().slice(0, 10);
}
