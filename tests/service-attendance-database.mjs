import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite();
const q = async (s, a = []) => (await db.query(s, a)).rows;
const id = (n) => "70000000-0000-4000-8000-" + String(n).padStart(12, "0");
let count = 0;
const ok = (v, label) => {
  assert(v, label);
  console.log("PASS SERVICE", ++count, label);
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

 for(const f of ["044_care_journeys_teams.sql","045_service_attendance.sql"]) await db.exec(await readFile("supabase/"+f,"utf8"));
 await db.exec(await readFile("supabase/045_service_attendance.sql","utf8"));
 ok(true,'migrations 044-045 apply (045 twice)');
 const reg=async(k,d)=>(await q("select care_private.hco_service_regular($1,$2::date) v",[k,d]))[0].v;
 ok(await reg('leadership_training','2026-12-19') && !(await reg('leadership_training','2026-12-12')) && !(await reg('leadership_training','2026-12-26')) && await reg('leadership_training','2026-11-21'),'third Saturday: 19 Dec, 21 Nov; not 12 or 26 Dec');
 ok(await reg('cell_evangelism','2026-11-29') && !(await reg('cell_evangelism','2026-12-27')) && !(await reg('cell_evangelism','2026-11-22')),'fifth Sunday: 29 Nov 2026; December 2026 has none');
 ok(await reg('tuesday','2026-12-08') && !(await reg('tuesday','2026-12-10')) && await reg('thursday','2026-12-10') && !(await reg('thursday','2026-12-08')),'Tuesday and Thursday are separate');
 ok(!(await reg('door_to_door','2026-12-05')),'door-to-door has no automatic date');
 // People: cell leader 30 for Cell One; area leader 31; coordinator 32; other cell leader 33.
 await q("insert into auth.users(id) values($1),($2),($3),($4)",[id(30),id(31),id(32),id(33)]);
 await q("insert into hco_assignments(user_id,role,cell_id) values($1,'cell_leader',$2)",[id(30),id(801)]);
 await q("insert into hco_assignments(user_id,role,area_id) values($1,'area_leader',$2)",[id(31),id(800)]);
 await q("insert into hco_assignments(user_id,role) values($1,'coordinator')",[id(32)]);
 await q("insert into hco_assignments(user_id,role,cell_id) values($1,'cell_leader',$2)",[id(33),id(802)]);
 await q("insert into hco_member_cells(member_id,cell_id) values($1,$3),($2,$3)",[id(14),id(15),id(801)]);
 const lagos=(dt)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos'}).format(dt);
 const back=(dow,extra=0)=>{const t=new Date(lagos(new Date())+'T12:00:00Z');let n=(t.getUTCDay()-dow+7)%7+extra*7;t.setUTCDate(t.getUTCDate()-n);return t.toISOString().slice(0,10);};
 const sun=back(0),tue=back(2),thu=back(4),oldSun=back(0,10);
 const write=async(a,d)=>(await q("select hco_service_write($1,$2::jsonb) v",[id(a),JSON.stringify(d)]))[0].v;
 const read=async(a,cell=id(801),from=back(0,12),to=lagos(new Date()))=>(await q("select hco_service_read($1,$2,$3,$4) v",[id(a),cell,from,to]))[0].v;
 let r=await read(30);
 ok(r.access==="cell" && [14,15].every(n=>r.members.some(m=>m.id===id(n))) && r.dates.some(x=>x.kind==='sunday'&&x.date===sun) && r.dates.some(x=>x.kind==='tuesday'&&x.date===tue),'leader sees own members and valid dates');
 await assert.rejects(read(33),/ACCESS_DENIED/);
 // Sunday + Tuesday + Thursday saved separately; one mark left unrecorded.
 const s1=await write(30,{cell_id:id(801),kind:'sunday',date:sun,version:0,marks:{[id(14)]:'present'}});
 await write(30,{cell_id:id(801),kind:'tuesday',date:tue,version:0,marks:{[id(14)]:'absent',[id(15)]:'present'}});
 await write(30,{cell_id:id(801),kind:'thursday',date:thu,version:0,marks:{[id(15)]:'present'}});
 r=await read(30);
 const sess=k=>r.sessions.find(x=>x.kind===k);
 ok(r.sessions.length===3 && sess('tuesday').marks[id(15)]==='present' && sess('thursday').marks[id(14)]===undefined,'Tuesday and Thursday kept apart; no mark stays Not recorded');
 ok(sess('sunday').marks[id(15)]===undefined,'unmarked member is not counted absent');
 await assert.rejects(write(30,{cell_id:id(801),kind:'sunday',date:sun,version:0,marks:{}}),/STALE/);
 await assert.rejects(write(30,{cell_id:id(801),kind:'tuesday',date:sun,version:0,marks:{}}),/NOT_SCHEDULED/);
 await assert.rejects(write(30,{cell_id:id(801),kind:'sunday',date:'2099-01-04',version:0}),/FUTURE/);
 await assert.rejects(write(30,{cell_id:id(801),kind:'sunday',date:sun,version:s1.version,marks:{[id(14)]:'late'}}),/MARK_INVALID/);
 await assert.rejects(write(30,{cell_id:id(801),kind:'sunday',date:sun,version:s1.version,marks:{[id(10)]:'present'}}),/NOT_A_MEMBER_THEN/);
 await assert.rejects(write(33,{cell_id:id(801),kind:'sunday',date:sun,version:s1.version,marks:{}}),/ACCESS_DENIED/);
 // Several activities on the same date: if this Sunday is a 5th Sunday the evangelism session also saves; otherwise use 29 Nov 2026 via coordinator override.
 await q("select hco_service_dates_write($1,$2::jsonb)",[id(32),JSON.stringify({action:'add',kind:'cell_evangelism',date:sun,note:'Fixture extra evangelism'})]);
 const ev=await write(30,{cell_id:id(801),kind:'cell_evangelism',date:sun,version:0,marks:{[id(14)]:'present'}});
 ok(ev.kind==='cell_evangelism' && (await read(30)).sessions.filter(x=>x.date===sun).length===2,'two activities on the same date');
 // Door-to-door needs a coordinator date.
 await assert.rejects(write(30,{cell_id:id(801),kind:'door_to_door',date:sun,version:0}),/NOT_SCHEDULED/);
 await assert.rejects(q("select hco_service_dates_write($1,$2::jsonb)",[id(30),JSON.stringify({action:'add',kind:'door_to_door',date:sun})]),/COORDINATOR_OR_ADMIN/);
 await q("select hco_service_dates_write($1,$2::jsonb)",[id(32),JSON.stringify({action:'add',kind:'door_to_door',date:sun})]);
 await write(30,{cell_id:id(801),kind:'door_to_door',date:sun,version:0,marks:{[id(15)]:'present'}});
 ok(true,'door-to-door saved on the coordinator date');
 // Cancelled session kept, marks retained.
 const t=(await read(30)).sessions.find(x=>x.kind==='thursday');
 await write(30,{cell_id:id(801),kind:'thursday',date:thu,version:t.version,status:'cancelled',marks:{}});
 r=await read(30);
 ok(sess('thursday').status==='cancelled' && sess('thursday').marks[id(15)]==='present','cancelled session kept with its marks');
 // Correction history and clearing a mark back to Not recorded.
 const sv=sess('sunday');
 await write(30,{cell_id:id(801),kind:'sunday',date:sun,version:sv.version,marks:{[id(14)]:null,[id(15)]:'absent'}});
 await db.exec('reset role');
 const ch=await q("select member_id::text m,before,after,actor::text a from hco_service_changes where session_id=$1 and field='mark' order by created_at",[s1.id]);
 ok(ch.length===3 && ch[1].before==='present' && ch[1].after===null && ch[2].after==='absent' && ch.every(c=>c.a===id(30)),'old and new values, actor kept; cleared mark back to Not recorded');
 // Transfer: marks stay, member listed, existing marks correctable.
 await q("update hco_member_cells set active=false,left_at=now() where member_id=$1 and cell_id=$2",[id(15),id(801)]);
 r=await read(30);
 ok(r.members.some(m=>m.id===id(15)&&m.current===false) && sess('tuesday').marks[id(15)]==='present','transferred member kept on past sessions');
 const tu=sess('tuesday');
 await write(30,{cell_id:id(801),kind:'tuesday',date:tue,version:tu.version,marks:{[id(15)]:'absent'}});
 ok(true,'existing mark of a transferred member can still be corrected');
 // Old sessions: cell leader refused after 8 weeks; area leader needs a reason.
 await assert.rejects(write(30,{cell_id:id(801),kind:'sunday',date:oldSun,version:0}),/TOO_OLD/);
 await assert.rejects(write(31,{cell_id:id(801),kind:'sunday',date:oldSun,version:0,marks:{[id(14)]:'present'}}),/REASON_REQUIRED/);
 await write(31,{cell_id:id(801),kind:'sunday',date:oldSun,version:0,marks:{[id(14)]:'present'},reason:'Paper register found'});
 ok(true,'area leader records an old session with a reason');
 // Suspended leader refused.
 await q("insert into hco_access(user_id,suspended_at) values($1,now()) on conflict(user_id) do update set suspended_at=now()",[id(30)]);
 await assert.rejects(read(30),/ACCESS_DENIED/);
 // Cancel a date that has marks is refused.
 await assert.rejects(q("select hco_service_dates_write($1,$2::jsonb)",[id(32),JSON.stringify({action:'cancel',kind:'sunday',date:sun})]),/HAS_RECORDS/);
 // Follow Through summary (Friend 2 assigned? use coordinator 1)
 await as(1);
 const sm=(await q("select care_member_service_summary($1) v",[id(14)]))[0].v;
 ok(sm.kinds.sunday && sm.kinds.cell_evangelism.came===1 && !sm.kinds.thursday,'person summary per service kind (cancelled excluded)');
 await db.exec('reset role');await db.exec('set role authenticated');
 await assert.rejects(q("select * from hco_service_attendance"),/permission denied/);
 await assert.rejects(q("select hco_service_write($1,'{}'::jsonb)",[id(32)]),/permission denied/);
 await db.exec('reset role');
 ok(true,'browser roles cannot read or write service attendance directly');
 // 046 report
 await db.exec(await readFile("supabase/046_attendance_reports.sql","utf8"));await db.exec(await readFile("supabase/046_attendance_reports.sql","utf8"));
 await q("update hco_access set suspended_at=null where user_id=$1",[id(30)]);
 const mt=(await q("insert into hco_meetings(cell_id,meeting_date,status) values($1,$2,'submitted') returning id",[id(801),sun]))[0].id;
 await q("insert into hco_attendance(meeting_id,member_id,status) values($1,$2,'late'),($1,$3,'absent')",[mt,id(14),id(16)]);
 await q("insert into hco_meetings(cell_id,meeting_date,status) values($1,$2,'no_meeting')",[id(801),back(0,1)]);
 const rep=async(a,o={})=>(await q("select hco_attendance_report($1,$2,$3,$4,$5,$6,$7) v",[id(a),back(0,12),lagos(new Date()),o.area||null,o.cell||null,o.kinds||null,o.member||null]))[0].v;
 let R=await rep(32);
 ok(R.scope==='all' && R.cells.some(c=>c.id===id(802)) && R.sessions.some(x=>x.kind==='home_cell'&&x.status==='held') && R.sessions.some(x=>x.kind==='home_cell'&&x.status==='not_held'),'coordinator report: all cells, meetings and no-meeting weeks');
 ok(R.marks.some(m=>m[0]===mt&&m[1]===id(14)&&m[2]==='present'),'old late mark reported as came');
 ok(R.sessions.some(x=>x.kind==='thursday'&&x.status==='not_held'),'cancelled service reported as not held');
 R=await rep(31);
 ok(R.scope==='limited' && R.cells.every(c=>c.area_id===id(800)) && !R.cells.some(c=>c.id===id(811)),'area leader limited to their area');
 R=await rep(30);
 ok(R.cells.length===1 && R.cells[0].id===id(801),'cell leader limited to own cell');
 await assert.rejects(rep(30,{cell:id(802)}),/ACCESS_DENIED/);
 R=await rep(32,{kinds:['sunday'],member:id(14)});
 ok(R.sessions.every(x=>x.kind==='sunday') && R.marks.every(m=>m[1]===id(14)),'filters by service and person');
 await assert.rejects(rep(32,{kinds:['late_night']}),/KIND_INVALID/);
 await db.exec('set role authenticated');
 await assert.rejects(q("select hco_attendance_report($1,$2,$3)",[id(32),sun,sun]),/permission denied/);
 await db.exec('reset role');
 ok(true,'report closed to browser roles');
}finally{await db.close();}
