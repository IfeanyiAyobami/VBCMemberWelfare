// 4.22.0: app error log and person erasure (migration 061). Fictional data only.
import { fixture } from "./member-portal-fixture.mjs";
import { readFileSync } from "node:fs";
import { randomUUID as id } from "node:crypto";
import assert from "node:assert/strict";
import { scrubMessage, scrubPage, browserFamily } from "../src/lib/reliability/scrub.ts";

const { db, q, first, member, second, visitor } = await fixture();
const run = async (f) => db.exec(readFileSync("supabase/" + f, "utf8"));
for (const f of ["058_care_workspace.sql", "059_care_actions.sql", "060_worker_reconciliation.sql", "061_reliability_and_care.sql", "061_reliability_and_care.sql"]) await run(f);
const admin = (await first("select user_id from care_staff where role='administrator'")).user_id;
const editor = id();
await q("insert into auth.users(id) values($1)", [editor]);
await q("insert into care_staff(user_id,display_name,role) values($1,'Editor','editor')", [editor]);
const as = async (u, strong = false) => {
  await db.exec("reset role;set role authenticated");
  await q("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [u, JSON.stringify({ aal: strong ? "aal2" : "aal1" })]);
};
const denied = (fn) => assert.rejects(fn, (e) => e.code === "42501");

// ── Scrubbing (shared by browser and server)
assert.equal(scrubMessage("Failed for ada@example.com on +2348015550101"), "Failed for [email] on [number]");
assert.equal(scrubMessage("TypeError: x of 0b8f6f6e-1c2d-4e5f-8a9b-0c1d2e3f4a5b"), "TypeError: x of [id]");
assert.equal(scrubPage("/profile/0b8f6f6e-1c2d-4e5f-8a9b-0c1d2e3f4a5b?x=1"), "/profile/:id");
assert.equal(scrubPage("/preferences/mAbc12345"), "/preferences/:id");
assert.equal(scrubPage("/home-cell/attendance"), "/home-cell/attendance");
assert.match(browserFamily("Mozilla/5.0 (Linux; Android 13) AppleWebKit Chrome/120.0 Mobile"), /^Chrome 120 Android$/);
assert.ok(scrubMessage("x".repeat(900)).length <= 300);
console.log("PASS error text is scrubbed of contacts, IDs and long text");

// ── Error log
await db.exec("reset role");
for (const role of ["anon", "authenticated"]) {
  await db.exec("set role " + role);
  await denied(() => q("select vbc_client_error_log('{}')"));
  await denied(() => q("select * from vbc_client_errors"));
  await db.exec("reset role");
}
const log = (p) => q("select vbc_client_error_log($1)", [p]);
const e1 = { kind: "render", message: "TypeError: a is undefined", page: "/home-cell", version: "0.32.0", browser: "Chrome 120 Android" };
await log(e1); await log(e1); await log({ ...e1, page: "/followups" });
assert.equal((await first("select count(*)::int n, sum(seen)::int s from vbc_client_errors")).n, 2);
assert.equal((await first("select sum(seen)::int s from vbc_client_errors")).s, 3);
await assert.rejects(() => log({ ...e1, kind: "other" }));
await as(editor, true);
await denied(() => q("select vbc_client_errors_recent(14)"));
await as(admin);
const recent = (await first("select vbc_client_errors_recent(14) r")).r;
assert.equal(recent.length, 2);
assert.equal(recent.find((r) => r.page === "/home-cell").seen, 2);
console.log("PASS error log: service-only writes, dedupe per day, administrator-only summary");

// ── Erasure
await db.exec("reset role");
const call = async (op, p = {}) => (await first("select vbc_privacy($1,$2) r", [op, p])).r;
await q("insert into care_notes(member_id,body,created_by) values($1,'Prayed with her about work',$2)", [visitor, admin]);
await q("insert into care_journey_contacts(member_id,actor,method,outcome,successful,note,occurred_at) values($1,$2,'phone','positive',true,'Lives near the market',now())", [visitor, admin]);
await q("insert into care_journey_support(member_id,note,actor) values($1,'Needs transport',$2)", [visitor, admin]);
const cell = (await first("select id from hco_cells limit 1")).id;
await q("insert into hco_member_cells(member_id,cell_id) values($1,$2)", [visitor, cell]);
await q("insert into care_wa_messages(member_id,actor,mode,body,recipient,state) values($1,$2,'manual','Hello Ann','+2348015550103','opened')", [visitor, admin]).catch(() => {});

await as(editor, true);
await denied(() => call("preview", { member: visitor }));
await as(admin);
assert.equal((await call("find", { query: "Ann" })).verify, true);
await denied(() => call("erase", { member: visitor, confirm: "ERASE", reason: "Asked in person" }));
await as(admin, true);
assert.ok((await call("find", { query: "Ann" })).some((x) => x.id === visitor));
const pre = await call("preview", { member: visitor });
assert.equal(pre.name, "Ann Visitor");
assert.ok(pre.notes >= 2);
assert.equal(pre.cells, 1);
await assert.rejects(() => call("erase", { member: visitor, confirm: "erase", reason: "Asked in person" }), (e) => e.code === "22023");
await assert.rejects(() => call("erase", { member: visitor, confirm: "ERASE", reason: "no" }), (e) => e.code === "22023");
assert.equal((await call("erase", { member: visitor, confirm: "ERASE", reason: "Asked in person on Sunday" })).erased, true);
await db.exec("reset role");
const after = await first("select surname,other_names,phone,email,whatsapp,residential_address,archived_at from care_members where id=$1", [visitor]);
assert.deepEqual([after.other_names, after.surname, after.phone, after.email, after.whatsapp, after.residential_address], ["Erased", "person", null, null, null, null]);
assert.ok(after.archived_at);
assert.equal((await first("select count(*)::int n from care_notes where member_id=$1", [visitor])).n, 0);
assert.equal((await first("select count(*)::int n from care_journey_support where member_id=$1", [visitor])).n, 0);
assert.equal((await first("select count(*)::int n from care_journey_contacts where member_id=$1 and note<>'Erased'", [visitor])).n, 0);
assert.equal((await first("select count(*)::int n from hco_member_cells where member_id=$1 and active", [visitor])).n, 0);
assert.equal((await first("select count(*)::int n from care_wa_messages where member_id=$1 and (body<>'' or recipient<>'')", [visitor])).n, 0);
assert.equal((await first("select bool_or(contact_consent) c from care_preferences where member_id=$1", [visitor])).c ?? false, false);
// Other people are untouched.
assert.equal((await first("select other_names from care_members where id=$1", [member])).other_names, "Ada");
await as(admin, true);
await assert.rejects(() => call("erase", { member: visitor, confirm: "ERASE", reason: "Asked again" }), (e) => e.code === "22023");
assert.ok(!(await call("find", { query: "Erased" })).some((x) => x.id === visitor));
const history = await call("log");
assert.equal(history.length, 1);
assert.equal(history[0].reason, "Asked in person on Sunday");
// A person linked to a sign-in must be unlinked first.
await db.exec("reset role");
const worker = id();
await q("insert into auth.users(id) values($1)", [worker]);
await q("insert into care_private.worker_links(worker,person,held,original_name,revision) values($1,$2,false,'Sam',gen_random_uuid())", [worker, second]).catch(async () => {
  await q("insert into care_private.worker_links(worker,person) values($1,$2)", [worker, second]);
});
await as(admin, true);
assert.match((await call("preview", { member: second })).blocked, /Unlink/);
assert.match((await call("erase", { member: second, confirm: "ERASE", reason: "Asked by email" })).blocked, /Unlink/);
await db.exec("reset role");
await denied(async () => { await db.exec("set role anon"); try { await q("select vbc_privacy('log','{}')"); } finally { await db.exec("reset role"); } });
console.log("PASS erasure: verified administrators only, typed confirmation, contacts/notes/messages/forms removed, cells left, counts kept, logged, linked sign-ins blocked");

// ── First-contact alerts
await db.exec("reset role");
const friend = id(), coordinator = id(), late = id(), fresh = id(), alone = id();
for (const u of [friend, coordinator]) {
  await q("insert into auth.users(id) values($1)", [u]);
  await q("insert into care_staff(user_id,display_name,role) values($1,$2,'followup_worker')", [u, u === friend ? "Friend Fola" : "Coord Chi"]);
}
await q("insert into care_journey_roles(user_id,capability) values($1,'friend'),($2,'coordinator')", [friend, coordinator]);
for (const [m, name, ago, phone] of [[late, "Late", "4 days", "+2348015550201"], [fresh, "Fresh", "2 hours", "+2348015550202"], [alone, "Alone", "60 hours", "+2348015550203"]]) {
  await q("insert into care_members(id,surname,other_names,status,phone,created_at) values($1,$2,'Test','visitor',$3,now()-$4::interval)", [m, name, phone, ago]);
  await q("update care_preferences set contact_consent=true where member_id=$1", [m]);
}
await q("update care_journeys set assigned_to=$1,followup_state='active' where member_id in ($2,$3)", [friend, late, fresh]);
await q("update care_journeys set assigned_to=null,followup_state='active' where member_id=$1", [alone]);
const alerts = async () => (await first("select vbc_first_contact_alerts() r")).r;
await as(friend);
let al = await alerts();
assert.deepEqual(al.mine.map((x) => x.member_id), [late], "Friend sees only their own late first call");
assert.ok(al.mine[0].hours_late >= 23);
assert.equal(al.team, null, "Friends do not see the team list");
await as(coordinator);
al = await alerts();
const team = al.team.map((x) => x.member_id);
assert.ok(team.includes(late) && team.includes(alone) && !team.includes(fresh));
assert.equal(al.team.find((x) => x.member_id === alone).unassigned, true);
await db.exec("reset role");
await q("insert into care_journey_contacts(member_id,actor,method,outcome,successful,occurred_at) values($1,$2,'phone','no_answer',false,now())", [late, friend]);
await as(friend);
assert.equal((await alerts()).mine.length, 0, "Any recorded attempt clears the alert");
await as(editor);
await denied(() => alerts());
console.log("PASS first-contact alerts: Friend sees own after the window, Coordinator a day later or unassigned, cleared by a recorded contact");

// ── Friend morning digest (pilot, off by default)
await db.exec("reset role");
await as(friend);
const dig = async (op, p = {}) => (await first("select vbc_friend_digest($1,$2) r", [op, p])).r;
assert.deepEqual(await dig("status"), { live: false, joined: false, phone: null });
await assert.rejects(() => dig("join", { phone: "12345" }), (e) => e.code === "22023");
const joined = await dig("join", { phone: "0803 555 0199" });
assert.equal(joined.joined, true);
assert.equal(joined.phone, "•••• 0199");
await as(editor);
await denied(() => dig("status"));
await db.exec("reset role");
const today = (await first("select (now() at time zone 'Africa/Lagos')::date d")).d;
await q("insert into care_journey_tasks(member_id,due_at,kind,note,status) values($1,now()-interval '1 hour','callback','',  'open')", [fresh]).catch(() => {});
const targets = await q("select * from care_private.friend_digest_targets($1)", [today]);
assert.equal(targets.length, 1);
assert.equal(targets[0].destination, "+2348035550199");
assert.ok(targets[0].waiting >= 1);
assert.equal((await q("select * from vbc_claim_friend_digests()")).length, 0, "Nothing is claimed while the switch is off");
for (const role of ["anon", "authenticated"]) {
  await db.exec("set role " + role);
  await denied(() => q("select * from vbc_claim_friend_digests()"));
  await db.exec("reset role");
}
await as(friend);
assert.equal((await dig("leave")).joined, false);
await db.exec("reset role");
assert.equal((await q("select * from care_private.friend_digest_targets($1)", [today])).length, 0);
console.log("PASS friend digest: opt-in with own number, masked, Friends only, off by default, service-only claim, opt-out removes the number");
