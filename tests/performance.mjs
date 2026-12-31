// v4.26 Home Cell performance + awards: counting and ranking rules, periods, the route's access checks,
// and new Cell/Area Leaders getting a PIN instead of a long password (static).
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  cellRows, rank, totals, faithful, announcement, periodRange, previousRange, periodTitle, mondayAfter, qualifies, MIN_MEMBERS,
} from "../src/lib/home-cell/performance.ts";

const cell = (id, area = "A") => ({ id, name: "Cell " + id, area_id: area, area: "Area " + area });
const people = (c, n, joined = "2026-01-01") => Array.from({ length: n }, (_, i) => ({ id: c + i, name: `P${i} ${c}`, cell_id: c, joined_at: joined, left_at: null }));
const sess = (c, kind, date, status = "held") => ({ id: `${c}-${kind}-${date}`, cell_id: c, kind, date, status });
const marks = (s, ids, st = "present") => ids.map((id) => [s.id, id, st]);

// Big cell: 10 members, 2 Sundays, 8 came each time (80%). Small cell: 5 members, all came twice (100%).
// Tiny cell: 4 members, all came (100%) but cannot be ranked.
const big = people("b", 10), small = people("s", 5), tiny = people("t", 4);
const S = [sess("b", "sunday", "2026-12-06"), sess("b", "sunday", "2026-12-13"), sess("s", "sunday", "2026-12-06"), sess("s", "sunday", "2026-12-13"),
  sess("t", "sunday", "2026-12-06"), sess("t", "sunday", "2026-12-13"), sess("b", "home_cell", "2026-12-06"), sess("b", "home_cell", "2026-12-13", "not_held"),
  sess("s", "door_to_door", "2026-12-19"), sess("b", "leadership_training", "2026-12-19")];
const M = [
  ...marks(S[0], big.slice(0, 8).map((p) => p.id)), ...marks(S[1], big.slice(0, 8).map((p) => p.id)),
  ...marks(S[2], small.map((p) => p.id)), ...marks(S[3], small.map((p) => p.id)),
  ...marks(S[4], tiny.map((p) => p.id)), ...marks(S[5], tiny.map((p) => p.id)),
  ...marks(S[6], big.slice(0, 5).map((p) => p.id)),
  ...marks(S[8], small.slice(0, 2).map((p) => p.id)), ...marks(S[8], small.slice(2).map((p) => p.id), "absent"),
];
const data = {
  cells: [cell("b"), cell("s", "B"), cell("t")], sessions: S, marks: M, members: [...big, ...small, ...tiny],
  visits: [{ cell_id: "s" }, { cell_id: "s" }, { cell_id: "b" }, { cell_id: "b" }], placed: [{ cell_id: "b" }],
  reports: [{ cell_id: "b", expected: 4, onTime: 3 }, { cell_id: "s", expected: 4, onTime: 4 }, { cell_id: "t", expected: 4, onTime: 0 }],
};
const rows = cellRows(data);
const B = rows.find((r) => r.id === "b"), Sm = rows.find((r) => r.id === "s"), T = rows.find((r) => r.id === "t");
assert.equal(B.scores.services.value, 0.8);
assert.equal(B.scores.services.possible, 20);
assert.equal(Sm.scores.services.value, 1);
assert.equal(B.scores.cell.sessions, 1, "a no-meeting week is never counted");
assert.equal(B.scores.cell.value, 0.5);
assert.equal(Sm.scores.evangelism.value, 0.4, "absent and unmarked both count as not came");
assert.equal(B.scores.invited.count, 2);
assert.equal(B.scores.members.count, 1);
assert.equal(Sm.scores.ontime.value, 1);
assert.equal(B.split.sunday, 0.8);
assert.ok(!("leadership_training" in B.scores), "training is not a performance category");

// Ranked by %, not totals: the small cell beats the big one. A 4-member cell is not ranked.
const svc = rank(rows, "services");
assert.deepEqual(svc.ranked.map((r) => r.id), ["s", "b"]);
assert.equal(svc.ranked[0].label, "100%");
assert.equal(svc.notEnough[0].id, "t");
assert.match(svc.notEnough[0].why, /4 members/);
assert.equal(MIN_MEMBERS, 5);
assert.ok(!qualifies(B, "cell"), "one held cell meeting is not enough to rank");
// Equal results: the bigger cell ranks higher.
const inv = rank(rows, "invited");
assert.deepEqual(inv.ranked.map((r) => r.id), ["b", "s"]);
assert.equal(inv.ranked[1].rank, 2);
// Someone who left before the period does not count; a mark while away still counts.
const left = cellRows({ ...data, members: [...data.members, { id: "gone", name: "Gone", cell_id: "s", joined_at: "2025-01-01", left_at: "2026-11-01" }] });
assert.equal(left.find((r) => r.id === "s").scores.services.possible, 10);

