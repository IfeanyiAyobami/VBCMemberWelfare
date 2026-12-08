import assert from "node:assert/strict";
import { buildReport, exportSheets, MIN_RECORDED } from "../src/lib/home-cell/attendance-report.ts";
import { csv, localPhone } from "../src/lib/export/csv.ts";
import { workbook } from "../src/lib/export/xlsx.ts";
import { regularServiceDate, SERVICE_KINDS } from "../src/lib/home-cell/services.ts";
import { REPORT_KIND_LABELS } from "../src/lib/home-cell/attendance-report.ts";
let n = 0; const ok = (c, m) => { assert(c, m); console.log("PASS REPORT", ++n, m); };
const cells = [{ id: "c1", name: "Cell One", area_id: "a", area: "Area" }, { id: "c2", name: "Cell Two", area_id: "a", area: "Area" }];
const S = (id, kind, date, status = "held", cell = "c1") => ({ id, source: kind === "home_cell" ? "meeting" : "service", cell_id: cell, kind, date, status, report_status: status });
const sessions = [
  S("m1", "home_cell", "2026-11-01"), S("m2", "home_cell", "2026-11-08"), S("m3", "home_cell", "2026-11-15", "not_held"),
  S("s1", "sunday", "2026-11-01"), S("s2", "tuesday", "2026-11-03"), S("s3", "thursday", "2026-11-05"), S("s4", "sunday", "2026-11-08"),
  S("s5", "sunday", "2026-11-15"), S("s6", "sunday", "2026-11-22"), S("x1", "sunday", "2026-11-22", "held", "c2"),
];
const members = [
  { id: "ada", name: "Ada", cell_id: "c1", phone: "+2348012345678", joined_at: "2026-01-01T00:00:00Z", left_at: null, active: true },
  { id: "bayo", name: "Bayo", cell_id: "c1", phone: null, joined_at: "2026-01-01T00:00:00Z", left_at: null, active: true },
  { id: "new", name: "Newcomer", cell_id: "c1", phone: null, joined_at: "2026-11-14T10:00:00Z", left_at: null, active: true },
  { id: "moved", name: "Moved", cell_id: "c1", phone: null, joined_at: "2026-01-01T00:00:00Z", left_at: "2026-11-06T00:00:00Z", active: false },
  { id: "moved", name: "Moved", cell_id: "c2", phone: null, joined_at: "2026-11-06T00:00:00Z", left_at: null, active: true },
  { id: "dup", name: "Dup", cell_id: "c1", phone: null, joined_at: "2026-01-01T00:00:00Z", left_at: "2026-11-02T00:00:00Z", active: false },
  { id: "dup", name: "Dup", cell_id: "c1", phone: null, joined_at: "2026-11-01T00:00:00Z", left_at: null, active: true },
];
const marks = [
  ["m1", "ada", "present"], ["m2", "ada", "present"], ["s1", "ada", "present"], ["s2", "ada", "absent"], ["s3", "ada", "present"], ["s4", "ada", "present"], ["s5", "ada", "present"], ["s6", "ada", "present"],
  ["s1", "bayo", "present"],
  ["s5", "new", "present"], ["s6", "new", "present"],
  ["s1", "moved", "present"], ["x1", "moved", "present"],
  ["m1", "dup", "present"], ["m1", "dup", "present"],
  ["m3", "ada", "present"],
];
const data = { scope: "all", from: "2026-11-01", to: "2026-11-30", cells, sessions, marks, members };
const r = buildReport(data);
const p = (id) => r.persons.find((x) => x.id === id);
ok(p("ada").eligible === 8 && p("ada").came === 7 && p("ada").absent === 1 && p("ada").notRecorded === 0, "not-held meeting never counted, even with a mark");
ok(p("bayo").eligible === 8 && p("bayo").recorded === 1 && p("bayo").notRecorded === 7 && p("bayo").absent === 0, "unrecorded sessions are not absences");
ok(p("bayo").rate === 1 && !p("bayo").qualifies && p("bayo").rank === null, "one recorded session cannot rank someone at 100%");
ok(p("new").eligible === 2 && p("new").came === 2, "sessions before joining are not counted");
ok(p("moved").eligible === 5 && p("moved").came === 2 && p("moved").cells.length === 2, "moved member counted in each cell only while there (plus marked sessions)");
ok(p("dup").eligible === 8 && p("dup").came === 1, "overlapping membership rows and duplicate marks are not double-counted");
ok(r.ranked[0].id === "ada" && r.ranked[0].rank === 1 && MIN_RECORDED === 3, "Top Attendants ranks by times came with minimum records");
ok(p("ada").byKind.tuesday.absent === 1 && p("ada").byKind.thursday.came === 1 && p("ada").byKind.sunday.came === 4, "per-service breakdown keeps Tuesday and Thursday apart");
const m3 = r.sessions.find((s) => s.session.id === "m3");
ok(m3.came === 0 && m3.eligible === 0, "not-held session has no totals");
const s1 = r.sessions.find((s) => s.session.id === "s1");
ok(s1.came === 3 && s1.eligible === 4 && s1.notRecorded === 1, "session totals: came, could attend, not recorded");
const x = exportSheets({ ...data, members: [...members, { id: "evil", name: "=HYPERLINK(\"http://x\")", cell_id: "c1", phone: "+2348000000001", joined_at: "2026-01-01T00:00:00Z", left_at: null, active: true }] }, localPhone);
const text = csv(x.matrix);
ok(text.startsWith("﻿") && text.includes("'=HYPERLINK") && text.includes("08012345678"), "CSV has BOM, formula protection and leading-zero phone");
const book = workbook([{ name: "Attendance sheet", rows: x.matrix }, { name: "Top attendants", rows: x.top }]);
ok(book[0] === 0x50 && book[1] === 0x4b && book.length > 500, "real .xlsx (ZIP) workbook produced");
ok(regularServiceDate("leadership_training", "2026-12-19") && !regularServiceDate("cell_evangelism", "2026-12-27") && regularServiceDate("cell_evangelism", "2026-11-29"), "calendar rule matches the database rule");
const big = { ...data, sessions: Array.from({ length: 400 }, (_, i) => S("b" + i, "sunday", "2026-11-01")), members: Array.from({ length: 300 }, (_, i) => ({ ...members[0], id: "p" + i, name: "P" + i })), marks: [] };
const bx = exportSheets(big, localPhone);
ok(bx.matrix.length === 301 && bx.matrix[0].length === 3 + 400 + 5, "large export is complete (300 people × 400 sessions), nothing truncated");
ok(SERVICE_KINDS.every(([k, l]) => REPORT_KIND_LABELS[k] === l), "report labels match the service list");
