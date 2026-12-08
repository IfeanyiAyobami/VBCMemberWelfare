import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite();
const q = async (s, a = []) => (await db.query(s, a)).rows;
const id = (n) => "70000000-0000-4000-8000-" + String(n).padStart(12, "0");
let count = 0;
const ok = (v, label) => {
  assert(v, label);
  console.log("PASS NOTICE", ++count, label);
};
const denied = async (fn, code) => assert.rejects(fn, (e) => e.code === code);
const as = async (n) => {
  await db.exec("reset role");
  await q(
    "select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role','authenticated',false)",
    [id(n)],
  );
  await db.exec("set role authenticated");
};
let request = 1000;
const write = async (action, data, req = id(++request)) =>
  (
    await q("select public.care_journey_write($1,$2::jsonb,$3) result", [
      action,
      JSON.stringify(data),
      req,
    ])
  )[0].result;
const read = async (member = null) =>
  (await q("select public.care_journey_read($1) result", [member]))[0].result;
const data = async (member, extra = {}) => ({
  memberId: id(member),
  version: (await read(id(member))).detail.person.version,
  ...extra,
});
try {
  await db.exec(
    `create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,phone text);create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),created_at timestamptz default now());create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;grant usage on schema auth to anon,authenticated,service_role;grant execute on all functions in schema auth to anon,authenticated,service_role;`,
  );
  for (const file of [
    "tests/fixtures/001_care_schema.sql",
    "tests/fixtures/002_care_functions.sql",
    "supabase/004_care_controls.sql",
    "supabase/005_guest_review.sql",
    "supabase/006_wordpress_gateway.sql",
    "supabase/007_followup_management.sql",
    "supabase/008_default_communication_preferences.sql",
    "supabase/009_home_cell_office.sql",
    "tests/fixtures/010_home_cell_directory.sql",
    "supabase/011_home_cell_workflows.sql",
    "supabase/012_home_cell_leader_directory.sql",
    "supabase/013_home_cell_phone_usernames.sql",
    "supabase/014_home_cell_member_onboarding.sql",
    "supabase/015_home_cell_rate_limits.sql",
    "supabase/016_home_cell_password_recovery.sql",
  ])
    await db.exec((await readFile(file, "utf8")).replace("CREATE EXTENSION IF NOT EXISTS pgcrypto;", ""));
  for (const [n, role] of [
    [1, "administrator"],
    [2, "followup_worker"],
    [3, "followup_worker"],
    [4, "editor"],
    [5, "viewer"],
  ]) {
    await q("insert into auth.users(id) values($1)", [id(n)]);
    await q(
      "insert into care_staff(user_id,display_name,role) values($1,$2,$3)",
      [id(n), "Fictional staff " + n, role],
    );
  }
  for (const [n, status] of [
    [10, "visitor"],
    [11, "visitor"],
    [12, "member"],
    [13, "member"],
  ]) {
    await q(
      "insert into care_members(id,surname,other_names,status) values($1,$2,$3,$4)",
      [id(n), "Fixture", "Person " + n, status],
    );
    await q(
      "insert into care_preferences(member_id) values($1) on conflict do nothing",
      [id(n)],
    );
  }
  await q(
    "insert into care_guest_submissions(id,submission_key,member_id,surname,other_names,visit_date,phone,review_status) values($1,$2,$3,'Fixture','Original Guest','2026-08-30','+2348015550190','accepted')",
    [id(500), id(501), id(10)],
  );

 await db.exec("alter table auth.users add column email text,add column raw_app_meta_data jsonb default '{}'::jsonb");
 for(const file of ["017_visitor_journey.sql","018_member_care_integration.sql","019_journey_reporting.sql","020_whatsapp_dual_sending.sql","021_journey_queue_filters.sql","022_friend_direct_registration.sql","023_saved_programmes.sql","024_follow_through_registers.sql","025_historical_guests.sql","026_celebration_greetings.sql","027_friend_pin_accounts.sql","028_follow_through_scope_and_dates.sql","029_friend_assignment_without_reason.sql","030_home_cell_leader_pins.sql","031_cfc_leader_dashboard.sql"]) await db.exec(await readFile("supabase/"+file,"utf8"));

 await db.exec(await readFile("supabase/032_cfc_team_certificates_baptism.sql","utf8"));

 // Bring the fixture up to the real order: 033-042 (042 last, as deployed).
 for(const f of ["033_leader_app.sql","034_global_home_cell_coordinators.sql","035_separate_home_cell_logins.sql","036_area_reports_photos_directions.sql","037_home_cell_review_fixes.sql","038_corrected_home_cell_directory.sql","039_attendance_corrections_history.sql","040_attendance_register_preservation.sql","041_leader_pin_self_service.sql","042_join_home_cell_cfc.sql"]) await db.exec(await readFile("supabase/"+f,"utf8"));
 await db.exec('reset role');
 // 042 era: member 13 (legacy) placed nowhere; member 11 already in Cell Two; one 042-era joining exists.
 await q("insert into care_journey_roles(user_id,capability,granted_by) values($1,'coordinator',$1) on conflict do nothing",[id(1)]);
 await q("insert into hco_areas(id,name) values($1,'Fixture Area'),($2,'Other Area')",[id(800),id(810)]);
 await q("insert into hco_cells(id,area_id,name) values($1,$3,'Cell One'),($2,$3,'Cell Two'),($4,$5,'Far Cell')",[id(801),id(802),id(800),id(811),id(810)]);
 const visit=n=>q("insert into care_journey_attendance(member_id,service_date,service_key,service_type,source,evidence,verification,recorded_by) values($1,'2026-08-30','sun-0830','Sunday service','church_staff','Fixture visit','independently_confirmed',$2)",[id(n),id(1)]);
 for(const n of [14,15,16,17]){await q("insert into care_members(id,surname,other_names,status,residential_address) values($1,'Fixture',$2,'visitor',$3)",[id(n),'Person '+n,n===15?null:'12 Fixture Street, Bodija']);await q("insert into care_journeys(member_id) values($1) on conflict do nothing",[id(n)]);await q("insert into care_preferences(member_id) values($1) on conflict do nothing",[id(n)]);}
 for(const n of [10,11,14,15,16,17]) await visit(n);
 await q("update care_members set residential_address='3 Fixture Close' where id in($1,$2)",[id(10),id(11)]);
 await q("insert into hco_member_cells(member_id,cell_id) values($1,$2)",[id(11),id(802)]);
 const join=async(member,extra={},req=id(++request))=>(await q("select public.care_journey_join($1::jsonb,$2) r",[JSON.stringify({...(await data(member)),date:'2026-09-06',note:'Joined at the membership class',...extra}),req]))[0].r;
 await as(1);
 await join(16,{cellId:id(801)}); // joined under 042: placed directly, derived CFC waiting
 await db.exec('reset role');
 const m043=await readFile("supabase/043_joining_home_cell_queue.sql","utf8");
 await db.exec(m043);await db.exec(m043);
 ok(true,'migration 043 applies over 042 twice');

 for(const f of ["044_care_journeys_teams.sql","045_service_attendance.sql","046_attendance_reports.sql","047_cell_ledger.sql","048_assignment_notices.sql","049_care_import.sql"]) await db.exec(await readFile("supabase/"+f,"utf8"));
 await db.exec(await readFile("supabase/048_assignment_notices.sql","utf8"));
 ok(true,'migrations 044-048 apply (048 twice)');
 await db.exec("alter table auth.users add column if not exists raw_user_meta_data jsonb default '{}'::jsonb");
 await q("insert into auth.users(id,phone,raw_user_meta_data,raw_app_meta_data) values($1,'2348035550030','{\"full_name\":\"Fixture Cell Leader\"}','{}'),($2,null,'{\"full_name\":\"Fixture Area Leader\"}','{\"hco_phone_username\":\"+2348035550031\"}'),($3,null,'{}','{}'),($4,null,'{}','{}'),($5,null,'{}','{}')",[id(30),id(31),id(32),id(33),id(34)]);
 await q("insert into hco_assignments(user_id,role,cell_id) values($1,'cell_leader',$2)",[id(30),id(801)]);
 await q("insert into hco_assignments(user_id,role,area_id) values($1,'area_leader',$2)",[id(31),id(800)]);
 await q("insert into hco_assignments(user_id,role) values($1,'coordinator')",[id(32)]);
 await q("insert into hco_assignments(user_id,role,cell_id) values($1,'cell_leader',$2)",[id(33),id(811)]);
 await q("insert into hco_assignments(user_id,role,area_id) values($1,'area_leader',$2)",[id(34),id(810)]);
 await q("update care_members set residential_address='3 Fixture Close', phone='+2348015550110' where id=$1",[id(10)]);
 await q("update care_preferences set contact_consent=true where member_id=$1",[id(10)]);
 await as(1);
 await join(10);
 await join(14);
 await db.exec('reset role');
 const item=async(n)=>(await q("select id,version from hco_assignment_queue where member_id=$1",[id(n)]))[0];
 const decide=async(i,cell)=>(await q("select hco_assignment_decide($1,$2,'assign',$3,$4,null) v",[id(32),i.id,i.version,cell]))[0].v;
 const i10=await item(10);
 await decide(i10,id(801));
 let rows=await q("select role,recipient_user::text u,status from hco_assignment_notices where queue_id=$1 order by role",[i10.id]);
 ok(rows.length===2 && rows.some(r=>r.role==='cell_leader'&&r.u===id(30)) && rows.some(r=>r.role==='area_leader'&&r.u===id(31)),'placement creates one notice for the Cell Leader and one for the Area Leader');
 ok(!rows.some(r=>r.u===id(33)||r.u===id(34)),'leaders of other cells and areas get nothing');
 await decide(i10,id(801));
 ok((await q("select count(*)::int n from hco_assignment_notices where queue_id=$1",[i10.id]))[0].n===2,'retried placement adds no duplicate notices');
 const read=async(s='to_send')=>(await q("select hco_notices_read($1,$2) v",[id(32),s]))[0].v;
 let list=await read();
 const cl=list.find(n=>n.role==='cell_leader');
 ok(cl.recipient==='Fixture Cell Leader' && cl.recipient_phone==='+2348035550030' && cl.member_phone==='+2348015550110' && cl.address==='3 Fixture Close' && cl.still_leader===true,'notice has recipient phone and only care details');
 ok(list.find(n=>n.role==='area_leader').recipient_phone==='+2348035550031','phone-username leaders reachable');
 await assert.rejects(q("select hco_notices_read($1,'to_send')",[id(30)]),/COORDINATOR_OR_ADMIN/);
 // Revoked leader shown, not messageable
 await q("update hco_assignments set active=false where user_id=$1",[id(31)]);
 list=await read();
 ok(list.find(n=>n.role==='area_leader').still_leader===false,'removed Area Leader marked "no longer a leader"');
 // Mark sent / skip
 const sent=(await q("select hco_notice_mark($1,$2,'sent_manually') v",[id(32),cl.id]))[0].v;
 ok(sent.status==='sent_manually','marked sent by hand');
 ok((await q("select hco_notice_mark($1,$2,'sent_manually') v",[id(32),cl.id]))[0].v.replayed===true,'mark retry harmless');
 const al=list.find(n=>n.role==='area_leader');
 await assert.rejects(q("select hco_notice_mark($1,$2,'skipped','')",[id(32),al.id]),/REASON_REQUIRED/);
 await q("select hco_notice_mark($1,$2,'skipped','No longer area leader')",[id(32),al.id]);
 ok((await read()).length===0 && (await read('done')).length===2,'done notices kept in history');
 // A failure creating notices never undoes the placement.
 await q("create function pg_temp.boom() returns trigger language plpgsql as $$begin raise exception 'boom';end$$");
 await q("create trigger notice_boom before insert on hco_assignment_notices for each row execute function pg_temp.boom()");
 const i14=await item(14);
 const r14=await decide(i14,id(801));
 ok(r14.status==='assigned' && (await q("select count(*)::int n from hco_member_cells where member_id=$1 and active",[id(14)]))[0].n===1,'placement saved even though notices failed');
 ok((await q("select count(*)::int n from hco_audit where action='assignment_notice_failed'"))[0].n===1,'failure recorded in Activity history');
 await db.exec('set role authenticated');
 await assert.rejects(q("select * from hco_assignment_notices"),/permission denied/);
 await db.exec('reset role');
 ok(true,'notices closed to browser roles');
 const pre=await q(await readFile("docs/v4.17/PREFLIGHT.sql","utf8"));
 ok(pre.slice(0,-1).every(r=>r.applied==='yes'),'preflight: 039-049 all applied in order');
}finally{await db.close();}
