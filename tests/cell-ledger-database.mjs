import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite();
const q = async (s, a = []) => { try { return (await db.query(s, a)).rows; } catch (e) { if (/syntax/.test(e.message)) console.log("BADSQL", s.slice(0, 200)); throw e; } };
const id = (n) => "70000000-0000-4000-8000-" + String(n).padStart(12, "0");
let count = 0;
const ok = (v, label) => {
  assert(v, label);
  console.log("PASS LEDGER", ++count, label);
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

 // A pre-ledger expense must count as approved: create it before 047 runs.
 for(const f of ["044_care_journeys_teams.sql","045_service_attendance.sql","046_attendance_reports.sql"]) await db.exec(await readFile("supabase/"+f,"utf8"));
 await q("insert into auth.users(id) values($1),($2),($3),($4),($5)",[id(30),id(31),id(32),id(33),id(34)]);
 await q("insert into hco_assignments(user_id,role,cell_id) values($1,'cell_leader',$2)",[id(30),id(801)]);
 await q("insert into hco_assignments(user_id,role,area_id) values($1,'area_leader',$2)",[id(31),id(800)]);
 await q("insert into hco_assignments(user_id,role) values($1,'coordinator')",[id(32)]);
 await q("insert into hco_assignments(user_id,role,cell_id) values($1,'cell_leader',$2)",[id(33),id(811)]);
 const meet=async(cell,date)=>(await q("insert into hco_meetings(cell_id,meeting_date,status) values($1,$2,'submitted') returning id",[cell,date]))[0].id;
 const m1=await meet(id(801),'2026-11-01');
 const fin=async(m,kind,amount,by=id(30))=>(await q("insert into hco_finances(meeting_id,kind,amount,description,recorded_by) values($1,$2,$3,'Fixture',$4) returning id",[m,kind,amount,by]))[0].id;
 await fin(m1,'offering',9000);const oldExp=await fin(m1,'expense',1000);
 await db.exec(await readFile("supabase/047_cell_ledger.sql","utf8"));
 await db.exec(await readFile("supabase/047_cell_ledger.sql","utf8"));
 ok(true,'migration 047 applies twice');
 const read=async(a,cell=id(801))=>(await q("select hco_ledger_read($1,$2) v",[id(a),cell]))[0].v;
 const w=async(a,d)=>(await q("select hco_ledger_write($1,$2::jsonb) v",[id(a),JSON.stringify(d)]))[0].v;
 let r=await read(30);
 ok(r.balance.balance==8000 && r.expenses[0].state==='approved_before_ledger','existing expense counts as approved; balance 9000-1000');
 ok(r.can_confirm===false && r.can_approve_expenses===false,'cell leader cannot confirm or approve');
 await assert.rejects(read(33),/ACCESS_DENIED/);
 const alerts=async()=>await q("select * from hco_balance_alerts where cell_id=$1 order by opened_at",[id(801)]);
 ok((await alerts()).length===0,'no alert at 8,000');
 // Several receipts cross the threshold.
 const m2=await meet(id(801),'2026-11-08');await fin(m2,'dues',7000);
 ok((await alerts()).length===0,'15,000: still no alert');
 await fin(m2,'offering',6000);
 let al=await alerts();
 ok(al.length===1 && al[0].closed_at===null && Number(al[0].opened_balance)===21000,'alert opens when balance passes 20,000 (21,000)');
 // One large offering accepted; one open alert only.
 const m3=await meet(id(801),'2026-11-15');await fin(m3,'offering',50000);
 al=await alerts();
 ok(al.length===1 && Number(al[0].last_balance)===71000 && Number(al[0].max_balance)===71000,'large offering accepted; same alert updated, no duplicate');
 // New expense pending: does not reduce until Area Leader approves.
 const exp=await fin(m3,'expense',2000);
 r=await read(30);
 ok(r.balance.balance==71000 && r.balance.expenses_pending==2000,'new expense waits for approval');
 await assert.rejects(w(30,{action:'expense_approve',id:exp}),/AREA_LEADER_APPROVES/);
 await assert.rejects(w(32,{action:'expense_approve',id:exp}),/AREA_LEADER_APPROVES/);
 let x=await w(31,{action:'expense_approve',id:exp});
 ok(x.balance.balance==69000,'Area Leader approves; balance reduces once');
 ok((await w(31,{action:'expense_approve',id:exp})).replayed===true,'approve retry is harmless');
 ok((await read(30)).balance.balance==69000,'still 69,000 after retry');
 // Remittance: pending does not reduce; confirm reduces exactly once.
 const req=id(9001);
 const rm={action:'remittance_submit',cell_id:id(801),amount:50000,date:'2026-11-16',method:'bank_transfer',reference:'TRF-001',receiving_officer:'Fictional Treasurer',request_id:req};
 await assert.rejects(w(30,{...rm,receiving_officer:''}),/OFFICER_REQUIRED/);
 const sub=await w(30,rm);
 ok(sub.status==='submitted' && sub.balance.balance==69000 && sub.balance.remittances_pending==50000,'submitted remittance does not reduce the balance yet');
 ok((await w(30,rm)).replayed===true && (await q("select count(*)::int n from hco_cell_ledger where kind='remittance'"))[0].n===1,'retried submission creates one entry');
 await assert.rejects(w(30,{...rm,amount:40000}),/REQUEST_REUSED/);
 await assert.rejects(w(31,{action:'remittance_confirm',id:sub.id}),/COORDINATOR_OR_ADMIN/);
 x=await w(32,{action:'remittance_confirm',id:sub.id});
 ok(x.status==='confirmed' && x.balance.balance==19000,'Coordinator confirms; balance reduces by 50,000 once');
 ok((await w(32,{action:'remittance_confirm',id:sub.id})).replayed===true && (await read(32)).balance.balance==19000,'confirm retry is harmless');
 al=await alerts();
 ok(al.length===1 && al[0].closed_at!==null && Number(al[0].closed_balance)===19000,'alert closes at or below 20,000 and is kept in history');
 // Reversal restores the amount and reopens a new alert; original stays.
 await assert.rejects(w(32,{action:'reverse',id:sub.id,note:'no'}),/REASON_REQUIRED/);
 x=await w(32,{action:'reverse',id:sub.id,note:'Bank returned the transfer'});
 ok(x.balance.balance==69000 && (await q("select status from hco_cell_ledger where id=$1",[sub.id]))[0].status==='confirmed','reversal restores balance; original entry kept');
 await assert.rejects(w(32,{action:'reverse',id:sub.id,note:'Second time'}),/ALREADY_REVERSED/);
 al=await alerts();
 ok(al.length===2 && al.filter(a=>a.closed_at===null).length===1,'new alert after reversal; old alert preserved');
 await assert.rejects(q("delete from hco_cell_ledger where id=$1",[sub.id]),/APPEND_ONLY/);
 await assert.rejects(q("update hco_cell_ledger set amount=1 where id=$1",[sub.id]),/APPEND_ONLY/);
 ok(true,'ledger is append-only');
 // Rejected remittance never reduces.
 const sub2=await w(30,{...rm,request_id:id(9002),amount:1000});
 await assert.rejects(w(32,{action:'remittance_reject',id:sub2.id}),/REASON_REQUIRED/);
 x=await w(32,{action:'remittance_reject',id:sub2.id,note:'Money not received'});
 ok(x.status==='rejected' && x.balance.balance==69000,'rejected remittance does not reduce the balance');
 // Opening balance and adjustment (coordinator, reason).
 await assert.rejects(w(30,{action:'opening',cell_id:id(801),amount:500,note:'Brought forward',request_id:id(9003)}),/COORDINATOR_OR_ADMIN/);
 x=await w(32,{action:'opening',cell_id:id(801),amount:500,note:'Brought forward from paper book',request_id:id(9003)});
 ok(x.balance.balance==69500 && x.balance.opening==500,'opening balance added');
 await assert.rejects(w(32,{action:'opening',cell_id:id(801),amount:700,note:'Second opening',request_id:id(9004)}),/OPENING_EXISTS/);
 x=await w(32,{action:'adjustment',cell_id:id(801),amount:200,direction:'out',note:'Counting error corrected',request_id:id(9005)});
 ok(x.balance.balance==69300,'adjustment out recorded');
 // Voided offering: balance falls back, alert follows.
 const m4=await meet(id(801),'2026-11-22');const big=await fin(m4,'offering',100);
 await q("update hco_finances set voided_at=now(),voided_by=$2,void_reason='Duplicate' where id=$1",[big,id(30)]);
 ok((await read(32)).balance.balance==69300,'voided entry not counted');
 // Expense reject by area leader with reason.
 const exp2=await fin(m4,'expense',300);
 await assert.rejects(w(31,{action:'expense_reject',id:exp2}),/REASON_REQUIRED/);
 await w(31,{action:'expense_reject',id:exp2,note:'No receipt provided'});
 ok((await read(32)).balance.balance==69300,'rejected expense not deducted');
 // Coordinator can approve where the area has no active Area Leader.
 await q("update hco_assignments set active=false where user_id=$1",[id(31)]);
 const exp3=await fin(m4,'expense',100);
 await w(32,{action:'expense_approve',id:exp3});
 ok((await read(32)).balance.balance==69200,'Coordinator approves when the area has no Area Leader');
 // Dashboard
 const b=(await q("select hco_balances_read($1) v",[id(32)]))[0].v;
 const c1=b.cells.find(c=>c.cell_id===id(801));
 ok(b.threshold==20000 && c1.balance==69200 && Number(c1.over)===49200 && c1.alert_since,'dashboard shows balance and amount over ₦20,000');
 const b30=(await q("select hco_balances_read($1) v",[id(30)]))[0].v;
 ok(b30.cells.length===1 && b30.cells[0].cell_id===id(801),'cell leader sees only their cell');
 await db.exec('set role authenticated');
 await assert.rejects(q("select * from hco_cell_ledger"),/permission denied/);
 await assert.rejects(q("select hco_balances_read($1)",[id(32)]),/permission denied/);
 await db.exec('reset role');
 ok(true,'money tables closed to browser roles');
}finally{await db.close();}
