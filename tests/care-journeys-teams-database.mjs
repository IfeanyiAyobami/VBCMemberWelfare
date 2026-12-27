import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite();
const q = async (s, a = []) => (await db.query(s, a)).rows;
const id = (n) => "70000000-0000-4000-8000-" + String(n).padStart(12, "0");
let count = 0;
const ok = (v, label) => {
  assert(v, label);
  console.log("PASS CARE", ++count, label);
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

 const m044=await readFile("supabase/044_care_journeys_teams.sql","utf8");
 await db.exec(m044);await db.exec(m044);
 ok(true,'migration 044 applies twice');
 ok((await q("select count(*)::int n from care_team_members where team='follow_through' and active"))[0].n>=2,'existing Friends placed on Follow Through team');
 // Friend accounts: 2 and 3 are followup workers.
 const cw=async(a,action,d,req=id(++request))=>(await q("select care_convert_write($1,$2::jsonb,$3) v",[action,JSON.stringify(d),req]))[0].v;
 // --- Recent convert while still a visitor: member 10 (visitor, not joined)
 await as(1);
 const s1=await cw(1,'start',{memberId:id(10),convertedOn:'2026-11-29',convertedOnExact:false,eventSource:'Sunday service altar call',counsellorId:id(2),group:'B',age:17});
 await db.exec('reset role');
 let row=(await q("select * from care_convert_journeys where id=$1",[s1.id]))[0];
 ok(row.counsellor_id===id(2) && row.age_recorded===17 && row.converted_on_exact===false && row.next_action_on!==null,'convert care started with counsellor, approximate date, age as recorded');
 const j10=(await q("select official_joined_on,status from care_journeys j join care_members m on m.id=j.member_id where member_id=$1",[id(10)]))[0];
 ok(j10.official_joined_on===null && j10.status==='visitor','conversion does not make them a member; visitor care continues');
 ok((await q("select count(*)::int n from care_journey_cfc where member_id=$1",[id(10)]))[0].n===0 && (await q("select count(*)::int n from hco_assignment_queue where member_id=$1",[id(10)]))[0].n===0,'no CFC, no Home Cell queue from conversion');
 await as(1);
 await assert.rejects(cw(1,'start',{memberId:id(10)}),/already has open convert care/);
 // counsellor (2) sees it, other friend (3) does not
 await as(2);
 let lst=(await q("select care_convert_list('mine','') v"))[0].v;
 ok(lst.items.length===1 && lst.items[0].group==='B' && lst.coordinator===false && lst.counsellors===null,'counsellor sees own convert, no coordinator lists');
 ok((await q("select care_convert_list('all','') v"))[0].v.items.length===1,'counsellor "all" falls back to own');
 await as(3);
 ok((await q("select care_convert_list('mine','') v"))[0].v.items.length===0,'other Friend sees nothing');
 await assert.rejects(q("select care_convert_read($1)",[s1.id]),/outside your assigned care/);
 await assert.rejects(cw(3,'note',{id:s1.id,version:1,note:'Trying'}),/outside your assigned care/);
 // check-up, step, stale version, future time
 await as(2);
 const yesterday=new Date(Date.now()-86400000).toISOString();
 await cw(2,'checkup',{id:s1.id,version:1,happenedAt:yesterday,method:'call',outcome:'reached',note:'Prayed together',nextOn:'2099-01-05'});
 await assert.rejects(cw(2,'checkup',{id:s1.id,version:1,happenedAt:yesterday,method:'call',outcome:'reached'}),/changed/);
 await assert.rejects(cw(2,'checkup',{id:s1.id,version:2,happenedAt:'2099-01-01T00:00:00Z',method:'call',outcome:'reached'}),/future/);
 await cw(2,'step',{id:s1.id,version:2,step:'first_contact'});
 let rd=(await q("select care_convert_read($1) v",[s1.id]))[0].v;
 ok(rd.events.length===3 && rd.steps.find(s=>s.key==='first_contact').done_on && !rd.steps.find(s=>s.key==='week1').done_on && rd.next_action_on==='2099-01-05','history, checklist tick and next date saved');
 await cw(2,'step',{id:s1.id,version:3,step:'first_contact',undo:true});
 rd=(await q("select care_convert_read($1) v",[s1.id]))[0].v;
 ok(!rd.steps.find(s=>s.key==='first_contact').done_on && rd.events.length===4,'untick kept in history');
 await assert.rejects(cw(2,'status',{id:s1.id,version:4,status:'completed',note:'All steps'}),/Only the Coordinator/);
 // reassign without a reason
 await as(1);
 await cw(1,'assign',{id:s1.id,version:4,counsellorId:id(3)});
 await db.exec('reset role');
 ok((await q("select counsellor_id from care_convert_journeys where id=$1",[s1.id]))[0].counsellor_id===id(3),'counsellor reassigned without a reason');
 ok((await q("select count(*)::int n from care_convert_events where journey_id=$1 and kind='assign' and actor=$2",[s1.id,id(1)]))[0].n===1,'reassignment audited with actor');
 // --- Convert officially joins: both histories kept
 await as(1);
 const req=id(++request);
 await q("select public.care_journey_join($1::jsonb,$2)",[JSON.stringify({...(await data(10)),date:'2026-12-01',note:'Joined at membership class'}),req]);
 await db.exec('reset role');
 ok((await q("select status from care_convert_journeys where id=$1",[s1.id]))[0].status==='active' && (await q("select official_joined_on from care_journeys where member_id=$1",[id(10)]))[0].official_joined_on!==null,'convert joins: convert care continues alongside new-member care');
 ok((await q("select count(*)::int n from hco_assignment_queue where member_id=$1",[id(10)]))[0].n===1,'joining (not conversion) queued them for a Home Cell');
 // completing convert care does not complete CFC
 await as(1);
 await cw(1,'status',{id:s1.id,version:5,status:'completed',note:'Settled; continuing as new member'});
 await db.exec('reset role');
 ok((await q("select count(*)::int n from care_journey_cfc where member_id=$1",[id(10)]))[0].n===0 && (await q("select count(*)::int n from care_cfc_waitlist where member_id=$1",[id(10)]))[0].n===1,'completing convert care leaves CFC untouched');
 // --- New person convert: consent must be explicit; shared phone never merged
 await q("update care_members set phone='+2348015550110' where id=$1",[id(10)]);
 await as(1);
 await assert.rejects(cw(1,'start',{first:'Fixture',last:'Newconvert',phone:'08015550110'}),/agreed to be contacted/);
 const mt=(await q("select care_convert_matches('08015550110','Fixture','Newconvert') v"))[0].v;
 ok(mt.length===1 && mt[0].same_phone===true,'possible match found by phone');
 await assert.rejects(cw(1,'start',{first:'Fixture',last:'Newconvert',phone:'08015550110',contactConsent:false}),/already uses this phone/);
 const s2=await cw(1,'start',{first:'Fixture',last:'Newconvert',phone:'08015550110',contactConsent:false,sharedPhone:true,age:16});
 await db.exec('reset role');
 const np=(await q("select m.phone,p.contact_consent,pr.alt_contact from care_members m join care_preferences p on p.member_id=m.id left join care_member_profiles pr on pr.member_id=m.id where m.id=$1",[s2.memberId]))[0];
 ok(np.phone===null && np.contact_consent===false && /Shares phone/.test(np.alt_contact),'shared phone kept as other contact; two separate people; consent as chosen');
 await as(1);
 const lc=(await q("select care_convert_read($1) v",[s2.id]))[0].v;
 ok(lc.contact_paused===true && lc.phone===null,'paused contact hides phone');
 await assert.rejects(cw(1,'checkup',{id:s2.id,version:1,happenedAt:yesterday,method:'call',outcome:'reached'}),/Contact is paused/);
 await cw(1,'checkup',{id:s2.id,version:1,happenedAt:yesterday,method:'in_church',outcome:'reached',note:'Saw her at church'});
 ok(true,'seeing them in church can be recorded while contact is paused');
 // idempotent start
 const sreq=id(++request);
 await q("insert into care_members(id,surname,other_names,status) values($1,'Fixture','Person 18','visitor')",[id(18)]).catch(()=>{});
 await db.exec('reset role');await q("insert into care_members(id,surname,other_names,status) values($1,'Fixture','Person 18','visitor') on conflict do nothing",[id(18)]);await as(1);
 const a1=await cw(1,'start',{memberId:id(18)},sreq);const a2=await cw(1,'start',{memberId:id(18)},sreq);
 ok(a1.id===a2.id,'retried start returns the same convert care');
 await assert.rejects(cw(1,'start',{memberId:id(18),group:'C'},sreq),/reused with different details/);
 // checklist config by coordinator only
 await cw(1,'steps_config',{steps:[{key:'week1',label:'Week 1 check-up (call)',days:7,sort:20,active:true}]});
 await db.exec('reset role');
 ok((await q("select label from care_convert_steps where step_key='week1'"))[0].label==='Week 1 check-up (call)','coordinator edits checklist');
 await as(2);
 await assert.rejects(cw(2,'steps_config',{steps:[{key:'x1',label:'Hack',days:1,sort:1}]}),/Only the Follow Through Coordinator/);

 // --- IHF profile: unknown stays not recorded
 await as(1);
 let pf=(await q("select care_member_profile_read($1) v",[id(10)]))[0].v;
 ok(pf.born_again==='not_recorded' && pf.still_in_church==='not_recorded' && pf.version===0,'missing IHF details stay Not recorded');
 pf=(await q("select care_member_profile_write($1,$2::jsonb) v",[id(10),JSON.stringify({version:0,ftf_group:'A',born_again:'yes',activity_team:'Choir',still_in_church:'not_recorded'})]))[0].v;
 ok(pf.ftf_group==='A' && pf.born_again==='yes' && pf.still_in_church==='not_recorded' && pf.version===1,'IHF details saved');
 await assert.rejects(q("select care_member_profile_write($1,$2::jsonb)",[id(10),JSON.stringify({version:0,born_again:'no'})]),/changed/);
 await assert.rejects(q("select care_member_profile_write($1,$2::jsonb)",[id(10),JSON.stringify({version:1,born_again:'maybe'})]),/Yes, No or Not recorded/);
 await as(3);
 await assert.rejects(q("select care_member_profile_read($1)",[id(10)]),/outside/);
 await db.exec('reset role');
 ok((await q("select count(*)::int n from care_member_profile_changes where member_id=$1",[id(10)]))[0].n===1,'profile change history kept');

 // --- Direct joining: coordinator only, reason required, then queued
 await db.exec('reset role');
 await q("insert into care_members(id,surname,other_names,status) values($1,'Fixture','Person 19','visitor')",[id(19)]);
 await as(2);
 await assert.rejects(q("select care_journey_direct_join($1::jsonb,$2)",[JSON.stringify({memberId:id(19),version:1,date:'2026-12-01',reason:'Transferred from another parish'}),id(++request)]),/Only the Follow Through Coordinator/);
 await as(1);
 const d19=await data(19);
 await assert.rejects(q("select care_journey_direct_join($1::jsonb,$2)",[JSON.stringify({...d19,date:'2026-12-01',reason:'short'}),id(++request)]),/at least 10/);
 await assert.rejects(q("select public.care_journey_join($1::jsonb,$2)",[JSON.stringify({...d19,date:'2026-12-01',note:'No visit recorded'}),id(++request)]),/previous VBC church visit/);
 const dj=(await q("select care_journey_direct_join($1::jsonb,$2) v",[JSON.stringify({...d19,date:'2026-12-01',reason:'Transferred membership from a sister church'}),id(++request)]))[0].v;
 ok(dj.saved && dj.direct && dj.homeCell==='queued' && dj.cfc==='waiting','direct joining saved and queued');
 await db.exec('reset role');
 const j19=(await q("select direct_joining,direct_joining_reason,official_joined_on from care_journeys where member_id=$1",[id(19)]))[0];
 ok(j19.direct_joining===true && /sister church/.test(j19.direct_joining_reason),'direct joining labelled with reason');
 ok((await q("select count(*)::int n from care_journey_attendance where member_id=$1",[id(19)]))[0].n===0,'no visit invented');

 // --- Teams: multiple memberships, no access gained
 await as(1);
 await q("select care_team_write('add',$1::jsonb)",[JSON.stringify({userId:id(3),team:'visitation'})]);
 await q("select care_team_write('add',$1::jsonb)",[JSON.stringify({userId:id(3),team:'visitation'})]);
 await q("select care_team_write('availability',$1::jsonb)",[JSON.stringify({userId:id(3),team:'visitation',available:false,note:'Travelling'})]);
 let tr=(await q("select care_team_read() v"))[0].v;
 const w3=tr.workers.find(w=>w.id===id(3));
 ok(w3.teams.length===2 && w3.teams.find(t=>t.team==='visitation').available===false && w3.teams.find(t=>t.team==='follow_through'),'one volunteer in two teams; second team did not replace the first');
 ok(tr.unassigned.converts>=2 && w3.converts===0 && typeof w3.overdue==='number','workload and unassigned counts');
 await as(3);
 ok((await q("select care_convert_list('mine','') v"))[0].v.items.every(i=>i.id!==s2.id),'team membership grants no extra access');
 await assert.rejects(q("select care_team_read()"),/Coordinator access required/);
 await as(1);
 await q("select care_team_write('end',$1::jsonb)",[JSON.stringify({userId:id(3),team:'visitation'})]);
 await db.exec('reset role');
 ok((await q("select count(*)::int n from care_team_members where user_id=$1 and team='visitation'",[id(3)]))[0].n===1 && (await q("select count(*)::int n from care_team_members where user_id=$1 and active",[id(3)]))[0].n===1,'ending a team keeps history and the other team');
 await db.exec('set role anon');
 for(const f of ["care_convert_list('mine','')","care_team_read()","care_member_profile_read('"+id(10)+"')"]) await assert.rejects(q("select "+f),/permission denied/);
 await db.exec('reset role');
 ok(true,'browser anonymous role refused');
 // Exercise the real 044–050 deployment order, including finance and assignment-notice triggers.
 await db.exec("alter table auth.users add column raw_user_meta_data jsonb default '{}'::jsonb");
 for(const file of ['045_service_attendance.sql','046_attendance_reports.sql','047_cell_ledger.sql','048_assignment_notices.sql']) await db.exec(await readFile('supabase/'+file,'utf8'));
 // 049 reviewed import
 await db.exec(await readFile("supabase/049_care_import.sql","utf8"));await db.exec(await readFile("supabase/049_care_import.sql","utf8"));
 const imp=async(kind,d,req=id(++request))=>(await q("select care_import_row($1,$2::jsonb,$3) v",[kind,JSON.stringify({file:'converts.csv',...d}),req]))[0].v;
 await as(2);
 await assert.rejects(imp('convert',{first:'A',last:'B',row:2}),/Only the Follow Through Coordinator/);
 await as(1);
 const rq=id(++request);
 const c1=await imp('convert',{row:2,first:'Import',last:'Convertone',phone:'08015550201',gender:'F',age:'15',group:'c',ftf:'Fictional staff 2',convertedOn:'2026-11-29',convertedOnExact:false,remarks:'Prayed for her family'},rq);
 ok(c1.status==='created' && (await imp('convert',{row:2,first:'Import',last:'Convertone',phone:'08015550201',gender:'F',age:'15',group:'c',ftf:'Fictional staff 2',convertedOn:'2026-11-29',convertedOnExact:false,remarks:'Prayed for her family'},rq)).convertId===c1.convertId,'import row created once; retry returns the same result');
 await db.exec('reset role');
 const ic=(await q("select c.counsellor_id::text cid,c.counsellor_name,c.group_label,c.age_recorded,c.source,c.source_note,p.contact_consent,m.gender from care_convert_journeys c join care_members m on m.id=c.member_id join care_preferences p on p.member_id=m.id where c.id=$1",[c1.convertId]))[0];
 ok(ic.cid===id(2) && ic.group_label==='C' && ic.age_recorded===15 && ic.source==='import' && /converts.csv row 2/.test(ic.source_note),'FTF linked by exact name; group, age as recorded and file/row kept');
 ok(ic.contact_consent===false,'consent not assumed from an import');
 await as(1);
 await assert.rejects(imp('convert',{row:3,first:'Other',last:'Person',phone:'08015550201'}),/already uses this phone/);
 const sh=await imp('convert',{row:3,first:'Other',last:'Person',phone:'08015550201',decision:'shared_phone',ftf:'Nobody Known'});
 await db.exec('reset role');
 const sp=(await q("select m.phone,pr.alt_contact,c.counsellor_id,c.counsellor_name from care_members m left join care_member_profiles pr on pr.member_id=m.id join care_convert_journeys c on c.member_id=m.id where m.id=$1",[sh.memberId]))[0];
 ok(sp.phone===null && /Shares phone/.test(sp.alt_contact) && sp.counsellor_id===null && sp.counsellor_name==='Nobody Known','shared phone not merged; unknown counsellor kept as written, no account made');
 ok((await q("select count(*)::int n from care_staff"))[0].n===5,'no staff accounts created by import');
 await as(1);
 const ex=await imp('convert',{row:4,decision:'existing',memberId:id(11)});
 ok(ex.status==='created'||ex.status==='matched','existing person can be chosen');
 ok((await imp('convert',{row:5,decision:'skip',first:'X',last:'Y'})).status==='skipped','skip leaves nothing behind');
 const ih=await imp('ihf',{file:'ihf.csv',row:2,first:'Import',last:'Ihfone',phone:'08015550301',ftf:'Fictional staff 3',group:'b',bornAgain:'yes',enteredIhfOn:'2026-11-10',remarks:'Works shifts'});
 await db.exec('reset role');
 const ij=(await q("select j.official_joined_on,j.assigned_to::text a,pr.ftf_group,pr.born_again,pr.practical_notes from care_journeys j join care_member_profiles pr on pr.member_id=j.member_id where j.member_id=$1",[ih.memberId]))[0];
 ok(ij.official_joined_on===null && ij.a===id(3) && ij.ftf_group==='B' && ij.born_again==='yes' && /official joining date not confirmed/.test(ij.practical_notes),'IHF row: details and FTF kept; official joining left unconfirmed');
 ok((await q("select count(*)::int n from care_journey_cfc where member_id=$1",[ih.memberId]))[0].n===0 && (await q("select count(*)::int n from hco_assignment_queue where member_id=$1",[ih.memberId]))[0].n===0,'import creates no CFC or Home Cell records');
 // Revoking Home Cell access leaves an unrelated Friend role working.
 await q("insert into hco_access(user_id,suspended_at,session_revoked_after) values($1,now(),now()) on conflict(user_id) do update set suspended_at=now(),session_revoked_after=now()",[id(2)]);
 await as(2);
 ok(Array.isArray((await q("select care_convert_list('mine','') v"))[0].v.items),'Home Cell suspension does not remove the Friend role');
 await db.exec('reset role');

 // v4.18.1: reproduce and prevent the three review findings on an upgrade from 049.
 for(const n of [901,902,903,904,905]) {
  await q("insert into care_members(id,surname,other_names,status,residential_address) values($1,'Review',$2,'visitor','Private review address')",[id(n),'Person '+n]);
 }
 // Simulate official joinings recorded before the 043 trigger existed.
 for(const n of [902,903,904,905]) await q("update care_journeys set official_joined_on='2026-09-06' where member_id=$1",[id(n)]);
 await q("delete from hco_assignment_queue where member_id in($1,$2,$3)",[id(902),id(903),id(904)]);
 await q("insert into hco_member_cells(member_id,cell_id) values($1,$2)",[id(903),id(801)]);
 await q("update care_members set archived_at=now() where id=$1",[id(904)]);
 await q("update hco_assignment_queue set status='closed',note='Deliberate earlier decision' where member_id=$1",[id(905)]);
 await q("update care_journeys set assigned_to=$1 where member_id=$2",[id(3),ih.memberId]);
 const upgrade=await readFile('supabase/050_care_scope_import_queue_fixes.sql','utf8');
 await db.exec(upgrade);
 const queueBefore=await q('select id,member_id,status,version,note from hco_assignment_queue order by id');
 await db.exec(upgrade);
 assert.deepEqual(await q('select id,member_id,status,version,note from hco_assignment_queue order by id'),queueBefore);
 ok(true,'050 reruns without duplicate queues or changed decisions');
 ok((await q("select count(*)::int n from hco_assignment_queue where member_id=$1 and status='awaiting' and joined_on='2026-09-06'",[id(902)]))[0].n===1,'earlier unplaced official member reaches coordinator queue with real joining date');
 ok((await q("select count(*)::int n from hco_assignment_queue where member_id in($1,$2,$3)",[id(901),id(903),id(904)]))[0].n===0,'unjoined, already placed and archived people excluded from backfill');
 ok((await q("select status,note from hco_assignment_queue where member_id=$1",[id(905)]))[0].status==='closed','handled placement is never reopened');
 await as(3);
 await assert.rejects(cw(3,'start',{memberId:id(901)}),e=>e.code==='42501');
 ok(true,'Friend cannot self-assign an unassigned existing person by UUID');
 ok((await q("select care_convert_matches(null,'Person 901','Review') v"))[0].v.length===0,'Friend duplicate search hides out-of-scope identities');
 await db.exec('reset role');
 ok((await q("select count(*)::int n from care_convert_journeys where member_id=$1",[id(901)]))[0].n===0,'denied registration creates no convert journey');
 await as(1);
 ok((await q("select care_convert_matches(null,'Person 901','Review') v"))[0].v.length===1,'Coordinator can still find unassigned existing people');
 const coordStart=await cw(1,'start',{memberId:id(901),counsellorId:id(2)});
 await as(3);
 await assert.rejects(cw(3,'start',{memberId:id(901)}),e=>e.code==='42501');
 await assert.rejects(q("select care_convert_read($1)",[coordStart.id]),e=>e.code==='42501');
 ok(true,'Friend cannot claim or read another counsellor’s assigned convert');
 const allowed=await cw(3,'start',{memberId:ih.memberId});
 ok((await q("select care_convert_read($1) v",[allowed.id]))[0].v.member_id===ih.memberId,'Friend can start convert care for their own assigned IHF');
 const direct=await cw(3,'start',{first:'Review',last:'Newconvert',contactConsent:false});
 ok(Boolean(direct.id),'Friend can still register a genuinely new convert');
 await as(1);
 const fill={row:20,decision:'existing',memberId:ih.memberId,activityTeam:'Choir',fellowship:'Youth',stillInChurch:'yes'};
 const fillReq=id(++request);
 await imp('ihf',fill,fillReq);
 await imp('ihf',fill,fillReq);
 await db.exec('reset role');
 let filled=(await q('select activity_team,fellowship_group,still_in_church,born_again,ftf_group from care_member_profiles where member_id=$1',[ih.memberId]))[0];
 assert.deepEqual(filled,{activity_team:'Choir',fellowship_group:'Youth',still_in_church:'yes',born_again:'yes',ftf_group:'B'});
 ok(true,'matched IHF import fills unknown fields, preserves known answers and retries safely');
 await as(1);
 const empty={row:21,decision:'existing',memberId:ih.memberId,bornAgain:'not_recorded',stillInChurch:'not_recorded'};
 await imp('ihf',empty);
 await db.exec('reset role');
 assert.deepEqual((await q('select activity_team,fellowship_group,still_in_church,born_again,ftf_group from care_member_profiles where member_id=$1',[ih.memberId]))[0],filled);
 ok(true,'empty or unknown import answers never erase known profile details');
 for(const [key,value] of [['activityTeam','Ushering'],['fellowship','Other'],['bornAgain','no'],['stillInChurch','no'],['group','A'],['enteredIhfOn','2026-11-11']]) {
  await as(1);
  await assert.rejects(imp('ihf',{row:22,decision:'existing',memberId:ih.memberId,[key]:value}),e=>e.code==='22023' && /differs from this import/.test(e.message));
 }
 ok(true,'conflicting known answers rejected clearly for all six profile fields');
 await as(1);
 const atomic=id(++request);
 await assert.rejects(imp('ihf',{row:23,decision:'existing',memberId:ih.memberId,activityTeam:'Other',remarks:'Must not leak into notes'},atomic),/differs from this import/);
 await db.exec('reset role');
 ok((await q('select count(*)::int n from care_private.import_requests where request_id=$1',[atomic]))[0].n===0 && !(await q('select practical_notes from care_member_profiles where member_id=$1',[ih.memberId]))[0].practical_notes.includes('Must not leak'),'conflict rolls back the entire row and does not consume its retry key');
 await as(1);
 await imp('ihf',{row:23,decision:'existing',memberId:ih.memberId,activityTeam:'Choir'},atomic);
 ok(true,'corrected conflict can be retried with the same request key');
 await as(3);
 await assert.rejects(imp('ihf',{row:24,decision:'existing',memberId:ih.memberId}),e=>e.code==='42501');
 ok(true,'import remains Coordinator-only after function replacement');
 await db.exec('reset role');
 await q('insert into care_member_profiles(member_id,updated_by) values($1,$2) on conflict do nothing',[id(901),id(1)]);
 await as(1);
 await imp('ihf',{row:25,decision:'existing',memberId:id(901),bornAgain:'yes',stillInChurch:'no',group:'A',enteredIhfOn:'2026-09-06'});
 await db.exec('reset role');
 const facts=(await q('select born_again,still_in_church,ftf_group,entered_ihf_on::text d from care_member_profiles where member_id=$1',[id(901)]))[0];
 assert.deepEqual(facts,{born_again:'yes',still_in_church:'no',ftf_group:'A',d:'2026-09-06'});
 ok(true,'existing blank profile receives known statuses, group and IHF entry date');
 await q("insert into care_journey_roles(user_id,capability,granted_by) values($1,'foundation',$2) on conflict do nothing",[id(3),id(1)]);
 await as(3);
 await assert.rejects(cw(3,'start',{memberId:id(902)}),e=>e.code==='42501');
 ok(true,'additional foundation role cannot bypass Friend assignment scope');
 await db.exec('reset role');
 const verification=await db.query(await readFile('docs/v4.18.1/VERIFY.sql','utf8').then(s=>s.slice(0,s.indexOf('-- Should be zero'))));
 ok(verification.rows.length===3 && verification.rows.every(r=>r.passed===true),'read-only verification detects all three deployed function fixes');
}finally{await db.close();}
