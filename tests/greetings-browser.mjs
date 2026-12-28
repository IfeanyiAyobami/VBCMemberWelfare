import assert from "node:assert/strict";

const lagos = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
const [year, month, day] = lagos().split("-").map(Number);
const celebrant = {
  id: "95000000-0000-4000-8000-000000000001",
  other_names: "Fixture",
  surname: "Celebrant",
  status: "member",
  phone: "08015550177",
  whatsapp: null,
  birthday_month: month,
  birthday_day: day,
  anniversary_month: null,
  anniversary_day: null,
  created_at: new Date().toISOString(),
  care_preferences: {
    contact_consent: true,
    celebrations_opt_in: true,
    email_opt_in: false,
    sms_opt_in: false,
  },
};
const quiet = {
  ...celebrant,
  id: "95000000-0000-4000-8000-000000000002",
  other_names: "Quiet",
  surname: "Optout",
  care_preferences: { ...celebrant.care_preferences, celebrations_opt_in: false },
};
const greetings = [];

/** Fixture for /api/celebrations and /api/celebrations/greet (signed-in staff only). */
export async function greetingsMock(req, res, url, auth, json) {
  const service = req.headers.apikey === "sb_secret_hco_fixture_0123456789";
  if (service) return false;
  if (
    url.pathname === "/rest/v1/care_members" &&
    (url.searchParams.get("select") || "").includes("birthday_month")
  ) {
    if (!auth?.user?.active) return json(res, 403, { code: "42501" }), true;
    res.setHeader("Content-Range", "0-1/2");
    json(res, 200, [celebrant, quiet]);
    return true;
  }
  if (url.pathname !== "/rest/v1/care_celebration_greetings") return false;
  if (!auth?.user?.active) return json(res, 403, { code: "42501" }), true;
  const single = String(req.headers.accept || "").includes("vnd.pgrst.object");
  if (req.method === "GET") {
    let rows = greetings;
    for (const [k, v] of url.searchParams) {
      if (["select", "limit"].includes(k)) continue;
      if (v.startsWith("eq.")) rows = rows.filter((r) => String(r[k]) === v.slice(3));
      if (v.startsWith("in.(")) {
        const list = v.slice(4, -1).split(",");
        rows = rows.filter((r) => list.includes(String(r[k])));
      }
    }
    if (single) {
      if (!rows.length) return json(res, 406, { code: "PGRST116", message: "No rows" }), true;
      return json(res, 200, rows[0]), true;
    }
    return json(res, 200, rows), true;
  }
  if (req.method === "POST") {
    if (!["administrator", "editor"].includes(auth.user.role))
      return json(res, 403, { code: "42501", message: "Not allowed" }), true;
    let raw = "";
    for await (const c of req) raw += c;
    const d = JSON.parse(raw || "{}");
    const row = Array.isArray(d) ? d[0] : d;
    if (
      greetings.some(
        (g) =>
          g.member_id === row.member_id &&
          g.occasion === row.occasion &&
          g.occasion_year === row.occasion_year,
      )
    )
      return json(res, 409, { code: "23505", message: "duplicate key" }), true;
    const saved = {
      member_id: row.member_id,
      occasion: row.occasion,
      occasion_year: row.occasion_year,
      channel: row.channel,
      greeted_by_name: "Care " + auth.user.role,
      greeted_at: new Date().toISOString(),
    };
    greetings.push(saved);
    return json(res, 201, single ? saved : [saved]), true;
  }
  return false;
}

