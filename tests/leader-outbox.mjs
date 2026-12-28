// 4.22.0: Cell Leader reports saved without network send once, never twice.
import assert from "node:assert/strict";
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { queueReport, loadReports, dropReport, sendReport, isNetworkError, clearReports } = await import("../src/lib/home-cell/leader-outbox.ts");

const cell = { id: "c1", name: "Grace Cell", meeting_day: 3, area_id: "a1" };
const base = () => ({ cells: [cell], meetings: [], attendance: [], visits: [], finances: [], corrections: [], memberships: [], assignments: [], userId: "u1" });
const calls = [];
const post = async (b) => { calls.push(b); if (b.action === "meeting") return { id: "m1", version: 1, notes: null }; return {}; };

const a = queueReport("u1", { kind: "attendance", rows: [{ member_id: "p1", status: "present" }], cellId: "c1", date: "2026-12-23", label: "Who came?" });
queueReport("u1", { kind: "attendance", rows: [{ member_id: "p1", status: "absent" }], cellId: "c1", date: "2026-12-23", label: "Who came?" });
assert.equal(loadReports("u1").length, 1, "A newer Who came? replaces the older one for the same week");
assert.equal(loadReports("u1")[0].rows[0].status, "absent");
assert.equal(loadReports("u2").length, 0, "Each leader has their own queue");
assert.ok(!JSON.stringify(loadReports("u1")).match(/\+234|@/), "No contacts kept");

assert.equal(await sendReport(loadReports("u1")[0], base(), post), "sent");
assert.deepEqual(calls.map((c) => c.action), ["meeting", "attendance"]);

// Money: a lost reply must not record the amount twice.
const f = queueReport("u1", { kind: "finance", type: "offering", amount: 2500, description: "", cellId: "c1", date: "2026-12-23", label: "Offering" });
const arrived = base();
arrived.meetings = [{ id: "m1", cell_id: "c1", meeting_date: "2026-12-23", status: "draft", version: 3, notes: null }];
arrived.finances = [{ id: "f1", meeting_id: "m1", kind: "offering", amount: 2500, description: null, created_at: new Date().toISOString(), voided_at: null }];
calls.length = 0;
assert.equal(await sendReport(f, arrived, post), "already");
assert.equal(calls.length, 0);
arrived.finances = [];
assert.equal(await sendReport(f, arrived, post), "sent");
assert.deepEqual(calls.map((c) => [c.action, c.version, c.amount]), [["finance", 3, 2500]]);

// No meeting already recorded.
const n = queueReport("u1", { kind: "no_meeting", cellId: "c1", date: "2026-12-23", label: "No meeting" });
const nm = base();
nm.meetings = [{ id: "m1", cell_id: "c1", meeting_date: "2026-12-23", status: "no_meeting", version: 2, notes: null }];
calls.length = 0;
assert.equal(await sendReport(n, nm, post), "already");
assert.equal(calls.length, 0);
await assert.rejects(() => sendReport({ ...n, cellId: "gone" }, nm, post), /no longer yours/);

assert.ok(isNetworkError(new TypeError("Failed to fetch")));
assert.ok(!isNetworkError(new Error("This week is already approved")));
dropReport("u1", f.id);
clearReports("u1");
assert.equal(loadReports("u1").length, 0);
void a;
console.log("PASS leader outbox: per-leader queue, latest Who came? wins, no contacts stored, money never doubled, no-meeting idempotent");
