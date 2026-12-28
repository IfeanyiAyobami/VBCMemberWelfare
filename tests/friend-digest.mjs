import { run } from "../netlify/functions/friend-digest.mjs";
import assert from "node:assert/strict";
const env = { CONTEXT: "production", WHATSAPP_GRAPH_VERSION: "v23.0", WHATSAPP_PHONE_NUMBER_ID: "123", WHATSAPP_ACCESS_TOKEN: "mock", NEXT_PUBLIC_SUPABASE_URL: "https://test.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "mock" };
for (const outcome of ["accepted", "rejected", "unknown"]) {
  let sends = 0, finished = 0;
  await run(env, async (url, o) => {
    const body = JSON.parse(o.body);
    if (String(url).endsWith("vbc_claim_friend_digests")) return Response.json([{ recipient: "u", destination: "+2348000000000", waiting: 3, day: "2026-12-29" }]);
    if (String(url).includes("graph.facebook.com")) {
      sends++;
      assert.equal(body.template.name, "vbc_friend_daily_care");
      assert.equal(body.template.components[0].parameters[0].text, "3");
      assert.ok(!JSON.stringify(body).match(/[A-Z][a-z]+ [A-Z][a-z]+/), "No names in the message");
      if (outcome === "unknown") throw Error("timeout");
      return outcome === "accepted" ? Response.json({ messages: [{ id: "abc" }] }) : Response.json({ error: { code: 1 } }, { status: 400 });
    }
    assert.equal(body.p_state, outcome); finished++; return new Response();
  });
  assert.equal(sends, 1); assert.equal(finished, 1);
}
for (const change of [{ CONTEXT: "deploy-preview" }, { WHATSAPP_ACCESS_TOKEN: "" }]) await run({ ...env, ...change }, () => assert.fail());
console.log("PASS friend digest: one templated message per Friend, no names, unclear outcomes not resent, off outside production");
