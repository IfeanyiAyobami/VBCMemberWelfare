// v4.17 — preview (dry run) for recent-convert and IHF spreadsheets. Nothing is saved here.
// Matches the CSV templates supplied to the church. Unknown stays unknown; consent is never assumed.
export type ImportKind = "convert" | "ihf";
export type Decision = "new" | "existing" | "shared_phone" | "skip";
export type PreviewRow = {
  row: number;
  data: Record<string, string | boolean | null>;
  errors: string[];
  warnings: string[];
  matches: { id: string; name: string; status: string; same_phone: boolean; same_name: boolean }[];
  decision: Decision | "";
  memberId?: string;
};
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}
const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, "");
const HEADERS: Record<ImportKind, Record<string, string>> = {
  convert: { dateconverted: "convertedOn", surname: "last", othernames: "first", firstname: "first", gender: "gender", age: "age", phone: "phone", address: "address", ftffullname: "ftf", counsellor: "ftf", group: "group", event: "eventSource", remarks: "remarks", consent: "consent", agreedtobecontacted: "consent" },
  ihf: { surname: "last", othernames: "first", firstname: "first", gender: "gender", phone: "phone", address: "address", dateenteredihfplatform: "enteredIhfOn", ftffullname: "ftf", group: "group", bornagain: "bornAgain", officiallyjoined: "sheetJoined", cfc: "sheetCfc", homecell: "sheetHomeCell", sundayservice: "sheetSunday", midweekservice: "sheetMidweek", activityteam: "activityTeam", fellowshipgroup: "fellowship", stillinchurch: "stillInChurch", remarks: "remarks", consent: "consent", agreedtobecontacted: "consent" },
};
/** Returns ISO date, or null with a reason. Day-first is how Nigerian sheets are usually written. */
export function parseDate(v: string, dayFirst: boolean): { iso: string | null; ambiguous: boolean; bad: boolean } {
  const t = v.trim();
  if (!t) return { iso: null, ambiguous: false, bad: false };
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let y: number, mo: number, d: number, ambiguous = false;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/))) {
    const a = +m[1], b = +m[2];
    y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    ambiguous = a <= 12 && b <= 12 && a !== b;
    if (a > 12) { d = a; mo = b; } else if (b > 12) { d = b; mo = a; } else if (dayFirst) { d = a; mo = b; } else { d = b; mo = a; }
  } else return { iso: null, ambiguous: false, bad: true };
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return { iso: null, ambiguous: false, bad: true };
  return { iso: dt.toISOString().slice(0, 10), ambiguous, bad: false };
}
const yn = (v: string) => (/^(y|yes|true|1)$/i.test(v.trim()) ? "yes" : /^(n|no|false|0)$/i.test(v.trim()) ? "no" : "not_recorded");
export function normalisePhone(v: string): { phone: string | null; bad: boolean } {
  const d = v.replace(/[\s()-]/g, "");
  if (!d) return { phone: null, bad: false };
  if (/^0[789]\d{9}$/.test(d)) return { phone: d, bad: false };
  if (/^\+?234[789]\d{9}$/.test(d)) return { phone: "0" + d.replace(/^\+?234/, ""), bad: false };
  return { phone: null, bad: true };
}
export function previewRows(kind: ImportKind, rows: string[][], dayFirst: boolean, today: string): { rows: PreviewRow[]; unknownHeaders: string[]; mapping: Record<string, string> } {
  const [head, ...body] = rows;
  const map = HEADERS[kind];
  const mapping: Record<string, string> = {};
  const unknownHeaders: string[] = [];
  (head || []).forEach((h) => { const k = map[norm(h)]; if (k) mapping[h] = k; else if (h.trim()) unknownHeaders.push(h); });
  const idx = (head || []).map((h) => map[norm(h)] || "");
  const phones = new Map<string, number>();
  const out = body.map((cells, i): PreviewRow => {
    const r: Record<string, string> = {};
    idx.forEach((k, j) => { if (k) r[k] = (cells[j] || "").trim(); });
    const errors: string[] = [], warnings: string[] = [];
    if (!r.first) errors.push("Other names missing");
    if (!r.last) errors.push("Surname missing");
    const ph = normalisePhone(r.phone || "");
    if (ph.bad) warnings.push(`Phone “${r.phone}” is not a Nigerian mobile number; it will not be saved`);
    let shared: number | undefined;
    if (ph.phone) { shared = phones.get(ph.phone); if (shared) warnings.push(`Same phone as row ${shared}; saved as a separate person sharing the phone`); else phones.set(ph.phone, i + 2); }
    const dateField = kind === "convert" ? "convertedOn" : "enteredIhfOn";
    const pd = parseDate(r[dateField] || "", dayFirst);
    if (pd.bad) warnings.push(`Date “${r[dateField]}” not understood; left as not recorded`);
    if (pd.ambiguous) warnings.push(`Date “${r[dateField]}” could be read two ways; read as ${pd.iso}`);
    if (pd.iso && pd.iso > today) { warnings.push("Date is in the future; left as not recorded"); pd.iso = null; }
    if (r.age && !/^\d{1,3}$/.test(r.age)) warnings.push(`Age “${r.age}” not a number; left as not recorded`);
    if (r.remarks && /(\.\.\.|…)$/.test(r.remarks)) warnings.push("Remarks look cut off in the sheet");
    const sheetFacts = kind === "ihf" ? [["Officially joined", r.sheetJoined], ["CFC", r.sheetCfc], ["Home Cell", r.sheetHomeCell], ["Sunday service", r.sheetSunday], ["Midweek service", r.sheetMidweek]].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`) : [];
    const data: Record<string, string | boolean | null> = {
      first: r.first || "", last: r.last || "", gender: r.gender || "", phone: ph.phone, address: r.address || "", ftf: r.ftf || "", group: (r.group || "").toUpperCase().slice(0, 1),
      remarks: [r.remarks, sheetFacts.length ? "Sheet says (not confirmed): " + sheetFacts.join("; ") : ""].filter(Boolean).join("\n"),
      contactConsent: yn(r.consent || "") === "yes",
    };
    if (kind === "convert") Object.assign(data, { convertedOn: pd.iso, convertedOnExact: pd.iso ? !pd.ambiguous : null, age: /^\d{1,3}$/.test(r.age || "") ? r.age : "", eventSource: r.eventSource || "" });
    else Object.assign(data, { enteredIhfOn: pd.iso, bornAgain: yn(r.bornAgain || ""), stillInChurch: yn(r.stillInChurch || ""), activityTeam: r.activityTeam || "", fellowship: r.fellowship || "" });
    if (!data.contactConsent) warnings.push("No contact permission in the sheet; saved with contact paused");
    return { row: i + 2, data, errors, warnings, matches: [], decision: errors.length ? "skip" : shared ? "shared_phone" : "new" };
  });
  return { rows: out, unknownHeaders, mapping };
}
