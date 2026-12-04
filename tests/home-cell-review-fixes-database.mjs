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
const m036 = fs.readFileSync(
  root + "/supabase/036_area_reports_photos_directions.sql",
  "utf8",
);
await db.exec(m036);
await db.exec(m036);
ok(true, "036 applies after 035 and reruns");
const m037 = fs.readFileSync(
  root + "/supabase/037_home_cell_review_fixes.sql",
  "utf8",
);
await db.exec(m037);
await db.exec(m037);
ok(true, "037 applies twice after 036");

const uid = (n) => `90000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [admin, coord, alA, alB, clA, clA2, coordAl, suspended] = [
  1, 2, 3, 4, 5, 6, 7, 8,
].map(uid);
for (const u of [admin, coord, alA, alB, clA, clA2, coordAl, suspended])
  await db.query("insert into auth.users(id,email) values($1,$2)", [
    u,
    u + "@example.test",
  ]);
await db.query(`insert into care_staff values($1,'administrator',true)`, [
  admin,
]);
const area = (
  await db.query(`insert into hco_areas(name) values('Bodija') returning id`)
).rows[0].id;
const areaB = (
  await db.query(`insert into hco_areas(name) values('Mokola') returning id`)
).rows[0].id;
const cell = (
  await db.query(
    `insert into hco_cells(area_id,name) values($1,'Bodija North') returning id`,
    [area],
  )
).rows[0].id;
const cell2 = (
  await db.query(
    `insert into hco_cells(area_id,name) values($1,'Bodija Estate') returning id`,
    [area],
  )
).rows[0].id;
await db.query(
  `insert into hco_assignments(user_id,role,area_id,cell_id) values
 ($1,'coordinator',null,null),($2,'area_leader',$7,null),($3,'area_leader',$8,null),($4,'cell_leader',null,$9),($5,'cell_leader',null,$10),
 ($6,'coordinator',null,null),($6,'area_leader',$8,null),($11,'area_leader',$7,null)`,
  [coord, alA, alB, clA, clA2, coordAl, area, areaB, cell, cell2, suspended],
);
await db.query(
  `insert into hco_access(user_id,suspended_at) values($1,now())`,
  [suspended],
);

ok(
  (
    await db.query(
      `select count(*)::int n from information_schema.columns where table_name='hco_cells' and column_name in ('landmark','map_url')`,
    )
  ).rows[0].n === 2,
  "Cells gain landmark and map link",
);

const rep = async (who, action, data) =>
  (
    await db.query("select hco_area_report_write($1,$2,$3) v", [
      who,
      action,
      JSON.stringify(data),
    ])
  ).rows[0].v;
const month = (
  await db.query(
    `select (date_trunc('month',now() at time zone 'Africa/Lagos') - interval '1 month')::date::text m`,
  )
).rows[0].m;
const future = (
  await db.query(
    `select (date_trunc('month',now() at time zone 'Africa/Lagos') + interval '1 month')::date::text m`,
  )
).rows[0].m;

let r = await rep(alA, "save", {
  area_id: area,
  report_month: month,
  notes: { high: "Two visitors joined" },
});
ok(
  r.status === "draft" && r.notes.high === "Two visitors joined",
  "Area Leader saves a draft",
);
await assert.rejects(
  rep(alA, "save", {
    area_id: area,
    report_month: month,
    version: r.version + 5,
    notes: {},
  }),
  /HCO_STALE_REPORT_REFRESH_FIRST/,
);
ok(true, "Stale version rejected");
await assert.rejects(
  rep(alB, "save", {
    area_id: area,
    report_month: month,
    version: r.version,
    notes: {},
  }),
  /HCO_AREA_LEADER_ACCESS_REQUIRED/,
);
ok(true, "Another area's leader cannot write this report");
await assert.rejects(
  rep(clA, "save", {
    area_id: area,
    report_month: month,
    version: r.version,
    notes: {},
  }),
  /HCO_AREA_LEADER_ACCESS_REQUIRED/,
);
ok(true, "Cell Leader cannot write an area report");
await assert.rejects(
  rep(coord, "submit", {
    area_id: area,
    report_month: month,
    version: r.version,
    notes: {},
  }),
  /HCO_AREA_LEADER_ACCESS_REQUIRED/,
);
ok(true, "Coordinator cannot send an area report for the Area Leader");
await assert.rejects(
  rep(alA, "save", { area_id: area, report_month: future, notes: {} }),
  /HCO_INVALID_REPORT_MONTH/,
);
ok(true, "Future months rejected");
await assert.rejects(
  rep(alA, "save", {
    area_id: area,
    report_month: month.slice(0, 8) + "15",
    notes: {},
  }),
  /HCO_INVALID_REPORT_MONTH/,
);
ok(true, "Only first-of-month dates accepted");
await assert.rejects(
  rep(alA, "save", {
    area_id: area,
    report_month: month,
    version: r.version,
    notes: { secret: "x" },
  }),
  /HCO_INVALID_NOTES/,
);
ok(true, "Unknown note fields rejected");
await assert.rejects(
  rep(alA, "save", {
    area_id: area,
    report_month: month,
    version: r.version,
    notes: { high: "x".repeat(3001) },
  }),
  /HCO_INVALID_NOTES/,
);
ok(true, "Overlong notes rejected");
await assert.rejects(
  rep(suspended, "save", {
    area_id: area,
    report_month: month,
    version: r.version,
    notes: {},
  }),
  /HCO_ACCESS_DENIED/,
);
ok(true, "Suspended Area Leader denied");

r = await rep(alA, "submit", {
  area_id: area,
  report_month: month,
  version: r.version,
  notes: { high: "Two visitors joined", prayer: "Jobs" },
});
ok(
  r.status === "submitted" && r.submitted_by === alA,
  "Area Leader sends the report to the Coordinator",
);
await assert.rejects(
  rep(alA, "save", {
    area_id: area,
    report_month: month,
    version: r.version,
    notes: {},
  }),
  /HCO_SUBMITTED_REPORT_IS_LOCKED/,
);
ok(true, "Sent report is locked");
await assert.rejects(
  rep(alA, "approve", {
    area_id: area,
    report_month: month,
    version: r.version,
  }),
  /HCO_REVIEW_ACCESS_REQUIRED/,
);
ok(true, "Area Leader cannot approve");
await assert.rejects(
  rep(coordAl, "approve", { area_id: areaB, report_month: month, version: 1 }),
  /HCO_REPORT_NOT_SUBMITTED/,
);
ok(true, "Nothing to approve before it is sent");
await assert.rejects(
  rep(coord, "correction", {
    area_id: area,
    report_month: month,
    version: r.version,
    reason: "no",
  }),
  /HCO_CORRECTION_REASON_REQUIRED/,
);
ok(true, "Send back needs a reason");
r = await rep(coord, "correction", {
  area_id: area,
  report_month: month,
  version: r.version,
  reason: "Please add Sango's numbers",
});
ok(
  r.status === "correction_requested" && r.review_reason.includes("Sango"),
  "Coordinator sends the report back with a note",
);
r = await rep(alA, "submit", {
  area_id: area,
  report_month: month,
  version: r.version,
  notes: { high: "Fixed", concern: "Sango missed" },
});
ok(
  r.status === "submitted" && r.review_reason === "Please add Sango's numbers",
  "Area Leader fixes and sends again",
);
r = await rep(coord, "approve", {
  area_id: area,
  report_month: month,
  version: r.version,
});
ok(r.status === "approved" && r.reviewed_by === coord, "Coordinator approves");

let b = await rep(coordAl, "submit", {
  area_id: areaB,
  report_month: month,
  notes: { high: "Mokola grew" },
});
await assert.rejects(
  rep(coordAl, "approve", {
    area_id: areaB,
    report_month: month,
    version: b.version,
  }),
  /HCO_CANNOT_REVIEW_OWN_AREA_REPORT/,
);
ok(
  true,
  "A Coordinator who leads the area cannot approve their own area's report",
);
await assert.rejects(
  rep(alB, "approve", {
    area_id: areaB,
    report_month: month,
    version: b.version,
  }),
  /HCO_REVIEW_ACCESS_REQUIRED/,
);
ok(true, "Other Area Leaders cannot approve");
b = await rep(admin, "approve", {
  area_id: areaB,
  report_month: month,
  version: b.version,
});
ok(
  b.status === "approved",
  "Church Admin can approve when the Coordinator leads that area",
);
ok(
  (
    await db.query(
      `select count(*)::int n from hco_audit where action like 'area_report_%'`,
    )
  ).rows[0].n >= 6,
  "Area report changes are in the activity history",
);

// Directions
const dir = async (who, url, landmark = "Behind the market, white gate") =>
  (
    await db.query("select hco_cell_directions_write($1,$2,$3,$4,$5) v", [
      who,
      cell,
      "12 Oluyole Close",
      landmark,
      url,
    ])
  ).rows[0].v;
let d = await dir(alA, "https://maps.app.goo.gl/AbCdEf123");
ok(
  d.landmark.includes("white gate") &&
    d.map_url.startsWith("https://maps.app.goo.gl/"),
  "Area Leader saves address, landmark and map link",
);
await assert.rejects(dir(alB, null), /HCO_REVIEW_ACCESS_REQUIRED/);
ok(true, "Another area's leader cannot change directions");
await assert.rejects(dir(clA, null), /HCO_REVIEW_ACCESS_REQUIRED/);
ok(true, "Cell Leader cannot change directions");
await assert.rejects(
  dir(coord, "https://evil.example/maps"),
  /HCO_INVALID_MAP_LINK/,
);
ok(true, "Only Google Maps links accepted");
await assert.rejects(dir(coord, "javascript:alert(1)"), /HCO_INVALID_MAP_LINK/);
ok(true, "Script links rejected");
d = await dir(coord, "https://www.google.com/maps/place/Ibadan", "");
ok(
  d.landmark === null && d.map_url.includes("google.com/maps"),
  "Coordinator updates directions in any area; empty landmark clears",
);

// Photos
const meet = (
  await db.query("select hco_workspace_write($1,'meeting',$2) v", [
    clA,
    JSON.stringify({
      cell_id: cell,
      meeting_date: new Date(Date.now() - 2 * 86400000)
        .toISOString()
        .slice(0, 10),
    }),
  ])
).rows[0].v;
const pic = (n = 1) =>
  `meetings/${meet.id}/0000000${n}-0000-4000-8000-000000000000.jpg`;
const ph = async (who, action, data) =>
  (
    await db.query("select hco_meeting_photo_write($1,$2,$3) v", [
      who,
      action,
      JSON.stringify(data),
    ])
  ).rows[0].v;
const p1 = await ph(clA, "add", {
  meeting_id: meet.id,
  storage_path: pic(1),
  caption: "Praise time",
});
ok(p1.caption === "Praise time", "Cell Leader adds a meeting photo");
await assert.rejects(
  ph(clA2, "add", { meeting_id: meet.id, storage_path: pic(2) }),
  /HCO_CELL_LEADER_ACCESS_REQUIRED/,
);
ok(true, "Another cell's leader cannot add photos");
await assert.rejects(
  ph(alA, "add", { meeting_id: meet.id, storage_path: pic(2) }),
  /HCO_CELL_LEADER_ACCESS_REQUIRED/,
);
ok(true, "Area Leader views but does not add photos");
await assert.rejects(
  ph(clA, "add", { meeting_id: meet.id, storage_path: "meetings/other/x.jpg" }),
  /HCO_INVALID_PHOTO_PATH/,
);
ok(true, "Photo path must belong to this meeting");
await ph(clA, "add", { meeting_id: meet.id, storage_path: pic(2) });
await ph(clA, "add", { meeting_id: meet.id, storage_path: pic(3) });
await assert.rejects(
  ph(clA, "add", { meeting_id: meet.id, storage_path: pic(4) }),
  /HCO_PHOTO_LIMIT_REACHED/,
);
ok(true, "At most 3 photos per meeting");
const removed = await ph(clA, "remove", { photo_id: p1.id });
ok(
  removed.storage_path === pic(1),
  "Removing a photo returns the file to delete",
);
await db.query(`update hco_meetings set status='submitted' where id=$1`, [
  meet.id,
]);
await assert.rejects(
  ph(clA, "add", { meeting_id: meet.id, storage_path: pic(1) }),
  /HCO_SUBMITTED_REPORT_IS_LOCKED/,
);
ok(true, "Photos lock once the report is sent");

// Returned reports use the same canonical submitting person for photos and attendance.
await db.query(
  "insert into hco_assignments(user_id,role,cell_id) values($1,'cell_leader',$2)",
  [clA2, cell],
);
await db.query(
  "update hco_meetings set status='correction_requested',submitted_by=$1 where id=$2",
  [clA, meet.id],
);
await assert.rejects(
  ph(clA2, "add", { meeting_id: meet.id, storage_path: pic(5) }),
  /HCO_ONLY_SUBMITTING_CELL_LEADER_CAN_REVISE/,
);
ok(true, "Other Cell Leader cannot add returned-report photos");
await assert.rejects(
  ph(clA2, "remove", {
    photo_id: (
      await db.query(
        "select id from hco_meeting_photos where meeting_id=$1 limit 1",
        [meet.id],
      )
    ).rows[0].id,
  }),
  /HCO_ONLY_SUBMITTING_CELL_LEADER_CAN_REVISE/,
);
ok(true, "Other Cell Leader cannot remove returned-report photos");
await assert.rejects(
  ph(admin, "add", { meeting_id: meet.id, storage_path: pic(5) }),
  /HCO_ONLY_SUBMITTING_CELL_LEADER_CAN_REVISE/,
);
ok(true, "Admin cannot bypass returned-report submitting-leader rule");
await ph(clA, "add", { meeting_id: meet.id, storage_path: pic(5) });
ok(true, "Original submitter can add returned-report photo");
const alias = uid(99);
await db.query(
  "insert into auth.users(id,email,raw_app_meta_data) values($1,$2,$3)",
  [
    alias,
    "cell-" + clA + "@home-cell.invalid",
    JSON.stringify({ hco_cell_login_for: clA }),
  ],
);
await db.query(
  "insert into hco_cell_logins(owner_id,leader_user_id) values($1,$2)",
  [clA, alias],
);
await db.query("select hco_cell_login_sync($1)", [alias]);
const photoId = (
  await db.query(
    "select id from hco_meeting_photos where meeting_id=$1 limit 1",
    [meet.id],
  )
).rows[0].id;
await ph(alias, "remove", { photo_id: photoId });
ok(true, "Same person through separate PIN identity can revise own photos");
await db.query(
  "insert into hco_access(user_id,suspended_at) values($1,now())",
  [clA],
);
await assert.rejects(
  ph(alias, "add", { meeting_id: meet.id, storage_path: pic(6) }),
  /HCO_ACCESS_DENIED/,
);
ok(true, "Suspended source cannot write through linked PIN identity");
const create = async (who, id, details) =>
  (
    await db.query("select hco_cell_create($1,$2,$3) v", [
      who,
      id,
      JSON.stringify(details),
    ])
  ).rows[0].v;
const key = uid(70),
  payload = {
    area_id: area,
    name: "Retry test",
    address: "12 Fictional Street",
    landmark: "White gate",
    map_url: "https://maps.app.goo.gl/test",
  };
await assert.rejects(create(clA2, key, payload), /HCO_REVIEW_ACCESS_REQUIRED/);
ok(true, "Cell Leader cannot create cells through new endpoint RPC");
const before = (await db.query("select count(*)::int n from hco_cells")).rows[0]
  .n;
await assert.rejects(
  create(coord, key, { ...payload, map_url: "https://invalid.example/maps" }),
  /HCO_INVALID_MAP_LINK/,
);
ok(
  (await db.query("select count(*)::int n from hco_cells")).rows[0].n ===
    before,
  "Directions failure rolls back cell creation",
);
const first = await create(coord, key, payload),
  retry = await create(coord, key, payload);
ok(
  first.id === retry.id && retry.landmark === "White gate",
  "Repeated request returns same cell with saved directions",
);
ok(
  (await db.query("select count(*)::int n from hco_cells")).rows[0].n ===
    before + 1,
  "Retry does not create a duplicate cell",
);
await assert.rejects(
  create(coord, key, { ...payload, name: "Changed after retry" }),
  /HCO_RETRY_PAYLOAD_MISMATCH/,
);
ok(true, "Ambiguous-success retry cannot change payload");
const audit = (
  await db.query(
    "select count(*)::int n from hco_audit where action in ('workspace_cell','cell_directions') and details->'after'->>'id'=$1",
    [first.id],
  )
).rows[0].n;
ok(
  audit === 2,
  "Exactly one cell and one directions audit event despite retry",
);

await db.exec("set role authenticated");
await assert.rejects(db.exec("select * from hco_area_reports"));
await assert.rejects(db.exec("select * from hco_meeting_photos"));
await assert.rejects(
  db.query("select hco_area_report_write($1,'save','{}')", [alA]),
);
await assert.rejects(
  db.query("select hco_cell_create($1,$2,'{}')", [coord, key]),
);
await assert.rejects(db.exec("select * from hco_cell_create_requests"));
ok(true, "New tables and functions are server-only");
await db.exec("reset role");
await db.close();
console.log(JSON.stringify({ checks: count, passed: true }));
