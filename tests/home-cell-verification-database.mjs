import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { basename } from "node:path";
import { randomUUID as uuid } from "node:crypto";

const db = new PGlite();
const q = async (sql, args=[]) => (await db.query(sql,args)).rows;
const first = async (...args) => (await q(...args))[0];
const [admin, leader, other, areaLeader, coord, pin, member, second, area, cell, sibling, placement, outside] =
  Array.from({length:13}, () => uuid());
const call = async (actor,action="detail",id=placement,data={}) =>
  (await first("select public.hco_member_verification($1,$2,$3,$4::jsonb) as result",
    [actor,action,id,JSON.stringify(data)])).result;
const deny = (promise,code="42501") => assert.rejects(promise, e=>e.code===code);
const sql = f => readFileSync(f,"utf8").replace("CREATE EXTENSION IF NOT EXISTS pgcrypto;", "");
try {
  await db.exec(`
    create role anon;create role authenticated;create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key,phone text,email text,raw_app_meta_data jsonb default '{}');
    create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;
    grant usage on schema auth to anon,authenticated,service_role;
    grant execute on all functions in schema auth to anon,authenticated,service_role;`);
  const files=["tests/fixtures","supabase"].flatMap(dir=>readdirSync(dir)
    .filter(f=>/^\d{3}_.*\.sql$/.test(f) && Number(f.slice(0,3))<=54)
    .map(f=>dir+"/"+f)).sort((a,b)=>basename(a).localeCompare(basename(b)));
  for (const file of files) {
    if (basename(file).startsWith("017_")) {
      for (const u of [admin,leader,other,areaLeader,coord,pin]) await q("insert into auth.users(id) values($1)",[u]);
      await q("insert into care_staff(user_id,display_name,role) values($1,'Test','administrator')",[admin]);
    }
    await db.exec(sql(file));
  }
  await db.exec(sql("supabase/054_home_cell_member_verification.sql"));
  console.log("PASS migration applied twice");
  await q("insert into hco_areas(id,name) values($1,'Example Area')",[area]);
  await q("insert into hco_cells(id,area_id,name) values($1,$2,'Example A'),($3,$2,'Example B')",[cell,area,sibling]);
  await q(`insert into hco_assignments(user_id,role,cell_id,area_id) values
    ($1,'cell_leader',$2,null),($3,'cell_leader',$4,null),($5,'area_leader',null,$6),($7,'coordinator',null,null)`,
    [leader,cell,other,sibling,areaLeader,area,coord]);
  await q(`insert into care_members(id,surname,other_names,status,phone) values
    ($1,'Example','Ada','new_member',null),($2,'Example','Joe','new_member','+2348015550123')`,[member,second]);
  await q("insert into hco_member_cells(id,member_id,cell_id) values($1,$2,$3),($4,$5,$6)",[placement,member,cell,outside,second,sibling]);
  const prefs=()=>first("select * from care_preferences where member_id=$1",[member]);
  const before = await prefs();
  for (const role of ["anon","authenticated"]) {
    await db.exec("set role "+role);
    await deny(call(leader));
    await deny(q("select * from hco_member_checks"));
    await db.exec("reset role");
  }
  await db.exec("set role service_role");
  const initial = await call(leader);
  const valid = {...initial,attending:"yes",birthday:"02-29",address:"Example Street",occupation:"Teacher",other_names:"Ada Joy"};
  for(const who of [other,areaLeader,coord,admin]) {
    await deny(call(who));
    await deny(call(who,"save",placement,valid));
  }
  await deny(call(leader,"detail",outside));
  await deny(call(leader,"save",outside,valid));
  await deny(call(leader,"progress"));
  await deny(call(areaLeader,"progress"));
  assert.deepEqual(await call(leader,"list"),[{id:placement,verified:false,needs_phone:true}]);
  console.log("PASS server-only, role and cell boundaries");
  const save = fields=>call(leader,"save",placement,fields);
  for(const bad of [{status:"member"},{email:"invalid"},{birthday:"02-30"},{phone:"123"},{phone:"+2348000000"},
      {birthday:"01-"},{other_names:"  "},{attending:"maybe"},{phone:null},{address:"x".repeat(601)}])
    await deny(save({...valid,...bad}),"22023");
  await deny(save({...valid,phone:"0801 555 0123"}),"23505");
  assert.deepEqual(await call(leader),initial);
  assert.equal((await save(valid)).verified,true);
  await deny(save(valid),"40001");
  const saved=await call(leader);
  assert.equal(saved.birthday,"02-29");
  assert.equal(saved.address,valid.address);
  assert.equal(saved.other_names,valid.other_names);
  assert.equal(saved.phone,"");
  assert.equal((await save({...saved,attending:"unknown"})).verified,false);
  await deny(save(saved),"40001");
  const later=await save({...await call(leader),phone:"0801 555 0189",attending:"no"});
  assert.equal(later.phone,"+2348015550189");
  assert.equal(later.verified,true);
  console.log("PASS validation, duplicate phones, leap day, missing contacts, later correction, pending and stale forms");
  const summary=async()=> (await call(coord,"progress")).find(c=>c.cell_id===cell);
  assert.deepEqual(await summary(),{cell_id:cell,cell_name:"Example A",area_name:"Example Area",total:1,verified:1,stopped:1,missing_phone:0});
  await db.exec("reset role");
  assert.deepEqual(before,await prefs());
  assert.equal((await first("select status from care_members where id=$1",[member])).status,"new_member");
  const events=await q("select * from hco_audit where actor_id=$1 and action like 'member_%'",[leader]);
  assert.equal(events.length,3);
  assert(!JSON.stringify(events).includes("Example Street"));
  assert.equal((await first("select count(*)::int n from hco_attendance where member_id=$1",[member])).n,0);
  console.log("PASS coordinator totals only, audit and preserved consent, status, attendance");
  await q("insert into hco_assignments(user_id,role,area_id) values($1,'area_leader',$2)",[leader,area]);
  assert.equal((await call(leader,"list")).length,1);
  await deny(call(leader,"detail",outside));
  await deny(call(leader,"save",outside,valid));
  await q("update hco_cells set is_active=false where id=$1",[cell]);
  await deny(call(leader));
  await q("update hco_cells set is_active=true where id=$1",[cell]);
  await q("update hco_areas set is_active=false where id=$1",[area]);
  await deny(call(leader));
  await q("update hco_areas set is_active=true where id=$1",[area]);
  console.log("PASS inactive cell/area and dual-role Area Leader limited to own cell");
  const open=await call(leader);
  await q("update care_members set surname='Changed' where id=$1",[member]);
  await deny(save(open),"40001");
  assert.equal((await summary()).verified,0);
  await q("insert into hco_cell_logins(owner_id,leader_user_id) values($1,$2)",[leader,pin]);
  await q("select hco_cell_login_sync($1)",[pin]);
  await q("insert into hco_assignments(user_id,role) values($1,'coordinator')",[leader]);
  await deny(call(leader));
  await deny(call(pin,"progress"));
  await call(pin,"save",placement,{...await call(pin),attending:"yes"});
  assert((await call(leader,"progress")).some(r=>r.cell_id===cell && r.verified===1));
  await q("delete from hco_assignments where user_id=$1 and role='coordinator'",[leader]);
  console.log("PASS Coordinator password role is read-only; linked PIN can verify but cannot view progress");
  await q("insert into hco_access(user_id,suspended_at) values($1,now())",[leader]);
  await deny(call(pin));
  await deny(call(leader));
  await q("delete from hco_access where user_id=$1",[leader]);
  await q("update hco_assignments set active=false where user_id=$1",[leader]);
  await deny(call(pin));
  await deny(call(leader));
  await q("update hco_assignments set active=true where user_id=$1",[leader]);
  const form=await call(leader);
  await q("update hco_member_cells set active=false,left_at=now() where id=$1",[placement]);
  await deny(save(form));
  assert.equal((await summary()).total,0);
  await q("update hco_member_cells set active=true,left_at=null,joined_at=now() where id=$1",[placement]);
  await deny(save(form),"40001");
  assert.equal((await summary()).verified,0);
  await q("update care_members set archived_at=now() where id=$1",[member]);
  await deny(call(leader));
  assert.deepEqual(await call(leader,"list"),[]);
  assert.equal((await summary()).total,0);
  console.log("PASS external edits, separate PIN, suspension, revocation, transfer, return and archive");
} finally { await db.close(); }
