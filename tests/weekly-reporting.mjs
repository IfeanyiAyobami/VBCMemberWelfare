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

for(const name of ["040_attendance_register_preservation","052_home_cell_report_reminders","053_weekly_reporting"]){
 const sql=fs.readFileSync(root+"/supabase/"+name+".sql","utf8").replaceAll("clock_timestamp()", "timestamptz '2026-12-26 12:00:00+01'").replaceAll("now()", "timestamptz '2026-12-26 12:00:00+01'");
 await db.exec(sql);await db.exec(sql);
}
const [al,coord,outsider,reviewer]=[3,4,5,6].map(uid);
for(const id of [al,coord,outsider,reviewer]) await db.query("insert into auth.users(id) values($1)",[id]);
const away=(await db.query("insert into hco_areas(name) values('Other') returning id")).rows[0].id;
await db.query("insert into hco_assignments(user_id,role,area_id) values($1,'area_leader',$2),($3,'coordinator',null),($4,'area_leader',$5),($6,'area_leader',$2)",[al,area,coord,outsider,away,reviewer]);
const date="2026-11-22";
const info={cell_id:cell,meeting_date:date},help={assist_reason:"Leader has no internet"};
ok(await fails(()=>write(outsider,"meeting",{...info,...help}),"ACCESS_REQUIRED"),"Other area blocked");
ok(await fails(()=>write(al,"meeting",info),"ASSIST_REASON"),"Reason required");
ok(await fails(()=>write(coord,"meeting",{...info,...help}),"ACCESS_REQUIRED"),"Coordinator cannot impersonate");
const meet=await write(al,"meeting",{...info,...help});
await write(al,"attendance",{...help,meeting_id:meet.id,version:meet.version,rows:[{member_id:current,status:"present"}]});
const version=async()=> (await db.query("select version from hco_meetings where id=$1",[meet.id])).rows[0].version;
const send={...help,meeting_id:meet.id,version:await version()};
ok(await fails(()=>write(al,"submit",send),"WINDOW_CLOSED"),"Closed week");
const reopen={...info,reason:"Late paper report"};
ok(await fails(()=>write(al,"reopen_week",reopen),"COORDINATOR_REQUIRED"),"Only coordinator");
const opened=await write(coord,"reopen_week",reopen);
ok(opened.expires_at===(await write(coord,"reopen_week",reopen)).expires_at,"Repeat does not extend");
ok(await fails(()=>write(other,"no_meeting",{...info,cell_id:cell2}),"WINDOW_CLOSED"),"Other cell locked");
ok((await write(al,"submit",send)).submitted_by===al,"Assisted submitter kept");
const check={meeting_id:meet.id,version:await version()};
ok(await fails(()=>write(al,"approve",check),"CANNOT_REVIEW"),"Self approval blocked");
ok((await write(reviewer,"approve",check)).status==="approved","Independent approval");
ok((await db.query("select count(*)::int n from hco_audit where action='workspace_submit' and details->>'reason'='Leader has no internet'")).rows[0].n===1,"Reason audited");
ok(!(await db.query("select * from hco_claim_report_reminders()")).rows.length,"Automation starts off");
// Freeze the database clock in this disposable test only.
const fixed=async(day,hour)=>{
 const clock="timestamptz '2026-12-"+day+" "+hour+":05:00+01'";
 for(const name of ["052_home_cell_report_reminders","053_weekly_reporting"]){
   await db.exec(fs.readFileSync(root+"/supabase/"+name+".sql","utf8").replaceAll("clock_timestamp()",clock).replaceAll("now()",clock));
 }
};
await db.query("update hco_cells set created_at='2026-01-01'");
await db.query("insert into care_private.report_subscribers(user_id,phone,consent_note,enabled) values($1,'+2348000000001','fixture',true),($2,'+2348000000002','fixture',true),($3,'+2348000000003','fixture',true)",[leader,other,al]);
await db.query("update care_private.report_switch set live=true");
const claim=async()=> (await db.query("select * from hco_claim_report_reminders()")).rows;
await fixed(13,19);
const first=await claim();
ok(first.length===2 && first.every(x=>x.slot===0),"Sunday cell recipients");
ok(!(await claim()).length,"Same slot cannot be claimed twice");
await fixed(15,17);
await write(leader,"no_meeting",{cell_id:cell,meeting_date:"2026-12-13"});
const second=await claim();
ok(second.length===1 && second[0].recipient===other,"Tuesday excludes No meeting");
await fixed(16,8);
const escalated=await claim();
ok(escalated.length===1 && escalated[0].recipient===al && escalated[0].outstanding===1,"Wednesday area summary");
const missed={cell_id:cell2,meeting_date:"2026-12-13"};
ok(await fails(()=>write(other,"no_meeting",missed),"WINDOW_CLOSED"),"Wednesday locked");
await write(coord,"reopen_week",{...missed,reason:"No network on Sunday"});
await fixed(17,9);
ok(await fails(()=>write(other,"no_meeting",missed),"WINDOW_CLOSED"),"Extension expired");
await db.close();