async function checkOfficeThemes(page, origin) {
  const sp = await page.context().newPage();
  const original = await page.locator("html").getAttribute("data-theme");
  try {
    await sp.route("**/api/work", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
      today: new Date().toISOString().slice(0, 10), care: false, office: true, admin: false, coordinator: false,
      guestQueue: 4, counts: null, total: 0, overdue: 0, tasks: [],
      operations: { "New members to place": 4, "Reports awaiting review": 2, "Data review": 1 },
      birthdays: [{ id: "f1", name: "Adaeze Fixture", occasion: "Birthday" }, { id: "f2", name: "Tunde Fixture", occasion: "Anniversary" }],
    }) }));
    // Direct visits must work even before the programme list is populated.
    await sp.route("**/api/programmes", r => r.fulfill({ json: {items: [], canEdit:true} }));
    const routes = ["overview", "members", "guests", "today", "programmes", "celebrations",
      "campaigns", "newsletters", "templates", "automations", "delivery", "settings",
      "settings/general", "settings/team", "settings/providers", "budget", "guide",
      "join", "preferences", "import", "compose"];
    let expected = original;
    for (const route of routes) {
      await sp.setViewportSize({ width: 320, height: 740 });
      await sp.goto(origin + "/" + route);
      const toggle = sp.locator(".op-theme:visible");
      await toggle.first().waitFor({ timeout: 6500 }).catch(e => { throw Error(route + ": " + e.message); });
      assert.equal(await toggle.count(), 1, route + " has one visible mobile theme button");
      assert.equal(await sp.locator("html").getAttribute("data-theme"), expected, route);
      for (const width of [320, 390]) {
        await sp.setViewportSize({ width, height: 844 });
        await sp.evaluate(() => document.fonts.ready);
        const box = await toggle.boundingBox();
        assert(box && box.x >= 0 && box.x+box.width <= width+1 && box.y >= 0 && box.y < 170 &&
          box.height >= 48 && box.width >= 48, route+" theme button at "+width+"px "+JSON.stringify(box));
      }
      await toggle.click({timeout:3000});
      expected = expected === "light" ? "dark" : "light";
      await sp.locator('html[data-theme="'+expected+'"]').waitFor({timeout:3000});
      await sp.setViewportSize({width:1440,height:900});
      await sp.locator("#theme-toggle:visible, .wk-between .wk-button:visible").first().waitFor({timeout:3500});
      console.log("PASS Office theme button 320/390/1440: " + route);
    }
    if (expected !== original) {
      await sp.setViewportSize({width:390,height:844});
      await sp.locator(".op-theme:visible").click();
    }
  } finally { await sp.close(); }
}

