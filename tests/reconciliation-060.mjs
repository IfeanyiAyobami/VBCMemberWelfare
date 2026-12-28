import { fixture } from "./member-portal-fixture.mjs";
import { readFileSync } from "node:fs";
import { randomUUID as id } from "node:crypto";
import assert from "node:assert/strict";
const { db, q, first, member, second, visitor } = await fixture();
try {
  const run = async (f) => db.exec(readFileSync("supabase/" + f, "utf8"));
  await run("058_care_workspace.sql");
  await run("059_care_actions.sql");
  await run("059_care_actions.sql");
  const admin = (
    await first("select user_id from care_staff where role='administrator'")
  ).user_id;
  const worker = id(),
    outside = id();
  for (const user of [worker, outside]) {
    await q("insert into auth.users(id) values($1)", [user]);
    await q(
      "insert into care_staff(user_id,display_name,role)values($1,'Example','followup_worker')",
      [user],
    );
    await q(
      "insert into care_journey_roles(user_id,capability) values($1,'friend')",
      [user],
    );
  }
  await q("update care_journeys set assigned_to=$1 where member_id=$2", [
    worker,
    visitor,
  ]);
  await q(
    "update care_preferences set contact_consent=true where member_id=$1",
    [visitor],
  );
  const as = async (u, strong = false) => {
    await db.exec("reset role;set role authenticated");
    await q(
      "select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
      [u, JSON.stringify({ aal: strong ? "aal2" : "aal1" })],
    );
  };

  await run("060_worker_reconciliation.sql");
  await run("060_worker_reconciliation.sql");
  const call = async (op, data = {}) =>
    (await first("select vbc_reconcile($1,$2) r", [op, data])).r;
  const denied = (fn) => assert.rejects(fn, (e) => e.code === "42501");
  await as(admin);
  assert.equal((await call("list")).verify, true);
  await as(worker, true);
  await denied(() => call("list"));
  await denied(() => call("find", { scope: "care", query: "Ada" }));
  await as(admin, true);
  assert.ok((await call("cells")).some((x) => x.id === member));
  const detail = async (scope = "office") =>
    (await call("detail", { scope, worker })).rows[0];
  const ada = (await call("find", { query: "Ada" })).find(
    (x) => x.id === member,
  );
  assert.ok(ada);
  const link = {
    worker,
    person: member,
    reason: "Confirmed identity",
    request: id(),
    memberVersion: ada.version,
    version: (await detail()).version,
  };
  await assert.rejects(() => call("link", { ...link, person: visitor }));
  await db.exec("reset role");
  await q(
    "insert into care_journey_roles(user_id,capability) values($1,'coordinator')",
    [outside],
  );
  await as(outside);
  await denied(() => call("list", { scope: "care" }));
  await denied(() => call("detail", { scope: "care", worker: admin }));
  await denied(() => call("detail", { scope: "home", worker }));
  await denied(() => call("detail", { scope: "cfc", worker }));
  assert.equal((await detail("care")).version, link.version);
  assert.ok((await call("link", { ...link, scope: "care" })).ok);
  assert.ok((await call("link", { ...link, scope: "care" })).ok);
  await denied(() => call("unlink", { ...link, scope: "care" }));
  await db.exec("reset role");
  await q("update care_members set surname='Newname' where id=$1", [member]);
  await as(admin, true);
  const row = await detail();
  assert.ok(row.name.includes("Newname"));
  assert.equal(row.member.id, member);
  await assert.rejects(() => call("unlink", { ...link, request: id() }));
  await call("unlink", { ...link, request: id(), version: row.version });
  assert.equal((await detail()).name, "Example");
  assert.ok((await detail()).held);
  assert.equal((await call("history", { worker })).length, 2);
  await db.exec("reset role");
  const [leader, coord, tmp] = [id(), id(), id()];
  const cell = (await first("select id from hco_cells limit 1")).id;
  await q("insert into auth.users(id) values($1),($2)", [leader, coord]);
  await q(
    "insert into hco_assignments(user_id,role,cell_id) values($1,'cell_leader',$2),($3,'coordinator',null)",
    [leader, cell, coord],
  );
  await q(
    "insert into care_members(id,surname,other_names,status) values($1,'Example','Sam','new_member')",
    [tmp],
  );
  await q("insert into hco_member_cells(member_id,cell_id) values($1,$2)", [
    tmp,
    cell,
  ]);
  await as(coord);
  const scoped = { scope: "home", worker: leader };
  const sam = (await call("find", { scope: "home", query: "Sam" })).find(
    (m) => m.id === second,
  );
  const lw = (await call("detail", scoped)).rows[0];
  await call("link", {
    ...scoped,
    person: second,
    version: lw.version,
    memberVersion: sam.version,
    reason: "Checked at meeting",
    request: id(),
  });
  await denied(() => call("detail", { scope: "home", worker }));
  await denied(() => call("cells", { scope: "home" }));
  await db.exec("reset role");
  const labels = (
    await first("select vbc_leader_labels(array[$1]::uuid[]) r", [leader])
  ).r;
  assert.equal(labels[0].label, sam.name);
  await as(admin, true);
  const provisional = (await call("cells")).find((x) => x.id === tmp);
  const correction = {
    placement: provisional.placement,
    version: provisional.version,
    source: tmp,
    person: second,
    memberVersion: sam.version,
    request: id(),
    reason: "Confirmed with cell leader",
  };
  await assert.rejects(() =>
    call("correct_cell", { ...correction, version: "old" }),
  );
  assert.ok((await call("correct_cell", correction)).ok);
  assert.ok((await call("correct_cell", correction)).ok);
  assert.ok(
    (await call("cells")).some((x) => x.id === second && x.current_member),
  );
  await db.exec("reset role");
  assert.equal(
    (
      await first("select active from hco_member_cells where member_id=$1", [
        tmp,
      ])
    ).active,
    false,
  );
  const friend = id(),
    cfc = id();
  await q("insert into auth.users(id) values($1),($2)", [friend, cfc]);
  await q(
    "select vbc_member_friend($1,$2,'Sam Example',null,'+2348015550102','fixture-pin',$3)",
    [admin, friend, second],
  );
  await q(
    "insert into care_team_members(user_id,team) values($1,'visitation')",
    [friend],
  );
  await q(
    "insert into care_staff(user_id,display_name,role) values($1,'Teacher','followup_worker')",
    [cfc],
  );
  await q(
    "insert into care_cfc_leaders(user_id,phone,pin_hash) values($1,'+2348015550109','cfc-fixture')",
    [cfc],
  );
  await as(outside);
  const ft = (await call("detail", { scope: "care", worker: friend })).rows[0];
  assert.equal(ft.person, second);
  assert.equal(ft.syncing, false);
  await call("sync", {
    worker: friend,
    scope: "care",
    person: second,
    version: ft.version,
    memberVersion: ft.member.version,
    request: id(),
    reason: "Verified existing Friend",
  });
  const teacher = (await call("detail", { scope: "cfc", worker: cfc })).rows[0];
  await call("link", {
    worker: cfc,
    scope: "cfc",
    person: second,
    version: teacher.version,
    memberVersion: ft.member.version,
    request: id(),
    reason: "Also teaches CFC",
  });
  await as(admin, true);
  const linked = (await call("list")).rows.filter((r) => r.person === second);
  assert.equal(linked.length, 3);
  assert.ok(
    linked.some(
      (r) =>
        r.duties.includes("Visitation") && r.duties.includes("Follow Through"),
    ),
  );
  await db.exec("reset role");
  await q(
    "update care_members set surname='Verified',phone='+2348015550188' where id=$1",
    [second],
  );
  assert.equal(
    (
      await first(
        "select count(*)::int n from care_staff where display_name='Sam Verified'",
      )
    ).n,
    2,
  );
  assert.deepEqual(
    await first(
      "select phone,pin_hash from care_cfc_leaders where user_id=$1",
      [cfc],
    ),
    { phone: "+2348015550109", pin_hash: "cfc-fixture" },
  );
  assert.deepEqual(
    await first(
      "select phone,pin_hash from care_friend_pin_accounts where user_id=$1",
      [friend],
    ),
    { phone: "+2348015550102", pin_hash: "fixture-pin" },
  );
  console.log(
    "PASS one member across Home Cell, CFC, existing 059 Friend and Visitation; changed name, independent PINs and contacts",
  );
  console.log(
    "PASS Home Cell coordinator boundaries, leader label, verified placement correction and retry",
  );
  console.log(
    "PASS migration replay, scoped access, active membership, audited link, stale rejection, sync, unlink, Home Cell membership",
  );
} finally {
  await db.close();
}