const t = totals(rows);
assert.equal(t.services, (16 + 10 + 8) / (20 + 10 + 8));
assert.equal(t.invited, 4);

// Most faithful: came to every cell meeting and service (4+). Door-to-door is not part of it.
const f = faithful({ ...data, sessions: [...S, sess("s", "tuesday", "2026-12-08"), sess("s", "thursday", "2026-12-10")], marks: [...M, ...marks(sess("s", "tuesday", "2026-12-08"), small.map((p) => p.id)), ...marks(sess("s", "thursday", "2026-12-10"), small.slice(0, 4).map((p) => p.id))] });
assert.deepEqual(f.map((p) => p.id).sort(), ["s0", "s1", "s2", "s3"]);

const text = announcement("December 2026", [{ title: "Best church attendance", winners: [{ name: "Cell s", label: "100%" }, { name: "Cell b", label: "80%" }] }, { title: "Empty", winners: [] }], ["Ada"]);
assert.match(text, /Home Cell Awards · December 2026/);
assert.match(text, /🥇 Cell s \(100%\)\n🥈 Cell b \(80%\)/);
assert.ok(!text.includes("Empty"), "awards with no winners are left out");

assert.deepEqual(periodRange("month", "2026-02"), { from: "2026-02-01", to: "2026-02-28" });
assert.deepEqual(periodRange("quarter", "2026-02"), { from: "2025-12-01", to: "2026-02-28" });
assert.deepEqual(periodRange("year", "2026-12"), { from: "2026-01-01", to: "2026-12-31" });
assert.deepEqual(previousRange("month", "2026-01"), { from: "2025-12-01", to: "2025-12-31" });
assert.deepEqual(previousRange("quarter", "2026-12"), { from: "2026-07-01", to: "2026-09-30" });
assert.equal(periodTitle("month", "2026-12"), "December 2026");
assert.equal(periodTitle("year", "2026-12"), "2026");
assert.equal(mondayAfter("2026-12-27"), "2026-12-28", "a Sunday meeting is due the next day");
assert.equal(mondayAfter("2026-12-28"), "2027-01-04", "a Monday meeting is due a week later");

const route = fs.readFileSync(new URL("../src/app/api/home-cell/performance/route.ts", import.meta.url), "utf8");
assert.ok(route.includes("a.churchAdmin || a.coordinator"), "Coordinators and Church Admins see every cell");
assert.ok(route.includes('x.role === "area_leader"'), "Area Leaders only see their own area");
assert.ok(route.includes("hco_attendance_report"), "numbers use the scoped attendance function");
assert.ok(!/\.(insert|update|delete|upsert)\(/.test(route), "the route never writes");

const leaders = fs.readFileSync(new URL("../src/app/api/home-cell/leaders/route.ts", import.meta.url), "utf8");
assert.ok(/role === "cell_leader" \|\| role === "area_leader"/.test(leaders), "new Cell and Area Leaders get a PIN");
assert.ok(leaders.includes("hco_leader_pin_save"), "the PIN is saved through the checked database function");
assert.ok(/invitedNew && !pinRole/.test(leaders), "only other roles get a temporary password");
const pw = fs.readFileSync(new URL("../src/app/api/home-cell/leaders/password/route.ts", import.meta.url), "utf8");
assert.ok(/assignment\.data\.role === "area_leader"/.test(pw) && pw.includes("Area Leaders use a 4-digit PIN"), "the server refuses a password for a PIN-only Area Leader");
const la = fs.readFileSync(new URL("../src/components/home-cell/LeadershipAccounts.tsx", import.meta.url), "utf8");
assert.ok(/selected\.role === "cell_leader" \|\|\s+selected\.role === "area_leader"\) \? null : admin/.test(la), "the Security tab hides the password button for Cell and Area Leaders");
console.log("PASS performance ranking, awards, periods, access and leader PINs");
