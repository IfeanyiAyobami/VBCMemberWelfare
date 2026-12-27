import { fixture } from "./member-portal-fixture.mjs";
import { readFileSync } from "node:fs";
import { randomUUID as id } from "node:crypto";
import assert from "node:assert/strict";
const { db, q, first, member, second, visitor } = await fixture();
try {
  const run = async (f) => db.exec(readFileSync("supabase/" + f, "utf8"));
  await run("058_care_workspace.sql");
  await run("059_care_actions.sql");
  await run("059_care_actions.sql");
  const admin = (
    await first("select user_id from care_staff where role='administrator'")
  ).user_id;
  const worker = id(),
    outside = id();
  for (const user of [worker, outside]) {
    await q("insert into auth.users(id) values($1)", [user]);
    await q(
      "insert into care_staff(user_id,display_name,role)values($1,'Example','followup_worker')",
      [user],
    );
    await q(
      "insert into care_journey_roles(user_id,capability) values($1,'friend')",
      [user],
    );
  }
  await q("update care_journeys set assigned_to=$1 where member_id=$2", [
    worker,
    visitor,
  ]);
  await q(
    "update care_preferences set contact_consent=true where member_id=$1",
    [visitor],
  );
  const as = async (u, strong = false) => {
    await db.exec("reset role;set role authenticated");
    await q(
      "select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",
      [u, JSON.stringify({ aal: strong ? "aal2" : "aal1" })],
    );
  };
  const act = async (op, data = {}) =>
    (await first("select vbc_actions($1,$2) r", [op, data])).r;
  const denied = async (fn) => assert.rejects(fn, (e) => e.code === "42501");
  await db.exec(
    "reset role;update care_private.actions_policy set enabled=false",
  );
  const family = {
    person: member,
    other: second,
    value: "Siblings",
    reason: "Confirmed by both",
    request: id(),
  };
  await as(admin, true);
  await denied(act("household", family));
  await db.exec(
    "reset role;update care_private.actions_policy set enabled=true",
  );
  await as(admin);
  await denied(act("household", family));
  await as(admin, true);
  await act("household", family);
  await act("household", family);
  assert.equal((await act("case", { person: member })).links.length, 1);
  await act("unlink", { ...family, request: id() });
  assert.equal((await act("case", { person: member })).links.length, 0);
  assert.deepEqual(await act("rows"), []);
  assert.equal((await act("board")).strong, true);
  const visit = {
    person: visitor,
    lane: "visitors",
    ref: visitor,
    method: "Home visit",
    value: "Reached",
    request: id(),
  };
  await as(outside);
  await denied(act("visit", visit));
  await as(worker);
  await denied(act("case", { person: member }));
  await assert.rejects(act("visit", visit), /SAFETY_REQUIRED/);
  await as(admin, true);
  await act("safety", {
    person: visitor,
    value: "Guardian only",
    reason: "Verified by office",
    request: id(),
  });
  await as(worker);
  await assert.rejects(
    act("visit", { ...visit, method: "Call" }),
    /SAFETY_REQUIRED/,
  );
  await assert.rejects(
    act("visit", { ...visit, guardian: true }),
    /VISIT_PERMISSION/,
  );
  const d = (await first("select (current_date+2)::text d")).d;
  await act("visit", {
    ...visit,
    guardian: true,
    method: "Call",
    value: "No answer",
    due: d,
  });
  const task = (await act("board")).work[0];
  assert.equal(task.person, visitor);
  await db.exec("reset role");
  await q("update care_journeys set assigned_to=$1 where member_id=$2", [
    outside,
    visitor,
  ]);
  await as(worker);
  assert.equal((await act("board")).work.length, 0);
  await denied(act("done", { ...visit, request: id(), task: task.id }));
  await as(outside);
  assert.equal((await act("board")).work[0].id, task.id);
  await act("done", { ...visit, request: id(), task: task.id });
  assert.equal((await act("board")).work.length, 0);
  await denied(q("select vbc_cell_inbox($1,'list','{}')", [worker]));
  await db.exec("reset role");
  const friend = id();
  await q("insert into auth.users(id) values($1)", [friend]);
  await q(
    "select vbc_member_friend($1,$2,'Ada Example','ada@example.com','+2348015550101','test-only',$3)",
    [admin, friend, member],
  );
  assert.equal(
    (
      await first(
        "select user_id from care_private.friend_links where member_id=$1",
        [member],
      )
    ).user_id,
    friend,
  );
  await q(
    "update care_journeys set official_joined_on=current_date,assigned_to=$1,legacy_member=false where member_id=$2",
    [worker, member],
  );
  await q(
    "update care_preferences set contact_consent=true where member_id=$1",
    [member],
  );
  const cv = (
    await first(
      "insert into care_convert_journeys(member_id,counsellor_id,age_recorded)values($1,$2,17) returning id",
      [member, worker],
    )
  ).id;
  await denied(
    q(
      "insert into care_convert_events(journey_id,kind,outcome,actor)values($1,'checkup','reached',$2)",
      [cv, worker],
    ),
  );
  await as(admin, true);
  await act("pause_reminders", { request: id(), reason: "Review delivery" });
  assert.equal((await act("board")).reminders, false);
  await assert.rejects(
    act("safety", {
      request: id(),
      person: member,
      value: "Adult verified",
      reason: "Wrong status",
    }),
    (e) => e.code === "22023",
  );
  await act("safety", {
    request: id(),
    person: member,
    value: "Guardian only",
    reason: "Test verified",
  });
  await as(worker);
  await act("basics", {
    person: member,
    lane: "ihf",
    ref: member,
    request: id(),
    value: "Offered",
    guardian: true,
  });
  await act("basics", {
    person: member,
    lane: "converts",
    ref: cv,
    request: id(),
    value: "Shared",
    guardian: true,
  });
  const basics = (await act("case", { person: member })).events.filter(
    (e) => e.kind === "basics",
  );
  assert.equal(basics.find((e) => e.lane === "ihf").value, "Offered");
  assert.equal(basics.find((e) => e.lane === "converts").value, "Shared");
  await db.exec("reset role");
  const web = id();
  for (let i = 0; i < 2; i++)
    await q("select vbc_web_member($1,$2)", [
      web,
      { name: "Example Test", contact: "test@example.com" },
    ]);
  await as(admin, true);
  assert.equal((await act("board")).open, 1);
  await act("review", {
    ref: web,
    request: id(),
    reason: "Checked contact",
    value: "Matched existing member",
    person: member,
  });
  assert.equal((await act("board")).open, 0);
  await db.exec("reset role");
  assert.equal(
    (await first("select member_id from care_private.inbox where id=$1", [web]))
      .member_id,
    member,
  );
  const token = "d".repeat(64);
  await q(
    "insert into care_private.portal_accounts(member_id,contact,pin_hash,session_hash,expires_at) values($1,'ada@example.com',$2,$3,now()+interval '1 day')",
    [member, "0".repeat(32) + ":" + "1".repeat(128), token],
  );
  const correction = id();
  await denied(
    q("select vbc_request_update($1,$2,$3)", [
      "e".repeat(64),
      correction,
      { field: "Address", value: "Test only" },
    ]),
  );
  for (let i = 0; i < 2; i++)
    assert.equal(
      (
        await first("select vbc_request_update($1,$2,$3) outbox", [
          token,
          correction,
          { field: "Address", value: "Test only", memberId: second },
        ])
      ).outbox.items.length,
      1,
    );
  assert.equal(
    (
      await first("select member_id from care_private.inbox where id=$1", [
        correction,
      ])
    ).member_id,
    member,
  );
  const cell = (await first("select id from hco_cells where name='Test Cell'"))
    .id;
  await q(
    "insert into hco_assignments(user_id,cell_id,role)values($1,$2,'cell_leader')",
    [worker, cell],
  );
  await q("update hco_member_cells set joined_at=now()-interval '40 days'");
  const cellInbox = async (u, op, p = {}) =>
    (await first("select vbc_cell_inbox($1,$2,$3) v", [u, op, p])).v;
  const placement = (
    await first(
      "insert into hco_assignment_queue(member_id,source,status,assigned_cell_id,decided_by)values($1,'staff_added','assigned',$2,$3) returning id",
      [member, cell, admin],
    )
  ).id;
  await q(
    "insert into hco_assignment_notices(queue_id,recipient_user,role,cell_id)values($1,$2,'cell_leader',$3) on conflict do nothing",
    [placement, worker, cell],
  );
  const notice = (await cellInbox(worker, "list")).notices[0];
  assert.ok(notice?.id);
  await denied(cellInbox(outside, "ack", notice));
  await denied(cellInbox(worker, "handoffs"));
  await cellInbox(worker, "ack", notice);
  assert.ok((await cellInbox(admin, "handoffs"))[0].acked);
  assert.equal((await cellInbox(worker, "list")).notices.length, 0);
  for (const days of [14, 7]) {
    const mt = (
      await first(
        "insert into hco_meetings(cell_id,meeting_date,status,submitted_by)values($1,current_date-$2::int,'submitted',$3) returning id",
        [cell, days, worker],
      )
    ).id;
    await q(
      "insert into hco_attendance(meeting_id,member_id,status)values($1,$2,'absent')",
      [mt, member],
    );
    assert.equal(
      (await cellInbox(worker, "list")).checks.length,
      days === 14 ? 0 : 1,
    );
  }
  assert.equal((await cellInbox(admin, "routes"))[0].reviewer, admin);
  const ch = (await cellInbox(worker, "list")).checks[0];
  await denied(cellInbox(outside, "check", { ...ch, outcome: "Reached" }));
  await cellInbox(worker, "check", { ...ch, outcome: "Reached" });
  assert.equal((await cellInbox(worker, "list")).checks.length, 0);
  console.log(
    "PASS 059: rerun, access mode, MFA, household, scope, safety, tasks, request replay, routing, missed meetings",
  );
} catch (e) {
  console.error(e.stack, e.code, e.message, e.where, e.position, e.detail);
  process.exitCode = 1;
} finally {
  await db.close();
}
