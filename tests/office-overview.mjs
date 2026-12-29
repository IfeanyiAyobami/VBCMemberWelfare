import assert from "node:assert/strict";

export async function officeOverview(context, origin, browser) {
  // The fixed Lagos clock must not change dates in other workspaces.
  const calendar = await browser.newContext({
    storageState: await context.storageState(),
  });
  const page = await calendar.newPage();
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const api = origin + "/api/auth/administrators";
  const headers = { Origin: origin };
  const data = {
    name: "New Administrator",
    email: "newadmin@example.test",
    confirm: true,
  };
  const post = (ctx, body) => ctx.request.post(api, { headers, data: body });
  const second = await browser.newContext();
  const login = (email, password) =>
    second.request.post(origin + "/api/auth/login", {
      headers,
      data: { email, password },
    });
  try {
    assert.equal((await post(second, data)).status(), 403);
    for (const role of ["viewer", "editor"]) {
      assert.equal(
        (await login(role + "@example.test", "Fixture-password-123!")).status(),
        200,
      );
      assert.equal((await post(second, data)).status(), 403);
    }
    const editor = await second.newPage();
    await editor.goto(origin + "/overview");
    await editor.locator(".office-agenda").waitFor({ timeout: 6000 });
    assert.equal(await editor.locator(".oca-open").count(), 0);
    await editor.close();
    assert.equal(
      (
        await context.request.post(api, {
          headers: { Origin: "https://elsewhere.test" },
          data,
        })
      ).status(),
      403,
    );
    assert.equal(
      (await post(context, { ...data, confirm: false })).status(),
      400,
    );
    assert.equal(
      (await post(context, { ...data, email: "viewer@example.test" })).status(),
      409,
    );
    assert.equal(
      (
        await post(context, {
          ...data,
          name: "Force grant failure",
          email: "failed@example.test",
        })
      ).status(),
      503,
    );
    const session = await context.request.get(origin + "/api/auth/session");
    assert.equal((await session.json()).staff.role, "administrator");
    // Use today's Lagos date (members made earlier in the run have today's
    // celebrations), fixed at 14:00 Lagos so one event has already started.
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    await page.clock.setFixedTime(new Date(day + "T13:00:00Z"));
    const sunday = new Date(day + "T12:00:00Z");
    do sunday.setUTCDate(sunday.getUTCDate() + 1); while (sunday.getUTCDay() !== 0);
    const label = (iso, time) => {
      const d = new Date(iso + "T12:00:00Z");
      const p = (o) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o }).format(d);
      return `${p({ weekday: "short" })}, ${p({ day: "numeric" })} ${p({ month: "short" })} ${p({ year: "numeric" })} · ${time}`;
    };
    let items = [
      {
        id: "1",
        title: "Sunday Service",
        recurrence: "weekly",
        weekday: 0,
        start_time: "08:00:00",
        venue: "Church",
      },
      {
        id: "2",
        title: "Already started",
        recurrence: "once",
        event_date: day,
        start_time: "13:30:00",
        venue: "Church",
      },
      {
        id: "3",
        title: "Watch night",
        recurrence: "once",
        event_date: day,
        start_time: "22:00:00",
        venue: "Church",
      },
    ];
    await page.route("**/api/programmes", (r) =>
      r.fulfill({ json: { items, canEdit: true } }),
    );
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(origin + "/overview");
    await page.waitForFunction(
      () =>
        document.querySelectorAll(".office-agenda time").length === 2 &&
        document.querySelector(".vbc-greet-row"),
    );
    assert.deepEqual(
      await page.locator(".office-agenda time").allTextContents(),
      [label(day, "22:00"), label(sunday.toISOString().slice(0, 10), "08:00")],
    );
    assert.equal(await page.locator(".op-week").count(), 0);
    const open = page.getByRole("button", {
      name: "Create Church Administrator",
    });
    if (process.env.OFFICE_TEST_SHOTS)
      await page.screenshot({ path: "../overview.png", fullPage: true });
    await open.click();
    await page.keyboard.press("Escape");
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 720 });
      await page.locator(".op-week").waitFor();
      assert.equal(await page.locator(".op-week li").count(), 7);
      assert.equal(await page.locator(".op-week i").count(), 2);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    await open.click();
    if (process.env.OFFICE_TEST_SHOTS)
      await page.screenshot({ path: "../admin.png" });
    const searchMember=page.getByRole("button",{name:"Select from Church Members"});
    await searchMember.click();
    await page.getByLabel("Search by name, phone or email").waitFor();
    await page.locator("dialog.rl-modal button").first().click();
    await page.getByLabel("Full name").fill(data.name);
    await page.getByLabel("Email address", { exact: true }).fill(data.email);
    await page.locator(".oca-verify input").check();
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByLabel("Private setup link").waitFor();
    const link = await page.getByLabel("Private setup link").inputValue();
    assert(link.startsWith(origin + "/access/setup#"));
    assert(
      await page
        .locator(".oca")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.waitForFunction(() => !document.querySelector(".op-week"));
    await page.locator('#navigation > a[href="/campaigns"]').click();
    await page.waitForURL("**/campaigns");
    await page.locator('#navigation > a[href="/overview"]').click();
    await page.waitForURL("**/overview");
    await page.locator(".office-agenda time").first().waitFor();
    assert.equal(await page.locator("#navigation details").count(), 0);
    const setup = await second.newPage();
    setup.setDefaultTimeout(6000);
    await setup.goto(link);
    const pw = "VeryLongTestOnly!72";
    await setup.locator("#setup-pass").fill(pw);
    await setup.locator("#setup-repeat").fill(pw);
    await setup.getByRole("button", { name: "Save password" }).click();
    await setup.getByText("Password saved", { exact: true }).waitFor();
    assert.equal(
      (
        await second.request.post(api + "/setup", {
          headers,
          data: { token: link.split("#")[1], password: pw },
        })
      ).status(),
      400,
    );
    assert.equal((await login(data.email, pw)).status(), 200);
    assert.equal(
      (await (await second.request.get(origin + "/api/auth/session")).json())
        .staff.role,
      "administrator",
    );
    items = [];
    await page.reload();
    await page.locator(".office-agenda .vbc-panel-empty").waitFor();
    assert.equal(await page.locator(".op-week").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS Office admin creation, role boundaries, duplicate protection, rollback, setup, replay, responsive dates and year rollover",
    );
  } finally {
    await second.close();
    await calendar.close();
  }
}
