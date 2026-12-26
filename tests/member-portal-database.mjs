import assert from "node:assert/strict";
import { fixture } from "./member-portal-fixture.mjs";
const { db, q, member, visitor, first } = await fixture();
const contact = "ada@example.com",
  purpose = "activate",
  proof = "a".repeat(64),
  ticket = "b".repeat(64),
  pinHash = "0".repeat(32) + ":" + "1".repeat(128),
  session = "c".repeat(64);
const rpc = async (action, params = {}) =>
  (
    await first("select public.vbc_portal($1,$2) as result", [
      action,
      JSON.stringify({ contact, purpose, proof, ...params }),
    ])
  ).result;
try {
  console.log("PASS repeat migration, browser access denied");
  for (const other of ["missing@example.com", "+2348015550103"])
    assert.equal(await rpc("issue", { contact: other }), null);
  await q(
    "insert into care_member_profiles(member_id,alt_contact) values($1,'Shares phone 08015550101')",
    [visitor],
  );
  assert.equal(await rpc("issue", { contact: "+2348015550101" }), null);
  await q("insert into care_private.portal_holds values($1)", [member]);
  assert.equal(await rpc("issue"), null);
  await q("delete from care_private.portal_holds");
  assert.equal(await rpc("save", { pinHash }), null);
  assert.equal(await rpc("issue"), true);
  assert.equal(await rpc("issue"), null);
  assert.equal(await rpc("save", { pinHash }), null);
  for (let i = 0; i < 5; i++)
    assert.equal(await rpc("verify", { proof: session, ticket }), null);
  assert.equal(await rpc("verify", { ticket }), null);
  await q(
    "update care_private.portal_codes set issued_at=now()-interval '2 minutes'",
  );
  assert.equal(await rpc("issue"), true);
  await q(
    "update care_private.portal_codes set expires_at=now()-interval '1 minute'",
  );
  assert.equal(await rpc("verify", { ticket }), null);
  await q("delete from care_private.portal_codes");
  console.log(
    "PASS unknown, visitor, known shared, hold, issue cooldown, attempts and expiry",
  );
  async function verify(why) {
    assert.equal(await rpc("issue", { purpose: why }), true);
    assert.equal(await rpc("verify", { purpose: why, ticket }), true);
    assert.equal(await rpc("verify", { purpose: why, ticket }), null);
    assert.equal(
      await rpc("save", { purpose: why, proof: ticket, pinHash }),
      true,
    );
    assert.equal(
      await rpc("save", { purpose: why, proof: ticket, pinHash }),
      null,
    );
  }
  await verify(purpose);
  assert.equal(await rpc("issue"), null);
  assert.equal(
    await rpc("issue", { contact: "+2348015550101", purpose: "reset" }),
    null,
  );
  const { revision } = await rpc("login");
  for (let i = 0; i < 5; i++) await rpc("finish", { revision });
  assert.equal(await rpc("login"), null);
  assert.equal(await rpc("finish", { revision, session }), null);
  await q(
    "update care_private.portal_accounts set locked_until=now()-interval '1 second'",
  );
  assert.equal(await rpc("finish", { revision, session }), true);
  assert.deepEqual(await rpc("me", { session, contact: "+2348015550102" }), {
    name: "Ada Example",
    cell: "Test Cell",
    channel: "Email",
  });
  await verify("reset");
  assert.equal(await rpc("me", { session }), null);
  assert.equal(await rpc("finish", { revision, session }), null);
  console.log(
    "PASS one-time verification, reset isolation, lockout, own data, old sessions and racing sign-in rejected",
  );
  const current = await rpc("login");
  assert.equal(
    await rpc("finish", { revision: current.revision, session }),
    true,
  );
  await q("insert into care_private.portal_holds values($1)", [member]);
  assert.equal(await rpc("login"), null);
  await q("delete from care_private.portal_holds where member_id=$1", [member]);
  assert.equal(await rpc("me", { session }), null);
  const fresh = await rpc("login");
  assert.equal(
    await rpc("finish", { revision: fresh.revision, session }),
    true,
  );
  await q("update care_members set email='other@example.com' where id=$1", [
    member,
  ]);
  assert.equal(await rpc("me", { session }), null);
  assert.equal(
    await rpc("issue", { purpose: "reset", contact: "other@example.com" }),
    null,
  );
  await q("update care_members set email='ada@example.com' where id=$1", [
    member,
  ]);
  assert.equal(await rpc("login"), null);
  await q(
    "update care_members set archived_at=now() where phone='+2348015550102'",
  );
  assert.equal(await rpc("issue", { contact: "+2348015550102" }), null);
  assert.equal((await first("select count(*)::int n from auth.users")).n, 1);
  console.log(
    "PASS contact change, archive, no revival or staff account creation",
  );
} finally {
  await db.close();
}
