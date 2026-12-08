// v4.17 — CSV with a UTF-8 byte-order mark (so Excel shows Yoruba/Igbo letters correctly) and
// spreadsheet-formula protection: values starting with = + - @ or a tab/return get a leading apostrophe.
export function csvCell(v: unknown) {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
export function csv(rows: unknown[][]) {
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
/** Nigerian numbers stored as +234… are shown as 0… so they read the way people write them. */
export function localPhone(p: string | null | undefined) {
  if (!p) return "";
  return /^\+234\d{10}$/.test(p) ? "0" + p.slice(4) : p;
}
