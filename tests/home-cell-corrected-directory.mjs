import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const root = fileURLToPath(new URL("../", import.meta.url));
const db = new PGlite();
let count = 0;
const ok = (x, m) => {
  assert(x, m);
  count++;
  console.log("PASS", m);
};
await db.exec(
  `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),created_at timestamptz default now());create schema care_private;create function care_private.valid_month_day(integer,integer) returns boolean language sql as $$ select true $$;create table care_staff(user_id uuid primary key references auth.users(id),role text,is_active boolean);`,
);
const fixture = fs.readFileSync(
  root + "/tests/fixtures/001_care_schema.sql",
  "utf8",
);
await db.exec(
  fixture.slice(
    fixture.indexOf("create table public.care_members ("),
    fixture.indexOf("create table public.care_preferences ("),
  ),
);
await db.exec(
  fixture.slice(
    fixture.indexOf("create table public.care_guest_submissions ("),
    fixture.indexOf("create table public.care_notes ("),
  ),
);
await db.exec(
  `alter table care_guest_submissions add column entered_by uuid references auth.users(id);alter table care_guest_submissions add column consent_evidence text;`,
);
await db.exec(
  fs
    .readFileSync(root + "/supabase/009_home_cell_office.sql", "utf8")
    .replace("CREATE EXTENSION IF NOT EXISTS pgcrypto;", ""),
);
await db.exec(
  fs.readFileSync(root + "/supabase/011_home_cell_workflows.sql", "utf8"),
);
await db.exec(
  `alter table auth.users add column email text,add column phone text,add column raw_app_meta_data jsonb default '{}';create table care_journey_roles(user_id uuid,capability text);`,
);
for (const name of [
  "013_home_cell_phone_usernames.sql",
  "014_home_cell_member_onboarding.sql",
  "030_home_cell_leader_pins.sql",
  "033_leader_app.sql",
  "034_global_home_cell_coordinators.sql",
  "035_separate_home_cell_logins.sql",
])
  await db.exec(fs.readFileSync(root + "/supabase/" + name, "utf8"));

for (const file of [
  "tests/fixtures/010_home_cell_directory.sql",
  "supabase/012_home_cell_leader_directory.sql",
  "supabase/036_area_reports_photos_directions.sql",
  "supabase/037_home_cell_review_fixes.sql",
])
  await db.exec(fs.readFileSync(root + file, "utf8"));
const migration = fs.readFileSync(
  root + "supabase/038_corrected_home_cell_directory.sql",
  "utf8",
);
const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];
const cell = async (name) =>
  one("select * from hco_cells where name=$1", [name]);
const [admin, coord, al, outsider] = [1, 2, 3, 4].map(
  (n) => "88000000-0000-4000-8000-" + String(n).padStart(12, "0"),
);
for (const id of [admin, coord, al, outsider])
  await db.query("insert into auth.users(id) values($1)", [id]);
await db.query("insert into care_staff values($1,'administrator',true)", [
  admin,
]);
const area = (await one("select id from hco_areas where name='Alakia Zone'"))
  .id;
await db.query(
  "insert into hco_assignments(user_id,role,area_id,cell_id) values($1,'coordinator',null,null),($2,'area_leader',$3,null),($4,'cell_leader',null,$5)",
  [coord, al, area, outsider, (await cell("Alakia Homecell")).id],
);
const original = await cell("Felele"),
  hospital = await cell("Ibadan Central Hospital Homecell");
const report = await one(
  "insert into hco_meetings(cell_id,meeting_date,notes) values($1,'2026-11-22','Keep report') returning *",
  [original.id],
);
await db.query(
  "insert into hco_finances(meeting_id,kind,amount,description,recorded_by) values($1,'offering',5000,'Keep finance',$2)",
  [report.id, admin],
);
// Source blanks must not erase valid information already entered.
await db.query(
  "update hco_directory_contacts set leader_details='Verified local contact',version=7 where cell_id=(select id from hco_cells where name='Ayepe')",
);
await db.query(
  "update hco_cells set address='Verified local address' where name='Monatan'",
);
await db.query(
  "update hco_directory_contacts set team_details='Verified local team',version=9 where cell_id=(select id from hco_cells where name='Alakia Homecell')",
);
const beforeAuth = await one("select count(*)::int n from auth.users"),
  beforeAssignments = await one("select count(*)::int n from hco_assignments");
await db.exec(migration);
const summary = (await one("select summary from hco_directory_imports"))
  .summary;
