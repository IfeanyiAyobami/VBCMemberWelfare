// Run after a build with the 54399 fixture config. Local-only delivery capture.
import { fixture } from "./member-portal-fixture.mjs";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "playwright";
import assert from "node:assert/strict";

import { readFileSync } from "node:fs";
const { db, first } = await fixture();
await db.exec(readFileSync("supabase/058_care_workspace.sql", "utf8"));
await db.exec(readFileSync("supabase/059_care_actions.sql", "utf8"));
const origin = "http://localhost:3195",
  api = origin + "/api/member";
const messages = [];
const server = createServer(async (req, res) => {
  try {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const b = JSON.parse(raw);
    const args = {
      hco_rate_limit: [
        "select hco_rate_limit($1,$2,$3) r",
        [b.p_bucket, b.p_limit, b.p_window],
      ],
      vbc_web_member: ["select vbc_web_member($1,$2) r", [b.rid, b.payload]],
      vbc_request_update: [
        "select vbc_request_update($1,$2,$3) r",
        [b.digest, b.rid, b.body],
      ],
      vbc_my_progress: ["select vbc_my_progress($1) r", [b.session_digest]],
      vbc_portal: [
        "select vbc_portal($1,$2) r",
        [b.p_action, JSON.stringify(b.p)],
      ],
      vbc_portal_delivery: ["select vbc_portal_delivery($1) r", [b.p_sms]],
    };
    let result;
    if (req.url.startsWith("/v3/")) {
      messages.push({ path: req.url, ...b });
      result = { messageId: "fixture" };
    } else {
      const command = args[req.url.split("/").pop()];
      if (!command) throw Error("Unexpected mock path");
      result = (await first(...command)).r;
    }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(result));
  } catch (e) {
    if (e.code === "23505") {
      res.writeHead(409, { "content-type": "application/json" });
      res.end(JSON.stringify({ code: e.code, message: "Duplicate reference" }));
      return;
    }
    console.error(e.message);
    res.writeHead(500);
    res.end();
  }
});
server.listen(54399, "127.0.0.1");
await once(server, "listening");
const shim =
  'const f=globalThis.fetch;globalThis.fetch=(url,opts)=>{const u=new URL(url.url||url);if(u.hostname==="api.brevo.com") return f("http://127.0.0.1:54399"+u.pathname,opts);if(!["127.0.0.1","localhost"].includes(u.hostname))throw Error("non-local URL");return f(url,opts)};';
