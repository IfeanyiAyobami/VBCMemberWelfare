// 4.26.3 · migration 064: a Church Office administrator can search Church Members from Home Cell
// Leaders & access (Home Cell lane), like a Coordinator. Office-lane rules (MFA, roster) are unchanged.
import { fixture } from "./member-portal-fixture.mjs";
import { readFileSync } from "node:fs";
import { randomUUID as id } from "node:crypto";
import assert from "node:assert/strict";
const { db, q, first, member } = await fixture();
try {
  const run = async (f) => db.exec(readFileSync("supabase/" + f, "utf8"));
  for (const f of ["058_care_workspace.sql", "059_care_actions.sql", "060_worker_reconciliation.sql"]) await run(f);
  const admin = (await first("select user_id from care_staff where role='administrator'")).user_id;
  const as = async (u, strong = false) => {
    await db.exec("reset role;set role authenticated");
    await q("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [u, JSON.stringify({ aal: strong ? "aal2" : "aal1" })]);
  };
  const call = async (op, data = {}) => (await first("select vbc_reconcile($1,$2) r", [op, data])).r;
  const denied = (fn) => assert.rejects(fn, (e) => e.code === "42501");
  const name = (await first("select other_names from care_members where id=$1", [member])).other_names;
  const term = String(name).slice(0, 3);

  await as(admin);
  await denied(() => call("find", { scope: "home", query: term })); // the bug, before 064
  await db.exec("reset role");
  await run("064_admin_home_member_search.sql");
  await run("064_admin_home_member_search.sql"); // safe to re-run

  await as(admin); // no MFA needed in the Home Cell lane, same as a Coordinator
  assert.ok((await call("find", { scope: "home", query: term })).some((x) => x.id === member), "the administrator finds the member");
  assert.equal((await call("list")).verify, true, "the Church Office roster still asks for MFA");
  await denied(() => call("list", { scope: "home" }));
  await denied(() => call("cells", { scope: "home" }));

  await db.exec("reset role");
  const other = id();
  await q("insert into auth.users(id) values($1)", [other]);
  await q("insert into care_staff(user_id,display_name,role)values($1,'Example','followup_worker')", [other]);
  await as(other);
  await denied(() => call("find", { scope: "home", query: term })); // still refused for people with no Home Cell role
  console.log("PASS 064: Church Office administrator searches Church Members in Home Cell; MFA roster and non-Home Cell staff unchanged");
} finally {
  await db.close();
}
