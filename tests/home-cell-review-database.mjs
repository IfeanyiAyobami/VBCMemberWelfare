import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { basename } from "node:path";
import { randomUUID as uuid } from "node:crypto";

const db = new PGlite();
const q = async (sql, args = []) => (await db.query(sql, args)).rows;
const first = async (...args) => (await q(...args))[0];
const [
  admin,
  leader,
  other,
  areaLeader,
  coord,
  pin,
  member,
  second,
  area,
  cell,
  placement,
  outside,
] = Array.from({ length: 13 }, () => uuid());
const deny = (promise, code = "42501") =>
  assert.rejects(promise, (e) => e.code === code);
const sql = (f) =>
  readFileSync(f, "utf8").replace(
    "CREATE EXTENSION IF NOT EXISTS pgcrypto;",
    "",
  );
try {
  await db.exec(`
    create role anon;create role authenticated;create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key,phone text,email text,raw_app_meta_data jsonb default '{}');
    create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;
    grant usage on schema auth to anon,authenticated,service_role;
    grant execute on all functions in schema auth to anon,authenticated,service_role;`);
  const files = ["tests/fixtures", "supabase"]
    .flatMap((dir) =>
      readdirSync(dir)
        .filter((f) => /^\d{3}_.*\.sql$/.test(f) && Number(f.slice(0, 3)) <= 54)
        .map((f) => dir + "/" + f),
    )
    .sort((a, b) => basename(a).localeCompare(basename(b)));
  for (const file of files) {
    if (basename(file).startsWith("017_")) {
      for (const u of [admin, leader, other, areaLeader, coord, pin])
        await q("insert into auth.users(id) values($1)", [u]);
      await q(
        "insert into care_staff(user_id,display_name,role) values($1,'Test','administrator')",
        [admin],
      );
    }
    await db.exec(sql(file));
  }
  const ddl = sql("supabase/055_home_cell_review_centre.sql");
  const adminAccess = sql("supabase/056_home_cell_admin_review.sql");
  const call = async (who, action = "read", data = {}) =>
    (
      await first("select public.hco_import_review($1,$2,$3) as result", [
        who,
        action,
        JSON.stringify(data),
      ])
    ).result;
  const save = (id, action, extra = {}) =>
    call(coord, action, {
      id,
      revision: 1,
      reason: "Checked on the signed register",
      ...extra,
    });
  await db.exec(ddl);
  await q(
    "insert into hco_assignments(user_id,role) values ($1,'coordinator')",
    [coord],
  );
  await deny(call(coord), "55000");
  // Fictional minimal archive. No real members, phones or financial records.
  await db.exec(`
    create schema vbc_hc_dec22;
    create table vbc_hc_dec22.source(kind text,n int,v jsonb,primary key(kind,n));
    create table vbc_hc_dec22.runs(id uuid primary key,operator_id uuid,at_time timestamptz,report jsonb);
    create table vbc_hc_dec22.applied(kind text,n int,target uuid,cell uuid,parent uuid,batch_id uuid,primary key(kind,n));
    create table vbc_hc_dec22.review(kind text,n int,outcome text,cell uuid,primary key(kind,n));
    insert into vbc_hc_dec22.runs values(gen_random_uuid(),null,now(),'{"batch_type":"r3-finish-v1","mode":"APPLIED","disputed_pairs_held":1}');
    insert into vbc_hc_dec22.source values ('directory',71,'[71,"Old Cell","Test area"]'),
      ('people',17,'[17,71,"Example One"]'),('people',176,'[176,71,"Example One"]'),
      ('people',124,'[124,71,"Historical non-member"]'),
      ('people',21,'[21,71,"Example Two",null,null,null,"F","Single",null,null,"2026-01-01"]'),
      ('visitors',4,'[4,71,"Guest",null,null,null,"2026-03-01"]'),
      ('marks',3,'[3,17,71,"home_cell","2026-03-01","present"]'),
      ('marks',4,'[4,176,71,"home_cell","2026-03-01","absent"]'),
      ('money',1,'[1,71,1,"2026-03-01","offering",250,250,0]'),
      ('money',2,'[2,71,1,"2026-03-01","offering",250,0,250]'),
      ('wallets',1,'[1,71,"offering",240]');
    insert into vbc_hc_dec22.review values ('directory',71,'hold: coordinator',null),
      ('people',21,'hold: coordinator',null),('people',124,'hold: non-member',null),
      ('people',176,'secondary archived: first #17',null),
      ('marks',3,'hold: conflicting attendance',null),('marks',4,'hold: conflicting attendance',null);
  `);
  await q("insert into hco_areas(id,name) values($1,'Sample')", [area]);
  await q(
    "insert into hco_cells(id,area_id,name) values($1,$2,'Active example')",
    [cell, area],
  );
  await q(
    "insert into hco_assignments(user_id,role,cell_id) values ($1,'cell_leader',$2)",
    [leader, cell],
  );
  await q(
    "insert into hco_assignments(user_id,role,area_id) values ($1,'area_leader',$2)",
    [areaLeader, area],
  );
  await q(
    "insert into hco_cell_logins(owner_id,leader_user_id) values($1,$2)",
    [coord, pin],
  );
  await q(
    "insert into care_members(id,surname,other_names,status) values($1,'One','Example','new_member')",
    [member],
  );
  await q("insert into hco_member_cells(member_id,cell_id) values($1,$2)", [
    member,
    cell,
  ]);
  await q(
    "insert into vbc_hc_dec22.applied values('people',17,$1,$2,null,null)",
    [member, cell],
  );
  await q(
    "insert into vbc_hc_dec22.review values('visitors',4,'hold: full name',$1)",
    [cell],
  );
  const { id: sibling } = await first(
    "select c.id from hco_cells c join hco_areas a on c.area_id=a.id where c.name='UI 1' and a.name='Agbowo-UI'",
  );
  await q("update hco_cells set address=null,is_active=false where id=$1", [
    sibling,
  ]);
  await q("delete from hco_directory_contacts where cell_id=$1", [sibling]);
  await db.exec(ddl);
  await db.exec(ddl);
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await deny(call(coord));
    await db.exec("reset role");
  }
  await db.exec("set role service_role");
  for (const who of [leader, areaLeader, admin, pin]) await deny(call(who));
  await db.exec("reset role");
  await q("insert into hco_access(user_id,suspended_at) values($1,now())", [
    coord,
  ]);
  await deny(call(coord));
  await q("delete from hco_access where user_id=$1", [coord]);
  console.log(
    "PASS no archive, repeat install, coordinator scope, linked PIN, leader, area, admin-only, suspended and direct browser denial",
  );
  // A previous decision must survive the upgrade. No coordinator role is granted.
  await save("person:124", "wait");
  await db.exec(adminAccess);
  await db.exec(adminAccess);
  await q(
    "insert into hco_assignments(user_id,role) values ($1,'church_admin')",
    [other],
  );
  await db.exec("set role service_role");
  const prior = (await call(admin, "read", { section: "people" })).rows.find(
    (r) => r.id === "person:124",
  );
  assert.equal(prior.state, "waiting");
  assert.equal(prior.revision, 2);
  assert.equal((await call(other)).counts.attendance, 1);
  for (const who of [leader, areaLeader, pin]) {
    await deny(call(who));
    await deny(
      call(who, "wait", {
        id: "person:21",
        revision: 1,
        reason: "Review request",
      }),
    );
  }
  await db.exec("reset role");
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await deny(call(admin));
    await db.exec("reset role");
  }
  await q("update hco_assignments set active=false where user_id=$1", [other]);
  await deny(call(other));
  // Keep a second administrator in the fixture so the last-admin guard stays active.
  await q("insert into auth.users(id) values($1)",[second]);
  await q("insert into care_staff(user_id,display_name,role) values($1,'Backup','administrator')",[second]);
  await q("update care_staff set is_active=false where user_id=$1", [admin]);
  await deny(call(admin));
  await q("update care_staff set is_active=true where user_id=$1", [admin]);
  await q("insert into hco_access(user_id,suspended_at) values($1,now())", [
    admin,
  ]);
  await deny(call(admin));
  await q("delete from hco_access where user_id=$1", [admin]);
  await q("update auth.users set raw_app_meta_data=$2::jsonb where id=$1", [
    admin,
    JSON.stringify({ hco_password_change_required: true }),
  ]);
  await deny(call(admin));
  await q("update auth.users set raw_app_meta_data='{}' where id=$1", [admin]);
  assert.equal(
    (
      await first("select count(*) n from hco_assignments where user_id=$1", [
        admin,
      ])
    ).n,
    0,
  );
  console.log(
    "PASS 056 preserves 055 holds; both admin sources, revocation, password reset, suspension, leaders, linked PIN and browser restrictions",
  );
  const initial = await call(coord);
  assert.equal(initial.counts.attendance, 1);
  const dup = (await call(coord, "read", { section: "duplicates" })).rows[0]
    .info;
  assert.equal(dup.same_phone, null);
  assert.equal(dup.same_birthday, null);
  await deny(save("blank:19", "restore", { address: "Test address" }), "22023");
  assert.equal(
    (await first("select is_active from hco_cells where id=$1", [sibling]))
      .is_active,
    false,
  );
  await call(admin, "restore", {
    id: "blank:19",
    revision: 1,
    reason: "Leader and venue confirmed",
    address: "Test address",
    leader: "Example leader",
  });
  assert.equal(
    (await first("select is_active from hco_cells where id=$1", [sibling]))
      .is_active,
    true,
  );
  assert.equal(
    (
      await first("select count(*) n from hco_assignments where cell_id=$1", [
        sibling,
      ])
    ).n,
    0,
  );
  await deny(
    save("person:21", "place", { cell, given: "Example", surname: "Two" }),
    "22023",
  );
  await save("cell:71", "map", { cell });
  await deny(save("cell:71", "map", { cell }), "40001");
  await deny(
    save("person:124", "place", {
      revision: prior.revision,
      cell,
      given: "Unverified",
      surname: "Guest",
    }),
    "22023",
  );
  await save("person:21", "place", { cell, given: "Example", surname: "Two" });
  const placed = await first(
    "select a.cell,p.contact_consent from vbc_hc_dec22.applied a join care_preferences p on p.member_id=a.target where n=21",
  );
  assert.deepEqual(placed, { cell, contact_consent: false });
  await call(admin, "mark", {
    id: "mark:3",
    revision: 1,
    reason: "Compared original register",
    value: "absent",
  });
  assert.equal(
    (
      await first(
        "select count(*) n from care_private.hco_review_events where actor=$1",
        [admin],
      )
    ).n,
    2,
  );
  assert.equal(
    (
      await first("select status from hco_attendance where member_id=$1", [
        member,
      ])
    ).status,
    "absent",
  );
  await deny(save("mark:3", "mark", { value: "present" }), "40001");
  assert.equal(
    (
      await first(
        "select count(*) n from hco_attendance_changes where member_id=$1",
        [member],
      )
    ).n,
    1,
  );
  await save("visit:4", "visit", {
    given: "Test",
    surname: "Visitor",
    phone: "08000000123",
    verified: "yes",
  });
  assert.equal(
    (await first("select count(*) n from hco_visits where cell_id=$1", [cell]))
      .n,
    1,
  );
  await save("money:71", "reconcile", { reference: "TEST-1", amount: "240" });
  assert.equal((await first("select count(*) n from hco_cell_ledger")).n, 0);
  assert.equal(
    (await call(coord, "read", { section: "history" })).rows.length,
    7,
  );
  await db.exec(adminAccess);
  assert.equal(
    (await call(admin, "read", { section: "history" })).rows.length,
    7,
  );
  assert.equal((await call(coord)).counts.attendance, 0);
  console.log(
    "PASS placement gates, no implied consent, attendance evidence and replay, guest visit, audit history, no financial posting",
  );
} finally {
  await db.close();
}
