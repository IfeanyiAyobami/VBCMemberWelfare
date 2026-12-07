import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite();
const q = async (s, a = []) => (await db.query(s, a)).rows;
const id = (n) => "70000000-0000-4000-8000-" + String(n).padStart(12, "0");
let count = 0;
const ok = (v, label) => {
  assert(v, label);
  console.log("PASS JOIN", ++count, label);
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
 const m042=await readFile("supabase/042_join_home_cell_cfc.sql","utf8");
 await db.exec(m042);await db.exec(m042);
 ok(true,'migration 042 applies twice');
 await db.exec('reset role');
 await q("insert into care_journey_roles(user_id,capability,granted_by) values($1,'coordinator',$1) on conflict do nothing",[id(1)]);
 await q("insert into hco_areas(id,name) values($1,'Fixture Area')",[id(800)]);
 await q("insert into hco_cells(id,area_id,name) values($1,$3,'Cell One'),($2,$3,'Cell Two')",[id(801),id(802),id(800)]);
 await q("insert into hco_cells(id,area_id,name,is_active) values($1,$2,'Closed Cell',false)",[id(803),id(800)]);
 const visit=n=>q("insert into care_journey_attendance(member_id,service_date,service_key,service_type,source,evidence,verification,recorded_by) values($1,'2026-08-30','sun-0830','Sunday service','church_staff','Fixture visit','independently_confirmed',$2)",[id(n),id(1)]);
 await visit(10);
 // Member 11 already belongs to Cell Two and has a previous visit.
 await visit(11);
 await q("insert into hco_member_cells(member_id,cell_id) values($1,$2)",[id(11),id(802)]);
 const join=async(member,extra,req=id(++request))=>(await q("select public.care_journey_join($1::jsonb,$2) r",[JSON.stringify({...(await data(member)),date:'2026-09-06',note:'Joined at the membership class',...extra}),req]))[0].r;
 await as(1);
 const cells=(await q("select public.care_journey_cells() v"))[0].v;const mine=cells.filter(c=>c.area==='Fixture Area');
 ok(mine.length===2 && cells.every(c=>c.id&&c.name&&c.area) && !cells.some(c=>c.name==='Closed Cell'),'cell list shows active cells with area');
 await assert.rejects(join(10,{cellId:id(803)}),/active Home Cell/);
 await assert.rejects(join(10,{cellId:'not-a-uuid'}),/Home Cell/);
 await db.exec("reset role");const before=(await q("select official_joined_on from care_journeys where member_id=$1",[id(10)]))[0];
 ok(before.official_joined_on===null,'bad cell choice saves nothing');
 await as(1);const req=id(++request);
 const r1=await join(10,{cellId:id(801)},req);
 ok(r1.saved && r1.homeCell==='added' && r1.cfc==='waiting','joining adds cell and CFC waiting');
 await db.exec('reset role');
 const mc=await q("select cell_id::text,active from hco_member_cells where member_id=$1",[id(10)]);
 ok(mc.length===1 && mc[0].cell_id===id(801) && mc[0].active,'one active membership in chosen cell');
 ok((await q("select status from care_members where id=$1",[id(10)]))[0].status==='member','member status set by existing join rules');
 ok((await q("select count(*)::int n from hco_audit where action='member_cell_added_on_joining'"))[0].n===1,'audited');
 await as(1);
 const r1b=(await q("select public.care_journey_join($1::jsonb,$2) r",[JSON.stringify({memberId:id(10),version:1,date:'2026-09-06',note:'Joined at the membership class',cellId:id(801)}),req]).catch(e=>({err:e})));
 await db.exec('reset role');
 ok((await q("select count(*)::int n from hco_member_cells where member_id=$1",[id(10)]))[0].n===1,'retry never adds a second cell');
 await as(1);
 const r2=await join(11,{cellId:id(801)});
 ok(r2.homeCell==='kept' && r2.keptCell==='Cell Two','existing cell kept, not moved');
 await db.exec('reset role');
 ok((await q("select cell_id::text from hco_member_cells where member_id=$1 and active",[id(11)]))[0].cell_id===id(802),'still in Cell Two');
 // Joining without a cell goes through the old function untouched.
 await q("insert into care_members(id,surname,other_names,status) values($1,'Fixture','Person 14','visitor')",[id(14)]);
 await q("insert into care_journeys(member_id) values($1) on conflict do nothing",[id(14)]);
 await q("insert into care_preferences(member_id) values($1) on conflict do nothing",[id(14)]);
 await visit(14);
 await as(1);
 const original14={...(await data(14)),date:'2026-09-06',note:'Joined at the membership class'};
 const request14=id(++request);
 const r3=(await q("select care_journey_join($1::jsonb,$2) r",[JSON.stringify(original14),request14]))[0].r;
 const changed14=(await q("select care_journey_join($1::jsonb,$2) r",[JSON.stringify({...original14,cellId:id(801)}),request14]))[0].r;
 console.log('REVIEW: same request with changed cellId returned',changed14.homeCell);
 ok(r3.homeCell==='none' && r3.cfc==='waiting','no cell chosen still joins and waits for CFC');
 // Joining rules still apply: no previous visit = refused, nothing added.
 await db.exec('reset role');
 await q("insert into care_members(id,surname,other_names,status) values($1,'Fixture','Person 15','visitor')",[id(15)]);
 await q("insert into care_journeys(member_id) values($1) on conflict do nothing",[id(15)]);
 await as(1);
 await assert.rejects(join(15,{cellId:id(801)}),/previous VBC church visit/);
 await db.exec('reset role');
 ok((await q("select count(*)::int n from hco_member_cells where member_id=$1",[id(15)]))[0].n===0,'refused joining adds no cell');
 // CFC waiting list.
 const hash='a'.repeat(32)+':'+'b'.repeat(128);
 await q("select care_cfc_pin_save($1,$2,'CFC Leader','leader@test.invalid',null,$3)",[id(1),id(3),hash]);
 await as(3);
 let w=(await q("select care_cfc_waiting('') v"))[0].v;
 const names=w.map(x=>x.id);
 ok(names.includes(id(10))&&names.includes(id(11))&&names.includes(id(14)),'joined people are waiting');
 ok(!names.includes(id(12))&&!names.includes(id(13)),'legacy members are not on the waiting list');
 ok(w.find(x=>x.id===id(10)).cell==='Cell One' && w.find(x=>x.id===id(14)).cell==='Cell One','waiting list shows Home Cell');
 ok((await q("select care_cfc_waiting('Person 1') v"))[0].v.length===3,'waiting search');
 await q("select care_cfc_write('cohort',$1::jsonb)",[JSON.stringify({name:'Cohort W',date:'2026-09-01'})]);
 const co=(await q("select care_cfc_read('') v"))[0].v.cohorts[0].id;
 await q("select care_cfc_write('enrol',$1::jsonb)",[JSON.stringify({member:id(10),cohort:co})]);
 w=(await q("select care_cfc_waiting('') v"))[0].v;
 ok(!w.some(x=>x.id===id(10)),'enrolled person leaves the waiting list');
 await as(2);
 await assert.rejects(q("select care_cfc_waiting('')"),/CFC access/);
 await as(4);
 await assert.rejects(q("select care_journey_cells()"),/Not authorized/);
 await assert.rejects(q("select public.care_journey_join($1::jsonb,$2)",[JSON.stringify({memberId:id(15),version:1,date:'2026-09-06',note:'Joined at the membership class',cellId:id(801)}),id(++request)]),/Not authorized/);
 await db.exec('reset role');await db.exec('set role anon');
 await assert.rejects(q("select care_journey_cells()"),/permission denied/);
 await assert.rejects(q("select care_cfc_waiting('')"),/permission denied/);
 ok(true,'anon and non-journey staff refused');
}finally{await db.close();}
