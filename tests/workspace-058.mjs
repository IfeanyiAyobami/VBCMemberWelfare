import { fixture } from "./member-portal-fixture.mjs";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const { db, q, first, member, second, visitor } = await fixture();
try {
  const sql = readFileSync("supabase/058_care_workspace.sql", "utf8");
  await db.exec(sql);
  await db.exec(sql);
  const admin = (
    await first("select user_id from care_staff where role='administrator'")
  ).user_id;
  const friend = randomUUID(),
    other = randomUUID();
  for (const id of [friend, other]) {
    await q("insert into auth.users(id) values($1)", [id]);
    await q(
      "insert into care_staff(user_id,display_name,role) values($1,'Worker','followup_worker')",
      [id],
    );
  }
  await q(
    "update care_members set residential_address='House 22, Fictional Lane' where id in ($1,$2)",
    [member, second],
  );
  await q("update care_journeys set assigned_to=$1 where member_id=$2", [
    friend,
    visitor,
  ]);
  await q(
    "insert into care_journey_tasks(member_id,kind,due_at) values($1,'first_contact',now()-interval '2 days')",
    [visitor],
  );
  await q(
    "insert into care_convert_journeys(member_id,counsellor_id,created_by,source,next_action_on) values($1,$2,$3,'direct',current_date)",
    [visitor, other, admin],
  );
  const as = async (id) => {
    await q("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  };
  const work = async (a, p = {}) =>
    (await first("select public.vbc_work($1,$2) r", [a, p])).r;
  const denied = async (f) => assert.rejects(f, (e) => e.code === "42501");
  await db.exec("set role anon");
  await denied(work("home"));
  await db.exec("reset role; set role authenticated");
  await denied(work("home"));
  await as(admin);
  let home = await work("home");
  assert.equal((await work("imports")).available, false);
  assert.equal(home.admin, true);
  assert.equal(home.counts.converts, 1);
  assert.ok(home.overdue > 0);
  assert.equal((await work("person", { person: visitor })).cases.length, 2);
  assert.equal((await work("person", { person: member })).family[0].id, second);
  for (const a of ["messages", "security", "metrics"])
    assert.ok(Object.keys(await work(a)).length);
  console.log(
    "PASS migration twice, admin, distinct pathways, same-address review, report and comms",
  );
  await as(friend);
  assert.equal(
    (await work("people", { view: "converts", filter: "all" })).total,
    0,
  );
  assert.equal((await work("person", { person: visitor })).cases.length, 1);
  assert.equal(
    (await work("person", { person: visitor })).cases[0].lane,
    "visitors",
  );
  assert.equal(
    (await work("home", { filter: "mine" })).tasks[0].person,
    visitor,
  );
  for (const a of [
    "security",
    "metrics",
    "messages",
    "imports",
    "link",
    "task",
    "review",
    "send",
  ])
    await denied(work(a, { admin: true }));
  await denied(work("person", { person: member }));
  await as(other);
  assert.equal(
    (await work("person", { person: visitor })).cases[0].lane,
    "converts",
  );
  await db.exec("reset role");
  await q("update care_staff set role='editor' where user_id=$1", [friend]);
  await q(
    "insert into care_journey_roles(user_id,capability) values($1,'coordinator')",
    [friend],
  );
  await db.exec("set role authenticated");
  await as(friend);
  assert.equal((await work("home")).office, false);
  assert.equal((await work("home")).coordinator, true);
  await denied(work("imports"));
  await as(other);
  await denied(q("select public.vbc_my_progress(repeat('a',64))"));
  await db.exec("reset role");
  await q("update care_staff set is_active=false where user_id=$1", [other]);
  await denied(work("home"));
  console.log(
    "PASS assigned-only Friends, isolated convert, revoked login, anonymous and writes denied",
  );
} catch (e) {
  console.error(e.message, e.detail, e.where, e.position);
  process.exitCode = 1;
} finally {
  await db.close();
}
