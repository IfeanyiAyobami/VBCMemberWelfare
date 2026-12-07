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


const m039 = fs.readFileSync(root + "/supabase/039_attendance_corrections_history.sql", "utf8");
await db.exec(m039);
await db.exec(m039);
ok(true, "039 applies twice after 037");


for (const name of ["040_attendance_register_preservation.sql"]) await db.exec(fs.readFileSync(root + "/supabase/" + name, "utf8"));
const m041 = fs.readFileSync(root + "/supabase/041_leader_pin_self_service.sql", "utf8");
await db.exec(m041);
await db.exec(m041);
ok(true, "041 applies twice after 040");

const uid = (n) => `92000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const H = (c) => c.repeat(32) + ":" + c.repeat(128);
const fails = async (fn, code) => { try { await fn(); return false; } catch (e) { return String(e.message).includes(code); } };
const one = async (sql, args) => (await db.query(sql, args)).rows[0];
const area = (await one(`insert into hco_areas(name) values('Mokola') returning id`)).id;
const cell = (await one(`insert into hco_cells(area_id,name,meeting_day) values($1,'Mokola Central',0) returning id`, [area])).id;

// A: leader-only account with a real email. B: phone-only leader. C: staff owner with a separate PIN identity.
const [A, B, Cowner, Cpin, coord] = [1, 2, 3, 4, 5].map(uid);
await db.query(`insert into auth.users(id,email,phone) values($1,'leader.a@example.test',null),($2,$6,'2348030000002'),($3,'owner.c@example.test',null),($4,$7,null),($5,'coord@example.test',null)`,
  [A, B, Cowner, Cpin, coord, B + "@home-cell.invalid", "cell-" + Cowner + "@home-cell.invalid"]);
await db.query(`insert into hco_phone_usernames(user_id,phone) values($1,'+2348030000002')`, [B]);
await db.query(`insert into hco_assignments(user_id,role,cell_id) values($1,'cell_leader',$4),($2,'cell_leader',$4),($3,'cell_leader',$4)`, [A, B, Cowner, cell]);
await db.query(`insert into hco_assignments(user_id,role) values($1,'coordinator'),($2,'coordinator')`, [Cowner, coord]);
await db.query(`insert into hco_cell_logins(owner_id,leader_user_id) values($1,$2)`, [Cowner, Cpin]);
await db.query(`select hco_cell_login_sync($1)`, [Cpin]);
for (const u of [A, B, Cpin]) await db.query(`insert into hco_leader_pin_accounts(user_id,pin_hash) values($1,$2)`, [u, H("a")]);

// Change own PIN
let r = (await one(`select hco_leader_pin_attempt_user($1) v`, [A])).v;
ok(r.user_id === A && r.pin_hash === H("a") && r.version, "Current-PIN check returns the stored hash and version for a signed-in leader");
ok((await one(`select hco_leader_pin_self_save($1,$2,$3) v`, [A, r.version, H("b")])).v === true, "Leader saves a new PIN after the current PIN check");
const saved = await one(`select pin_hash,failures,attempts from hco_leader_pin_accounts where user_id=$1`, [A]);
ok(saved.pin_hash === H("b") && saved.failures === 0 && saved.attempts === 0, "New PIN stored and counters reset");
ok(await fails(() => db.query(`select hco_leader_pin_self_save($1,$2,$3)`, [A, r.version, H("c")]), "HCO_PIN_CHANGED_ELSEWHERE"), "A stale current-PIN check can't save (PIN changed meanwhile)");
ok(await fails(() => db.query(`select hco_leader_pin_self_save($1,(select version from hco_leader_pin_accounts where user_id=$1),'1234')`, [A]), "HCO_PIN_INVALID_HASH"), "A plain PIN is never accepted as a hash");
ok((await one(`select count(*)::int n from hco_audit where target_user_id=$1 and action='leader_pin_changed_by_leader'`, [A])).n === 1, "Self-change is written to Activity history");
r = (await one(`select hco_leader_pin_attempt_user($1) v`, [Cpin])).v;
ok(r.user_id === Cpin, "Separate PIN identity of a staff member can change its own PIN");

// Lock-out applies to the current-PIN check too
for (let i = 0; i < 4; i++) await db.query(`select hco_leader_pin_attempt_user($1)`, [B]);
await db.query(`select hco_leader_pin_attempt_user($1)`, [B]);
ok((await one(`select hco_leader_pin_attempt_user($1) v`, [B])).v.locked === true, "Sixth current-PIN check within 15 minutes is refused");

// Forgotten PIN: who can get an email code
let t = (await one(`select hco_leader_pin_recovery_target('leader.a@example.test') v`)).v;
ok(t.user_id === A && t.email === "leader.a@example.test", "Leader with a real email gets a reset target");
t = (await one(`select hco_leader_pin_recovery_target('+2348030000002') v`)).v;
ok(t.user_id === B && t.email === null, "Phone-only leader gets no email (told to ask the coordinator)");
t = (await one(`select hco_leader_pin_recovery_target('owner.c@example.test') v`)).v;
ok(t.user_id === Cpin && t.email === "owner.c@example.test" && t.owner_id === Cowner, "Staff member's PIN identity resets through the owner's real email");
ok(Object.keys((await one(`select hco_leader_pin_recovery_target('nobody@example.test') v`)).v).length === 0, "Unknown identifier returns nothing");
ok(Object.keys((await one(`select hco_leader_pin_recovery_target('coord@example.test') v`)).v).length === 0, "Coordinator without a PIN account returns nothing");

// Reset after the code: clears the lock, signs out other devices, writes history
await db.query(`update hco_leader_pin_accounts set failures=20 where user_id=$1`, [B]);
ok((await one(`select hco_leader_pin_recover_save($1,$2) v`, [B, H("d")])).v === true, "Reset saves the new PIN");
const b2 = await one(`select pin_hash,failures from hco_leader_pin_accounts where user_id=$1`, [B]);
ok(b2.pin_hash === H("d") && b2.failures === 0, "Reset clears a 20-failure lock");
ok((await one(`select session_revoked_after is not null v from hco_access where user_id=$1`, [B])).v === true, "Reset signs the PIN identity out on other devices");
ok((await one(`select count(*)::int n from hco_audit where target_user_id=$1 and action='leader_pin_reset_by_email'`, [B])).n === 1, "Reset is written to Activity history");

// Suspended leaders can do neither
await db.query(`insert into hco_access(user_id,suspended_at) values($1,now()) on conflict(user_id) do update set suspended_at=now()`, [A]);
ok(await fails(() => db.query(`select hco_leader_pin_self_save($1,(select version from hco_leader_pin_accounts where user_id=$1),$2)`, [A, H("e")]), "HCO_PIN_NOT_ALLOWED"), "Suspended leader can't change a PIN");
ok(await fails(() => db.query(`select hco_leader_pin_recover_save($1,$2)`, [A, H("e")]), "HCO_PIN_NOT_ALLOWED"), "Suspended leader can't reset a PIN");
ok(Object.keys((await one(`select hco_leader_pin_recovery_target('leader.a@example.test') v`)).v).length === 0, "Suspended leader gets no reset target");

// Server-only
for (const fn of ["hco_leader_pin_attempt_user(uuid)", "hco_leader_pin_self_save(uuid,uuid,text)", "hco_leader_pin_recovery_target(text)", "hco_leader_pin_recover_save(uuid,text)"])
  ok((await one(`select has_function_privilege('authenticated','public.${fn}','execute') v`)).v === false && (await one(`select has_function_privilege('anon','public.${fn}','execute') v`)).v === false, `${fn.split("(")[0]} is closed to browser keys`);
console.log(`${count} v4.15 self-service PIN checks passed`);