ok(
  summary.source_cells === 66 && summary.source_areas === 11,
  "Document covers 66 cells across 11 existing areas",
);
ok(summary.cells_added === 1, "Only genuinely new document cell is added");
ok(
  (await one("select count(*)::int n from hco_cells")).n === 67,
  "Omitted original cell retained: no deletion or accidental replacement",
);
const os = await cell("Ososami Homecell");
ok(
  os.area_id === area &&
    os.address === "SW8/1176B Olupoju Oyewole Street, Ososami",
  "New cell follows its document table area and address",
);
ok(
  (
    await one(
      "select leader_details from hco_directory_contacts where cell_id=$1",
      [os.id],
    )
  ).leader_details.includes("08039155127"),
  "New contact details stored without creating Auth user",
);
ok(
  (await cell("Felele")).id === original.id &&
    (await cell("Felele")).address ===
      "8, Bode Williams Street Scout Camp Challenge",
  "Explicit Felele Edit address applied without changing cell ID",
);
ok(
  (await cell("Ibadan Central Hospital Homecell")).id === hospital.id,
  "Omitted hospital identity remains intact",
);
ok(
  (await one("select notes from hco_meetings where id=$1", [report.id]))
    .notes === "Keep report",
  "Existing meeting report preserved",
);
ok(
  (
    await one(
      "select sum(amount)::int n from hco_finances where meeting_id=$1",
      [report.id],
    )
  ).n === 5000,
  "Existing financial history preserved",
);
ok(
  (await one("select count(*)::int n from auth.users")).n === beforeAuth.n &&
    (await one("select count(*)::int n from hco_assignments")).n ===
      beforeAssignments.n,
  "Auth users, passwords and role assignments untouched",
);
ok(
  (await cell("Monatan")).address === "Verified local address",
  "Conflicting local address edit retained",
);
ok(
  (
    await one(
      "select leader_details,version from hco_directory_contacts where cell_id=(select id from hco_cells where name='Ayepe')",
    )
  ).leader_details === "Verified local contact",
  "Blank source contact does not erase local details",
);
ok(
  (
    await one(
      "select team_details from hco_directory_contacts where cell_id=(select id from hco_cells where name='Alakia Homecell')",
    )
  ).team_details === "Verified local team",
  "Conflicting local team details retained",
);
ok(
  summary.warnings.some((w) => w.cell === "Monatan" && w.field === "address"),
  "Preserved local conflicts recorded for review",
);
for (const name of ["Awotan", "Ajibose"])
  ok(
    (
      await one(
        "select area_details from hco_directory_contacts where cell_id=(select id from hco_cells where name=$1)",
        [name],
      )
    ).area_details.length > 0,
    "Merged Area Leader details copied across document group",
  );
ok(
  (
    await one(
      "select leader_details from hco_directory_contacts where cell_id=(select id from hco_cells where name='Gbanda')",
    )
  ).leader_details.includes("0806398088"),
  "Incomplete source phone retained verbatim, never guessed",
);
const audits = (
  await one(
    "select count(*)::int n from hco_audit where action like 'corrected_directory_%'",
  )
).n;
await db.query(
  "update hco_cells set address='Edited after import' where id=$1",
  [original.id],
);
await db.exec(migration);
ok(
  (await cell("Felele")).address === "Edited after import",
  "Rerunning migration preserves post-import edits",
);
ok(
  (
    await one(
      "select count(*)::int n from hco_audit where action like 'corrected_directory_%'",
    )
  ).n === audits,
  "Rerun does not duplicate cells or import audit events",
);
// Existing global Coordinator editing works without an area assignment.
const contact = await one(
  "select * from hco_directory_contacts where cell_id=$1",
  [os.id],
);
await db.query("select hco_directory_write($1,$2)", [
  coord,
  JSON.stringify({ ...contact, leader_details: "Edited by coordinator" }),
]);
ok(
  (
    await one("select version from hco_directory_contacts where cell_id=$1", [
      os.id,
    ])
  ).version ===
    contact.version + 1,
  "Global Coordinator edits directory using optimistic version guard",
);
await assert.rejects(
  db.query("select hco_directory_write($1,$2)", [
    coord,
    JSON.stringify(contact),
  ]),
  /STALE/,
);
ok(true, "Stale directory version rejected");
await assert.rejects(
  db.query("select hco_directory_write($1,$2)", [
    outsider,
    JSON.stringify({ ...contact, version: contact.version + 1 }),
  ]),
  /REVIEW/,
);
ok(true, "Cell Leader cannot edit contact directory");
const latest = await one(
  "select * from hco_directory_contacts where cell_id=$1",
  [os.id],
);
await db.query("select hco_directory_write($1,$2)", [
  al,
  JSON.stringify({ ...latest, team_details: "Reviewed by area leader" }),
]);
ok(true, "Area Leader retains editing permission inside assigned area");
const other = await one(
  "select d.* from hco_directory_contacts d join hco_cells c on c.id=d.cell_id where c.name='Felele'",
);
await assert.rejects(
  db.query("select hco_directory_write($1,$2)", [al, JSON.stringify(other)]),
  /REVIEW/,
);
ok(true, "Area Leader remains blocked outside assigned area");
await db.query(
  "insert into hco_access(user_id,suspended_at) values($1,now())",
  [coord],
);
await assert.rejects(
  db.query("select hco_directory_write($1,$2)", [
    coord,
    JSON.stringify(latest),
  ]),
  /ACCESS/,
);
ok(true, "Suspended Coordinator cannot edit imported contacts");
await db.exec("set role authenticated");
await assert.rejects(db.exec("select * from hco_directory_imports"));
await db.exec("reset role");
ok(true, "Import log remains server-only");
// Prove failed mapping rolls back all preceding import changes.
await db.exec("delete from hco_directory_imports");
await db.query(
  "update hco_cells set name='Renamed live cell' where name='Akala-Akobo'",
);
await db.query("update hco_cells set address=$1 where id=$2", [
  original.address,
  original.id,
]);
await assert.rejects(db.exec(migration), /missing or renamed/);
await db.exec("rollback");
ok(
  (await cell("Felele")).address === original.address,
  "Missing/renamed existing cell aborts and rolls back entire import",
);
ok(
  (await one("select count(*)::int n from hco_directory_imports")).n === 0,
  "Failed import does not mark batch complete",
);
await db.query(
  "update hco_cells set name='Akala-Akobo' where name='Renamed live cell'",
);
await db.query(
  "insert into hco_cells(area_id,name) values($1,'  ALAKIA   HOMECELL  ')",
  [area],
);
await assert.rejects(db.exec(migration), /ambiguous/);
await db.exec("rollback");
ok(true, "Ambiguous normalized cell names abort rather than guess identity");
await db.close();
console.log(JSON.stringify({ checks: count, passed: true }));