const child = spawn(
  process.execPath,
  [
    "--import",
    "data:text/javascript;base64," + Buffer.from(shim).toString("base64"),
    "node_modules/next/dist/bin/next",
    "start",
    "-p",
    "3195",
    "-H",
    "127.0.0.1",
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      VBC_MEMBER_CARE_GATEWAY_TOKEN: "fixture-only-website-token-059-for-tests",
      VBC_MEMBER_CARE_GATEWAY_ENABLED: "true",
      APP_ORIGIN: origin,
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54399",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture_0123456789",
      SUPABASE_SERVICE_ROLE_KEY:
        "fixture-only-key-for-member-tests-not-for-deployment",
    },
  },
);
let browser;
try {
  for (let n = 0; n < 60; n++) {
    try {
      if ((await fetch(api)).ok) break;
    } catch {}
    await wait(250);
  }
  assert.equal(
    (
      await fetch(api, {
        method: "POST",
        headers: { Origin: "https://other.example" },
      })
    ).status,
    403,
  );
  const intake = origin + "/api/integrations/wordpress/membership";
  const submission = {
    name: "Test Member",
    contact: "test@example.org",
    reference: crypto.randomUUID(),
  };
  const submit = (data, token = "fixture-only-website-token-059-for-tests") =>
    fetch(intake, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token,
      },
      body: JSON.stringify(data),
    }).then((r) => r.status);
  assert.equal(await submit(submission, "wrong"), 403);
  assert.equal(await submit(submission), 200);
  assert.equal(await submit(submission), 200);
  assert.equal(await submit({ ...submission, name: "Another name" }), 409);
  assert.equal(
    (
      await first(
        "select count(*)::int n from care_private.inbox where channel='membership form'",
      )
    ).n,
    1,
  );
  console.log("PASS website receipt and replay");
  browser = await chromium.launch({
    executablePath: process.env.HCO_CHROMIUM_PATH || undefined,
  });
  const page = await browser.newPage({ viewport: { width: 320, height: 760 } });
  page.setDefaultTimeout(6500);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const fill = (name, value) =>
    page.locator('input[name="' + name + '"]').fill(value);
  const fit = async () =>
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
  await page.goto(origin + "/member");
  await page.locator("fieldset:enabled").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await fit();
  if (process.argv.includes("--screens"))
    await page.screenshot({ path: "../light.png", fullPage: true });
  for (const [idx, contact] of [
    "Ada@Example.com",
    "08015550102",
    "ada@example.com",
  ].entries()) {
    const reset = idx === 2,
      pin = reset ? "0482" : "0381";
    if (idx === 1) {
      await page.setViewportSize({ width: 390, height: 844 });
      await click("Switch to dark mode");
      if (process.argv.includes("--screens"))
        await page.screenshot({ path: "../dark.png", fullPage: true });
    }
    await click(reset ? "Forgot your PIN?" : "Activate my account");
    await fill("identifier", contact);
    await click("Send verification code");
    await page.locator('[name="code"]').waitFor();
    await fit();
    for (let i = 0; i < 50 && !messages[idx]; i++) await wait(100);
    const msg = messages[idx];
    assert.ok(msg, "Test provider did not receive the code");
    assert.equal(
      msg.path,
      idx === 1 ? "/v3/transactionalSMS/send" : "/v3/smtp/email",
    );
    assert.equal(
      msg.recipient || msg.to[0].email,
      idx === 1 ? "2348015550102" : "ada@example.com",
    );
    const code = (msg.content || msg.textContent).match(/\b\d{6}\b/)[0];
    await fill("code", code === "000000" ? "111111" : "000000");
    await click("Verify code");
    await page.getByRole("alert").filter({ hasText: /\S/ }).first().waitFor();
    await fill("code", code);
    await click("Verify code");
    await fill("pin", "1111");
    await fill("confirm", "1111");
    await click(reset ? "Save new PIN" : "Activate my account");
    await page.getByRole("alert").filter({ hasText: /\S/ }).first().waitFor();
    await fill("pin", pin);
    await fill("confirm", pin);
    await fit();
    await click(reset ? "Save new PIN" : "Activate my account");
    await click("Go to sign-in");
    if (reset) {
      await fill("pin", "0381");
      await click("Sign in");
      await page.getByRole("alert").filter({ hasText: /\S/ }).first().waitFor();
    }
    await fill("pin", pin);
    if (idx === 0) await page.getByRole("checkbox").check();
    await click("Sign in");
    await page
      .getByText(idx === 1 ? "Welcome, Sam Example" : "Welcome, Ada Example")
      .waitFor();
    await fit();
    await page.getByText("My progress", { exact: true }).waitFor();
    await page
      .getByText("Recent Home Cell attendance", { exact: true })
      .click({ timeout: 5000 });
    await page.getByText("Contact preferences", { exact: true }).click();
    assert.ok((await page.locator(".mp-progress details[open]").count()) === 2);
    assert.equal((await page.request.get(api + "/progress")).status(), 200);
    await fit();
    await page
      .getByText("Request a correction", { exact: true })
      .click({ timeout: 5000 });
    await page.getByLabel("Correct details").fill("Test address");
    await click("Send request");
    await page
      .getByText("Sent to the church office.")
      .waitFor({ timeout: 5000 });
    await fit();
    const cookies = await page.context().cookies(api);
    const member = cookies.find((c) => c.name === "vbc-member-session");
    assert.ok(
      member?.httpOnly && member.secure && member.sameSite === "Strict",
    );
    assert.equal(member.expires > 0, idx === 0);
    assert.ok(!cookies.some((c) => c.name.startsWith("sb-")));
    await page.reload();
    await click("Sign out");
    await page.getByText("Member sign-in", { exact: true }).waitFor();
    assert.equal((await page.request.get(api + "/progress")).status(), 401);
    assert.equal((await (await page.request.get(api)).json()).member, null);
    console.log(
      "PASS",
      reset
        ? "PIN recovery, prior PIN refused"
        : idx === 1
          ? "SMS activation"
          : "email activation",
      "wrong code, weak PIN, sign-in, cookies, mobile, reload and sign-out",
    );
  }
} finally {
  await browser?.close();
  child.kill();
  server.close();
  await db.close();
}