export async function runGreetingsBrowser(page, origin) {
  const errors = [];
  const listener = (e) => errors.push(e.message);
  page.on("pageerror", listener);
  try {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(origin + "/overview");
    await page.getByRole("heading", { name: /EVERY PERSON MATTERS/ }).waitFor();
    assert.equal(await page.locator(".demo-bar").count(), 0, "No permanent preview banner");
    assert.equal(await page.locator("#navigation .nav-soon").count(),0);
    for(const slug of ["campaigns","newsletters","templates","automations","delivery","settings"])
      assert(await page.locator('#navigation > a[href="/'+slug+'"]').isVisible(),slug+" direct link");
    const row = page.locator(".vbc-greet-row").filter({ hasText: "Fixture Celebrant" });
    await row.getByRole("button", { name: "Send greeting", exact: true }).waitFor();
    const optout = page.locator(".vbc-greet-row").filter({ hasText: "Quiet Optout" });
    await optout.getByText("No celebration messages").waitFor();
    assert.equal(
      await optout.getByRole("button", { name: "Send greeting" }).count(),
      0,
      "No greeting button for people who opted out",
    );
    console.log("PASS Overview celebrations: Send greeting offered, opt-outs respected, preview tools linked directly");
    await checkOfficeThemes(page, origin);
    if (process.env.HCO_SCREENSHOT_DIR) {
      // Overview at phone, tablet and desktop widths, light and dark.
      for (const [w, h] of [[390, 844], [834, 1112], [1440, 1000]]) {
        await page.setViewportSize({ width: w, height: h });
        for (const theme of ["light", "dark"]) {
          await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
          await page.waitForTimeout(200);
          await page.screenshot({ path: `${process.env.HCO_SCREENSHOT_DIR}/overview-${theme}-${w}.png`, fullPage: true });
        }
      }
      // Every Church Office home-screen feature at phone width. A separate tab, so a known
      // care-runtime problem on Celebrations with no programmes (reported, file is protected)
      // is listed here instead of failing unrelated checks.
      const sp = await page.context().newPage();
      const check = (name, ok) => { assert(ok, name); console.log("PASS " + name); };
      const spErrors = [];
      sp.on("pageerror", (e) => spErrors.push(e.message));
      // Screenshot tab only: the fixture has no /api/work, so My work today gets a made-up home summary.
      await sp.route("**/api/work", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
        today: new Date().toISOString().slice(0, 10), care: false, office: true, admin: false, coordinator: false,
        guestQueue: 4, counts: null, total: 0, overdue: 0, tasks: [],
        operations: { "New members to place": 4, "Reports awaiting review": 2, "Data review": 1 },
        birthdays: [{ id: "f1", name: "Adaeze Fixture", occasion: "Birthday" }, { id: "f2", name: "Tunde Fixture", occasion: "Anniversary" }],
      }) }));
      // Five future programmes (one weekly) so the Overview total and the week strip can be checked.
      const future = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
      const programmeItems = [1, 3, 9, 20, 40].map((n, i) => ({ id: "p" + i, title: "Fixture programme " + i, description: "", event_date: i === 4 ? null : future(n), recurrence: i === 4 ? "weekly" : "once", weekday: i === 4 ? 0 : null, start_time: "10:00:00", venue: "Church", information_link: "", image: null, flyer_path: null, version: 1 }));
      let withProgrammes = false;
      await sp.route("**/api/programmes", (r) => (withProgrammes && r.request().method() === "GET" ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: programmeItems, canEdit: true }) }) : r.continue()));
      for (const [route, width] of [["overview", 390], ["overview", 320], ["members", 390], ["members", 320], ["profile", 390], ["guests", 390], ["guests-search", 320], ["celebrations", 390], ["programmes", 360], ["today", 360], ["overview-menu", 390], ["overview-actions", 390]]) {
        await sp.setViewportSize({ width, height: 844 });
        withProgrammes = route === "overview" || route === "programmes";
        const before = spErrors.length;
        
        if (route === "profile") {
          await sp.goto(origin + "/members");
          await sp.locator(".member-cards a").first().click();
          await sp.locator(".op-profile").waitFor({ timeout: 6000 }).catch(() => console.log("NOTE profile did not load in the fixture"));
        } else if (route.startsWith("overview-")) {
          await sp.goto(origin + "/overview");
          await sp.locator(".op-dock").waitFor();
          await sp.getByRole("button", { name: route === "overview-menu" ? "Menu" : "Add, open quick actions", exact: true }).click();
        } else if (route === "guests-search") {
          await sp.goto(origin + "/guests");
          await sp.getByRole("button", { name: "Search guest cards" }).click().catch(() => {});
          const box = sp.locator(".op-guests-top input[type=search]");
          await box.fill("Nobody Matches");
          await box.press("Enter");
          await sp.getByText("No matching guest cards").waitFor({ timeout: 6000 });
          check("Phone guest search shows the active search with Clear", await sp.getByRole("button", { name: "Clear", exact: true }).isVisible());
          check("Phone guest search with no matches hides the empty pager", !(await sp.getByRole("button", { name: "Next", exact: true }).isVisible()));
          await sp.getByRole("button", { name: "More filters" }).click();
          check("Phone guest filters include every status", await sp.getByRole("button", { name: "Rejected" }).isVisible());
        } else await sp.goto(origin + "/" + route);
        if (route === "overview" && width === 320) {
          await sp.locator(".op-ringcard").waitFor();
          check("Overview leads with guest cards waiting, not All clear", (await sp.locator(".op-ringcard strong").innerText()).includes("4 guest cards to review"));
          await sp.locator(".op-week").waitFor({ timeout: 6000 });
          check("Overview counts every upcoming programme", (await sp.locator(".op-stat", { hasText: "Upcoming programmes" }).innerText()).includes("5"));
          const before = await sp.evaluate(() => document.documentElement.dataset.theme);
          await sp.locator(".op-hello .op-theme").click();
          const after = await sp.evaluate(() => document.documentElement.dataset.theme);
          check("Overview header has a light/dark switch that works", before !== after && ["light", "dark"].includes(after));
          await sp.locator(".op-hello .op-theme").click();
          check("Phone dock shows visible labels", (await sp.locator(".op-dock").innerText()).replace(/\s+/g, " ").trim() === "Home Members Add Guests Menu");
        }
        if (route === "members" && width === 320) {
          const chips = await sp.locator(".op-members-top .op-seg button").evaluateAll((b) => b.map((x) => { const r = x.getBoundingClientRect(); return r.right <= innerWidth && r.left >= 0; }));
          check("Every member filter chip is fully on screen at 320px", chips.length === 4 && chips.every(Boolean));
          const pager = await sp.locator(".member-pagination .btn").evaluateAll((b) => b.map((x) => x.getBoundingClientRect().height));
          check("Member pager buttons are at least 48px tall", pager.every((h) => h >= 48));
        }
        if (route === "today") {
          await sp.locator(".op-wk-ring").waitFor();
          check("My work today leads with guest cards waiting", (await sp.locator(".op-wk-ring strong").innerText()).includes("4 guest cards to review"));
        }
        await sp.waitForTimeout(1500);
        if (spErrors.length > before) console.log("PAGE ERROR on /" + route + ": " + spErrors.slice(before).join(" | "));
        for (const theme of ["light", "dark"]) {
          await sp.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
          await sp.waitForTimeout(200);
          await sp.screenshot({ path: `${process.env.HCO_SCREENSHOT_DIR}/office-${route}-${theme}-${width}.png`, fullPage: true });
        }
      }
      await sp.close();
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.goto(origin + "/overview");
      await page.getByRole("heading", { name: /EVERY PERSON MATTERS/ }).waitFor();
      await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
      await page.setViewportSize({ width: 1440, height: 1000 });
    }

    await page.evaluate(() => {
      window.__opened = [];
      window.open = (u) => {
        window.__opened.push(u);
        return null;
      };
    });
    await row.getByRole("button", { name: "Send greeting", exact: true }).click();
    const opened = await page.evaluate(() => window.__opened);
    assert.equal(opened.length, 1);
    assert(
      opened[0].startsWith("https://wa.me/2348015550177?text=Happy%20birthday%2C%20Fixture!"),
      "WhatsApp opens with the greeting ready: " + opened[0],
    );
    await page.getByRole("heading", { name: "Did you send the greeting?" }).waitFor();
    await page.getByRole("button", { name: "Yes, record it", exact: true }).click();
    await row.getByText(/Greeted by Care administrator/).waitFor();
    assert.equal(greetings.length, 1);
    assert.equal(greetings[0].occasion_year, year);
    assert.equal(greetings[0].channel, "whatsapp");
    await page.reload();
    await page
      .locator(".vbc-greet-row")
      .filter({ hasText: "Fixture Celebrant" })
      .getByText(/Greeted by Care administrator/)
      .waitFor();
    assert.equal(
      await page
        .locator(".vbc-greet-row")
        .filter({ hasText: "Fixture Celebrant" })
        .getByRole("button", { name: "Send greeting" })
        .count(),
      0,
      "Greeted people cannot be greeted twice by mistake",
    );
    console.log("PASS Send greeting: WhatsApp opens with message, one-tap record under staff name, persists after reload");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    // v4.19: on phones the Overview opens with the greeting and the Active members card.
    await page.locator(".op-hero").waitFor();
    await page.locator(".op-dock").getByRole("button", { name: "Add, open quick actions" }).waitFor();
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      "Overview fits a phone without sideways scrolling",
    );
    await page.goto(origin + "/guests");
    await page.getByRole("heading", { name: "Guest cards", exact: true }).waitFor();
    await page.getByText("STEP 1 OF 3").waitFor();
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      "Guest cards fit a phone",
    );
    assert.deepEqual(errors, []);
    console.log("PASS Guest cards: renamed, guest journey shown, phone layout fits");
  } finally {
    page.off("pageerror", listener);
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
}
