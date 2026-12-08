import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite();
const q = async (s, a = []) => (await db.query(s, a)).rows;
const id = (n) => "70000000-0000-4000-8000-" + String(n).padStart(12, "0");
let count = 0;
const ok = (v, label) => {
  assert(v, label);
  console.log("PASS QUEUE", ++count, label);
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
 ok((await q("select source from care_cfc_waitlist where member_id=$1",[id(16)]))[0]?.source==='backfill','042 waiting person kept on the list');
 ok((await q("select count(*)::int n from hco_member_cells where member_id=$1 and active",[id(16)]))[0].n===1,'042 placement untouched');
 ok((await q("select count(*)::int n from hco_assignment_queue"))[0].n===0,'no queue items invented for old joinings');

 // Joining through the wrapper ignores a chosen cell and queues the person.
 await as(1);
 const req=id(++request);
 const r1=await join(10,{cellId:id(801)},req);
 ok(r1.saved && r1.homeCell==='queued' && r1.cfc==='waiting','joining queues for coordinator and CFC');
 await db.exec('reset role');
 ok((await q("select count(*)::int n from hco_member_cells where member_id=$1",[id(10)]))[0].n===0,'system never chooses a cell');
 let qi=await q("select * from hco_assignment_queue where member_id=$1",[id(10)]);
 ok(qi.length===1 && qi[0].status==='awaiting' && qi[0].source==='official_joining' && qi[0].joined_on!==null,'one awaiting queue item');
 ok((await q("select source from care_cfc_waitlist where member_id=$1",[id(10)]))[0].source==='official_joining','CFC waiting entry from joining');
 ok((await q("select status from care_members where id=$1",[id(10)]))[0].status==='member','existing joining rules still applied');
 // Identical retry: stored answer, no second queue item.
 await as(1);
 await q("select public.care_journey_join($1::jsonb,$2)",[JSON.stringify({memberId:id(10),version:1,date:'2026-09-06',note:'Joined at the membership class',cellId:id(802)}),req]).catch(()=>{});
 await db.exec('reset role');
 ok((await q("select count(*)::int n from hco_assignment_queue where member_id=$1",[id(10)]))[0].n===1 && (await q("select count(*)::int n from hco_member_cells where member_id=$1",[id(10)]))[0].n===0,'retry with a different cell changes nothing');

 // Joining through the plain journey write (old route) is queued too.
 await as(1);
 const d14=await data(14);
 await q("select public.care_journey_write('join',$1::jsonb,$2)",[JSON.stringify({...d14,date:'2026-09-06',note:'Joined at the membership class'}),id(++request)]);
 await join(15);
 const r11=await join(11);
 ok(r11.homeCell==='existing' && r11.keptCell==='Cell Two','existing cell reported, kept');
 await db.exec('reset role');
 ok((await q("select count(*)::int n from hco_assignment_queue where status='awaiting'"))[0].n===4,'every joining path queues exactly once');

 // Coordinator queue.
 await q("insert into auth.users(id) values($1),($2),($3)",[id(20),id(21),id(22)]);
 await q("insert into hco_assignments(user_id,role) values($1,'coordinator')",[id(20)]);
 await q("insert into hco_assignments(user_id,role,area_id) values($1,'area_leader',$2)",[id(21),id(800)]);
 const read=async(a,s='open')=>(await q("select hco_assignment_queue_read($1,$2) v",[id(a),s]))[0].v;
 const decide=async(a,item,dec,ver,cell=null,text=null)=>(await q("select hco_assignment_decide($1,$2,$3,$4,$5,$6) v",[id(a),item,dec,ver,cell,text]))[0].v;
 await assert.rejects(read(21),/COORDINATOR_OR_ADMIN/);
 await assert.rejects(read(22),/COORDINATOR_OR_ADMIN/);
 await q("update care_members set phone='08015550110' where id=$1",[id(10)]);
 await q("update care_members set phone='08015550115' where id=$1",[id(15)]);
 await q("update care_preferences set contact_consent=true where member_id=$1",[id(10)]);
 await q("update care_preferences set contact_consent=false where member_id=$1",[id(15)]);
 let list=await read(20);
 const byName=n=>list.items.find(x=>x.member_id===id(n));
 ok(list.items.length===4 && ['Cell One','Cell Two','Far Cell'].every(n=>list.cells.some(c=>c.name===n)),'coordinator sees all queued people and all active cells');
 ok(byName(15).address===null && byName(10).address==='3 Fixture Close','missing address shown as missing');
 ok(byName(11).current_cells[0].name==='Cell Two','existing cell shown');
 ok(/8015550110$/.test(byName(10).phone) && byName(15).phone===null && byName(15).contact_paused===true,'phone shown only with contact permission');
 // Missing address stays in queue until completed; coordinator completes it without overwriting.
 const i15=byName(15);
 await assert.rejects(decide(20,i15.id,'address',i15.version,null,'x'),/ADDRESS_REQUIRED/);
 const a15=await decide(20,i15.id,'address',i15.version,null,'7 Fixture Road, near the market');
 ok(a15.status==='awaiting' && a15.version===i15.version+1,'address added; still awaiting a cell');
 await assert.rejects(decide(20,i15.id,'address',a15.version,null,'Another address here'),/ALREADY_RECORDED/);
 ok((await q("select count(*)::int n from hco_audit where action='queue_address_added'"))[0].n===1,'address audited');
 // Assign, stale version, retry.
 const i10=byName(10);
 await assert.rejects(decide(20,i10.id,'assign',i10.version+5,id(801)),/STALE/);
 const s10=await decide(20,i10.id,'assign',i10.version,id(801));
 ok(s10.status==='assigned','coordinator assigns the cell');
 const again=await decide(20,i10.id,'assign',i10.version,id(801));
 ok(again.replayed===true,'identical retry returns saved result');
 await assert.rejects(decide(20,i10.id,'assign',i10.version,id(802)),/ALREADY_DECIDED/);
 ok((await q("select count(*)::int n from hco_member_cells where member_id=$1 and active",[id(10)]))[0].n===1,'one active membership after retries');
 // Existing cell: keep, or move through transfer with a reason.
 const i11=byName(11);
 await assert.rejects(decide(20,i11.id,'assign',i11.version,id(801)),/MOVE_REASON/);
 const t11=await decide(20,i11.id,'assign',i11.version,id(801),'Moved house to Bodija');
 ok(t11.status==='transfer_requested','move goes to the reviewed transfer process');
 ok((await q("select count(*)::int n from hco_member_transfers where member_id=$1 and status='pending'",[id(11)]))[0].n===1 && (await q("select cell_id::text c from hco_member_cells where member_id=$1 and active",[id(11)]))[0].c===id(802),'no second membership; Cell Two kept until decided');
 const i14=byName(14);
 await assert.rejects(decide(20,i14.id,'keep',i14.version),/NO_EXISTING_CELL/);
 await assert.rejects(decide(20,i14.id,'assign',i14.version,id(899)),/CELL_NOT_FOUND/);
 list=await read(20);
 ok(list.items.length===2,'decided items leave the open queue');
 ok((await read(20,'done')).items.length===2,'decided items kept in history');
 await q("update hco_access set suspended_at=now() where user_id=$1",[id(20)]).catch(()=>{});
 await q("insert into hco_access(user_id,suspended_at) values($1,now()) on conflict(user_id) do update set suspended_at=now()",[id(20)]);
 await assert.rejects(read(20),/COORDINATOR_OR_ADMIN/);
 ok(true,'suspended coordinator refused');
 await db.exec('set role anon');
 await assert.rejects(q("select hco_assignment_queue_read($1,'open')",[id(1)]),/permission denied/);
 await db.exec('reset role');await db.exec('set role authenticated');
 await assert.rejects(q("select hco_assignment_decide($1,$2,'assign',1,$3,null)",[id(1),i14.id,id(801)]),/permission denied/);
 await assert.rejects(q("select * from hco_assignment_queue"),/permission denied/);
 await db.exec('reset role');
 ok(true,'queue closed to browser roles');

 // CFC waiting list: legacy members can be added; no joining date invented.
 const hash='a'.repeat(32)+':'+'b'.repeat(128);
 await q("select care_cfc_pin_save($1,$2,'CFC Leader','leader@test.invalid',null,$3)",[id(1),id(3),hash]);
 await as(3);
 let w=(await q("select care_cfc_waiting('') v"))[0].v;
 ok(w.some(x=>x.id===id(10))&&w.some(x=>x.id===id(16))&&!w.some(x=>x.id===id(13)),'waiting list: joined people, not legacy until added');
 const add=(await q("select care_cfc_waitlist_add($1,'Delayed CFC for years') v",[id(13)]))[0].v;
 ok(add.added===true,'legacy member added');
 ok((await q("select care_cfc_waitlist_add($1) v",[id(13)]))[0].v.added===false,'adding twice is harmless');
 w=(await q("select care_cfc_waiting('') v"))[0].v;
 const l13=w.find(x=>x.id===id(13));
 ok(l13 && l13.joined_on===null && l13.legacy===true && l13.source==='staff_added','legacy member waits with no invented joining date');
 await assert.rejects(q("select care_cfc_waitlist_add($1)",[id(17)]),/Record their joining first/);
 await q("select care_cfc_write('cohort',$1::jsonb)",[JSON.stringify({name:'Cohort Q',date:'2026-09-01'})]);
 const co=(await q("select care_cfc_read('') v"))[0].v.cohorts[0].id;
 await q("select care_cfc_write('enrol',$1::jsonb)",[JSON.stringify({member:id(13),cohort:co})]);
 ok(!(await q("select care_cfc_waiting('') v"))[0].v.some(x=>x.id===id(13)),'enrolled person leaves waiting list');
 await as(2);
 await assert.rejects(q("select care_cfc_waitlist_add($1)",[id(13)]),/CFC access/);
 await db.exec('reset role');
 ok(true,'non-CFC staff cannot add');
 const pre=await q(await readFile("docs/v4.17/PREFLIGHT.sql","utf8"));
 ok(pre.slice(0,5).every(r=>r.applied==='yes') && /^\d+$/.test(pre.at(-1).applied),'read-only preflight reports 039-043 applied');
}finally{await db.close();}
