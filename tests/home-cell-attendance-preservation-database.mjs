import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { registerMembers } from "../src/lib/home-cell/attendance-register.ts";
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


const m039 = fs.readFileSync(root + "/supabase/039_attendance_corrections_history.sql", "utf8");
await db.exec(m039);
await db.exec(m039);
ok(true, "039 applies twice after 037");

const uid = (n) => `91000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [leader, other] = [1, 2].map(uid);
for (const u of [leader, other]) await db.query("insert into auth.users(id,email) values($1,$2)", [u, u + "@example.test"]);
const area = (await db.query(`insert into hco_areas(name) values('Bodija') returning id`)).rows[0].id;
const cell = (await db.query(`insert into hco_cells(area_id,name,meeting_day) values($1,'Bodija North',3) returning id`, [area])).rows[0].id;
const cell2 = (await db.query(`insert into hco_cells(area_id,name,meeting_day) values($1,'Bodija Estate',3) returning id`, [area])).rows[0].id;
await db.query(`insert into hco_assignments(user_id,role,area_id,cell_id) values($1,'cell_leader',null,$2),($3,'cell_leader',null,$4)`, [leader, cell, other, cell2]);
const person = async (name) => (await db.query(`insert into care_members(surname,other_names,status) values($1,'Test','member') returning id`, [name])).rows[0].id;
const [moved, current, never, leftEarly] = [await person("Moved"), await person("Current"), await person("Never"), await person("LeftEarly")];
await db.query(`insert into hco_member_cells(member_id,cell_id) values($1,$2),($3,$2),($4,$2)`, [moved, cell, current, leftEarly]);
const write = async (who, action, data) => (await db.query("select hco_workspace_write($1,$2,$3) v", [who, action, JSON.stringify(data)])).rows[0].v;
const fails = async (fn, code) => { try { await fn(); return false; } catch (e) { return String(e.message).includes(code); } };
const meetingDate = (await db.query(`select ((now() at time zone 'Africa/Lagos')::date - 14)::text d`)).rows[0].d;
let m = await write(leader, "meeting", { cell_id: cell, meeting_date: meetingDate });
const version = async () => (await db.query("select version from hco_meetings where id=$1", [m.id])).rows[0].version;
await write(leader, "attendance", { meeting_id: m.id, version: await version(), rows: [{ member_id: moved, status: "present" }, { member_id: current, status: "present" }] });
ok((await db.query("select count(*)::int n from hco_attendance_changes where meeting_id=$1", [m.id])).rows[0].n === 2, "First register records two new marks in history");

// The member moves to another cell after the meeting.
await db.query(`update hco_member_cells set active=false,left_at=now() where member_id=$1`, [moved]);
await db.query(`insert into hco_member_cells(member_id,cell_id) values($1,$2)`, [moved, cell2]);
await write(leader, "attendance", { meeting_id: m.id, version: await version(), rows: [{ member_id: moved, status: "absent" }, { member_id: current, status: "present" }] });
ok((await db.query("select status from hco_attendance where meeting_id=$1 and member_id=$2", [m.id, moved])).rows[0].status === "absent", "Moved member can be corrected on a meeting held while they belonged to the cell");
const change = (await db.query("select old_status,new_status,changed_by from hco_attendance_changes where meeting_id=$1 and member_id=$2 order by changed_at desc limit 1", [m.id, moved])).rows[0];
ok(change.old_status === "present" && change.new_status === "absent" && change.changed_by === leader, "Correction keeps old status, new status and who changed it");
ok((await db.query("select count(*)::int n from hco_attendance_changes where meeting_id=$1 and member_id=$2", [m.id, current])).rows[0].n === 1, "Unchanged marks add no history noise");

ok(await fails(() => version().then((v) => write(leader, "attendance", { meeting_id: m.id, version: v, rows: [{ member_id: never, status: "present" }] })), "HCO_MEMBER_OUTSIDE_CELL"), "A person who never belonged to the cell is still refused");
await db.query(`update hco_member_cells set active=false,left_at=now()-interval '30 days' where member_id=$1`, [leftEarly]);
ok(await fails(() => version().then((v) => write(leader, "attendance", { meeting_id: m.id, version: v, rows: [{ member_id: leftEarly, status: "present" }] })), "HCO_MEMBER_OUTSIDE_CELL"), "A member who left before the meeting date is still refused");
ok(await fails(() => version().then((v) => write(other, "attendance", { meeting_id: m.id, version: v, rows: [{ member_id: current, status: "absent" }] })), "HCO_CELL_LEADER_ACCESS_REQUIRED"), "Another cell's leader still cannot edit this register");

// Back-entry for members onboarded today on an older meeting still works.
const late = await person("NewToday");
await db.query(`insert into hco_member_cells(member_id,cell_id) values($1,$2)`, [late, cell]);
await write(leader, "attendance", { meeting_id: m.id, version: await version(), rows: [{ member_id: current, status: "present" }, { member_id: late, status: "late" }] });
ok((await db.query("select count(*)::int n from hco_attendance where meeting_id=$1", [m.id])).rows[0].n === 2, "Back-entry for a member onboarded today still works");
ok((await db.query("select relrowsecurity from pg_class where relname='hco_attendance_changes'")).rows[0].relrowsecurity === true, "History table has row-level security");
ok((await db.query("select has_table_privilege('authenticated','public.hco_attendance_changes','select') v")).rows[0].v === false, "History table is closed to browser keys");

const m040 = fs.readFileSync(root + "/supabase/040_attendance_register_preservation.sql", "utf8");
await db.exec(m040); await db.exec(m040);
ok(true, "040 applies twice without losing marks or history");
const after = await person("JoinedAfterMeeting");
await db.query(`insert into hco_member_cells(member_id,cell_id,joined_at,left_at,active) values($1,$2,now()-interval '2 days',now()-interval '1 day',false)`, [after,cell]);
ok(await fails(() => version().then(v => write(leader,"attendance",{meeting_id:m.id,version:v,rows:[{member_id:after,status:"present"}]})),"HCO_MEMBER_OUTSIDE_CELL"), "Former member who joined after meeting cannot receive a new historical mark");
await write(leader,"attendance",{meeting_id:m.id,version:await version(),rows:[{member_id:current,status:"present"},{member_id:late,status:"late"}]});
ok(true,"Current-member back-entry remains compatible");
await db.query(`update hco_member_cells set active=false,left_at=now() where member_id=$1 and cell_id=$2`,[late,cell]);
await write(leader,"attendance",{meeting_id:m.id,version:await version(),rows:[{member_id:current,status:"present"},{member_id:late,status:"present"}]});
ok((await db.query("select status from hco_attendance where meeting_id=$1 and member_id=$2",[m.id,late])).rows[0].status === "present","Existing mark remains correctable after transfer despite late imported joining date");
const historical = await person("Historical");
await db.query(`insert into hco_member_cells(member_id,cell_id,joined_at,left_at,active) values($1,$2,now()-interval '40 days',now()-interval '1 day',false)`,[historical,cell]);
await write(leader,"attendance",{meeting_id:m.id,version:await version(),rows:[{member_id:current,status:"present"},{member_id:late,status:"present"},{member_id:historical,status:"late"}]});
ok(true,"Former member who belonged on meeting date can receive a historical mark");
ok(await fails(() => version().then(v=>write(other,"attendance",{meeting_id:m.id,version:v,rows:[{member_id:current,status:"absent"}]})),"HCO_CELL_LEADER_ACCESS_REQUIRED"),"040 still rejects another cell leader");
const saved = (await db.query("select * from hco_attendance where meeting_id=$1",[m.id])).rows;
const activeMemberships = (await db.query("select * from hco_member_cells where cell_id=$1 and active",[cell])).rows.map(r=>({...r,care_members:null}));
const roster = registerMembers(activeMemberships,saved,cell,m.id);
const payload = roster.map(r=>({member_id:r.member_id,status:r.member_id===current?"absent":saved.find(a=>a.member_id===r.member_id).status}));
await write(leader,"attendance",{meeting_id:m.id,version:await version(),rows:payload});
ok((await db.query("select count(*)::int n from hco_attendance where meeting_id=$1",[m.id])).rows[0].n===3,"Saving the real editor roster preserves both former members");
ok((await db.query("select status from hco_attendance where meeting_id=$1 and member_id=$2",[m.id,late])).rows[0].status==="present","Former member retains their existing mark after another member is edited");
const auditBefore=(await db.query("select count(*)::int n from hco_attendance_changes where meeting_id=$1",[m.id])).rows[0].n;
await write(leader,"attendance",{meeting_id:m.id,version:await version(),rows:payload});
ok((await db.query("select count(*)::int n from hco_attendance_changes where meeting_id=$1",[m.id])).rows[0].n===auditBefore,"Repeated unchanged save does not add audit noise");
ok(await fails(()=>write(leader,"attendance",{meeting_id:m.id,version:0,rows:payload}),"HCO_STALE_REPORT_REFRESH_FIRST"),"Stale corrections cannot overwrite a newer register");
console.log(`${count} attendance correction and preservation checks passed`);
await db.close();
