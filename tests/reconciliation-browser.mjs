import assert from "node:assert/strict";
export async function reviewBrowser(context, origin) {
  await checkFriendForm(context, origin);
  const p = await context.newPage();
  p.setDefaultTimeout(8000);
  const member = {
    id: "00000000-0000-4000-8000-000000000025",
    name: "Ada Example",
    phone: "+2348015550101",
    email: "ada.extended.test.address@example.test",
    version: "member1",
    linked: 0,
  };
  const w = {
    worker: "00000000-0000-4000-8000-000000000010",
    name: "A. Example",
    auth_phone: member.phone,
    duties: ["Follow Through", "Visitation"],
    matches: [{ ...member, evidence: ["Phone"] }],
    version: "worker1",
  };
  let saved = 0;
  await p.route("**/api/reconciliation", (route) => {
    const b = route.request().postDataJSON();
    assert.equal(b.scope, "office");
    if (b.op === "link") {
      assert.equal(b.worker, w.worker);
      assert.equal(b.person, member.id);
      assert.equal(b.memberVersion, member.version);
      assert.equal(b.version, w.version);
      w.person = member.id;
      w.member = member;
      w.syncing = true;
      w.name = member.name;
      w.matches = [];
      saved++;
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({
      json:
        b.op === "cells"
          ? [
              {
                ...member,
                cell: "Fictional Test Cell",
                area: "Test Area",
                current_member: true,
              },
            ]
          : b.op === "find"
            ? [member]
            : { enabled: true, rows: [w] },
    });
  });
  const button = (name) => p.getByRole("button", { name, exact: true });
  const fits = async () =>
    assert.ok(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll("dialog[open]")].every(
            (d) => d.scrollWidth <= d.clientWidth + 1,
          ),
      ),
    );
  try {
    await p.goto(origin + "/reconciliation");
    await p.getByRole("heading", { name: "Data reconciliation" }).waitFor();
    for (const [width, t] of [
      [320, "light"],
      [390, "dark"],
    ]) {
      await p.setViewportSize({ width, height: 760 });
      if (
        (await p.evaluate(() => document.documentElement.dataset.theme)) !== t
      )
        await p.locator(".rl-head button").first().click();
      await button("Link to Church Member").click();
      await p.getByLabel("Search by name, phone or email").fill("Ada");
      await button("Search directory").click();
      await p.locator(".rl-choice").first().click();
      await fits();
      assert.ok(await button("Confirm link").isDisabled());
      if (process.env.HCO_SCREENSHOT_DIR)
        await p.screenshot({
          path:
            process.env.HCO_SCREENSHOT_DIR +
            "/link-" +
            t +
            "-" +
            width +
            ".png",
        });
      if (width === 320) {
        await button("Close").click();
        assert.equal(saved, 0);
      } else {
        await p
          .getByLabel("Reason or verification note")
          .fill("Confirmed with the member");
        await button("Confirm link").click();
        await button("Review link").waitFor();
        assert.equal(saved, 1);
      }
    }
    await button("Home Cell members").click();
    await p.getByText(/Fictional Test Cell/).waitFor();
    await fits();
    if (process.env.HCO_SCREENSHOT_DIR)
      await p.screenshot({
        path: process.env.HCO_SCREENSHOT_DIR + "/centre-dark-390.png",
      });
    await p.locator(".rl-head button").first().click();
    console.log(
      "PASS Data reconciliation: 320/390, both themes, search, cancel, explicit link, reason, placement and responsive dialogs",
    );
  } finally {
    await p.close();
  }
}

async function checkFriendForm(context, origin) {
  const page = await context.newPage();
  try {
    page.setDefaultTimeout(9000);
    const sample = {
      id: "00000000-0000-4000-8000-000000000099",
      name: "Fictional Ada Example",
      phone: "+2348015550102",
      email: "fictional.ada.long.address@example.test",
      linked: 0,
      version: "fixture",
    };
    const w = {
      worker: "10000000-0000-4000-8000-000000000099",
      name: "A. Example",
      auth_phone: sample.phone,
      version: "aaa",
      matches: [],
    };
    await page.route("**/api/journey/friends", (r) =>
      r.fulfill({
        json: {
          items: [
            {
              user_id: w.worker,
              name: w.name,
              active: true,
              email: sample.email,
            },
          ],
        },
      }),
    );
    await page.route("**/api/reconciliation", (r) =>
      r.fulfill({
        json:
          r.request().postDataJSON().op === "find"
            ? [sample]
            : { enabled: true, rows: [w] },
      }),
    );
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto(origin + "/followups");
    const btn = (name) => page.getByRole("button", { name, exact: true });
    await btn("Menu").click();
    await page
      .getByText("Friends & accounts", { exact: true })
      .filter({ visible: true })
      .first()
      .click();
    await btn("Select from Church Members").click();
    await page.getByLabel("Search by name, phone or email").fill("Ada");
    await btn("Search directory").click();
    await page.locator(".rl-choice").first().click();
    const value = await page
      .locator(".vj-friend-accounts input")
      .first()
      .inputValue();
    assert.equal(value, sample.name);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      for (const t of ["light", "dark"]) {
        await page.evaluate(
          (t) => (document.documentElement.dataset.theme = t),
          t,
        );
        await page.waitForTimeout(300);
        if (process.env.HCO_SCREENSHOT_DIR)
          await page.screenshot({
            path:
              process.env.HCO_SCREENSHOT_DIR +
              "/ft-accounts-" +
              t +
              "-" +
              width +
              ".png",
            fullPage: true,
          });
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      }
    }
    await btn("Create manually").click();
    assert.equal(
      await page.locator(".vj-friend-accounts input").first().inputValue(),
      "",
    );
    await btn("Link to Church Member").click();
    await page.getByLabel("Search by name, phone or email").waitFor();
    console.log(
      "PASS Friend account selection and manual reset, link from roster",
    );

    await btn("Close").click();
  } finally {
    await page.close();
  }
}
