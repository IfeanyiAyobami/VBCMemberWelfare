import assert from "node:assert/strict";
import { setJourneyFriendOnly, journeyFixture } from "./journey-browser.mjs";

export async function runFriendModeBrowser(page, origin) {
  const errors = [];
  const listener = (e) => errors.push(e.message);
  page.on("pageerror", listener);
  setJourneyFriendOnly(true);
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + "/followups");
    await page.getByRole("heading", { name: "Today’s care", exact: true }).waitFor();
    const fmShot = async (nm) => {
      if (!process.env.HCO_SCREENSHOT_DIR) return;
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
        await page.waitForTimeout(150);
        await page.screenshot({ path: `${process.env.HCO_SCREENSHOT_DIR}/${nm}-${theme}-390.png` });
      }
      await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    };
    await fmShot("fm-today");
    await page.getByRole("button", { name: "My people", exact: true }).click();
    await page
      .getByRole("heading", { name: "My people", exact: true })
      .waitFor();
    if (process.env.HCO_SCREENSHOT_DIR) {
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
        await page.waitForTimeout(150);
        await page.screenshot({ path: `${process.env.HCO_SCREENSHOT_DIR}/fm-my-people-${theme}-390.png`, fullPage: false });
      }
      await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    }
    assert.equal(
      await page.getByRole("button", { name: "Import CSV" }).count(),
      0,
      "Friend mode hides bulk import",
    );

    await page.getByRole("button", { name: "Register / import people", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Register a person" });
    const form = sheet.locator("form");
    const field = (name) => form.locator('[name="' + name + '"]');
    const valid = () => form.evaluate((el) => el.checkValidity());
    const data = () => form.evaluate((el) => Object.fromEntries(new FormData(el)));
    for (const [name, value] of Object.entries({
      first: "Ọlá Test", last: "Test-Sample", phone: "08015550011",
      email: "test+member@example.test", occupation: "Physio", address: "12 Test Road, Flat 3B",
      note: "Registered at welcome desk.",
    })) {
      await field(name).fill(value);
      assert.equal(await field(name).inputValue(), value);
    }
    await field("gender").selectOption("Female");
    for (const name of ["contactConsent", "emailOptIn", "smsOptIn"]) {
      await field(name).uncheck();
      assert(!(name in await data()));
      await field(name).check();
    }
    assert(await valid(), "No previous visit or celebrations are required");
    await field("birthdayDay").selectOption("31");
    assert(!await valid(), "A day alone cannot be submitted");
    await field("birthdayMonth").selectOption("2");
    assert.equal(await field("birthdayDay").inputValue(), "");
    assert(!await valid(), "A month alone cannot be submitted");
    await field("birthdayDay").selectOption("29");
    assert(await valid(), "Leap day works without a year");
    await field("birthdayMonth").selectOption({ label: "June" });
    await field("birthdayDay").selectOption("30");
    await field("anniversaryMonth").selectOption({ label: "December" });
    await field("anniversaryDay").selectOption("28");
    const visit = form.locator(".vj-previous-visit select");
    await visit.selectOption("exact");
    assert(!await valid());
    await field("visitEvidence").fill("They told me in person");
    await field("previousVisitDate").fill("2099-12-31");
    assert(!await valid(), "No future visits");
    await field("previousVisitDate").fill("2025-12-07");
    await form.getByText(/Visit date: 7 December 2025/).waitFor();
    assert(await valid());
    await visit.selectOption("unknown");
    await field("beforeDate").fill("2025-12-15");
    await form.getByText(/Visited before: 15 December 2025/).waitFor();
    assert.equal(await field("previousVisitDate").count(), 0);
    const unknown = await data();
    assert(!("previousVisitDate" in unknown) && unknown.previousVisitConfirmed === "true");
    assert.equal(unknown.beforeDate, "2025-12-15");
    await visit.selectOption("none");
    assert(!Object.keys(await data()).some(k => /visit|beforeDate/i.test(k)));
    await visit.selectOption("exact");
    assert.equal(await field("previousVisitDate").inputValue(), "2025-12-07");
    const exact = await data();
    assert(!("previousVisitConfirmed" in exact || "beforeDate" in exact));
    assert.deepEqual([exact.birthdayMonth, exact.birthdayDay, exact.anniversaryMonth, exact.anniversaryDay], ["6", "30", "12", "28"]);
    for (const width of [320, 369, 390, 430]) {
      await page.setViewportSize({ width, height: 740 });
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
        const overflow = await sheet.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return [...el.querySelectorAll("input:not([type=hidden]), textarea, select")].filter((c) => {
            const b = c.getBoundingClientRect();
            return b.left < r.left - 1 || b.right > r.right + 1 || b.width === 0;
          }).map((c) => c.name || c.outerHTML.slice(0, 50));
        });
        assert.deepEqual(overflow, [], "All registration fields fit at " + width + "px in " + theme);
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await field("birthdayMonth").evaluate(el => el.scrollIntoView({block: "center"}));
    await fmShot("fm-birthday");
    await field("previousVisitDate").evaluate(el => el.scrollIntoView({block: "center"}));
    await fmShot("fm-visit");
    await sheet.getByRole("button", { name: "Close", exact: true }).click();
    console.log("PASS Friend registration: text, consent, month/day, visit choices, payloads and mobile widths");

    // Pick someone the Friend may contact.
    const card = page
      .locator(".fm-card")
      .filter({ has: page.getByRole("link", { name: /^Call\b/ }) })
      .first();
    await card.waitFor();
    const name = (await card.locator("strong").first().innerText()).trim();
    const first = name.split(/\s+/)[0];
    assert(
      (
        await card
          .getByRole("link", { name: /^Call\b/ })
          .getAttribute("href")
      ).startsWith("tel:"),
      "Call opens the phone dialler",
    );

    // Conversation in three choices.
    await card.locator(".fm-card-open").click();
    await page.getByRole("heading", { name, exact: true }).waitFor();
    assert.equal(await page.getByRole("button",{name:"Log contact",exact:true}).count(),1,"Only one visible Log contact button on the profile");
    await fmShot("fm-person");
    await page.getByRole("button", { name: "More options" }).click();
    await page.getByRole("button", { name: /We talked in person/ }).click();
    await page
      .getByRole("heading", { name: `How did it go with ${first}?` })
      .waitFor();
    await page.getByRole("button", {name:/Asked me to call back/}).click();
    await page.getByRole("radio",{name:"Pick a time"}).click();
    await page.getByLabel("Day and time").fill("2027-12-17T18:30");
    await page.locator(".fm-sheet-body textarea:visible").fill("Call after work");
    await page.getByRole("button",{name:"‹ Back",exact:true}).click();
    await page.getByRole("button",{name:/want contact/}).click();
    await page.getByLabel(/What did they say/).fill("Please stop contacting me.");
    await page.getByRole("button",{name:"‹ Back",exact:true}).click();
    await page.getByRole("button", { name: /Yes, we spoke/ }).click();
    await page
      .getByRole("heading", { name: `Is ${first} coming to church?` })
      .waitFor();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page
      .getByRole("alert")
      .filter({ hasText: "coming to church" })
      .waitFor();
    await page.getByRole("radio", { name: "Tuesday", exact: true }).click();
    await page.getByRole("radio", { name: "Pick a day" }).click();
    await page.getByLabel("Day and time").fill("2027-11-25T11:30");
    await page.getByRole("radio", { name: "Next week", exact: true }).click();
    await page
      .getByLabel(/Anything to remember/)
      .fill("Friend mode fixture note");
    const before = journeyFixture.contacts.length;
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("heading", { name: /^Saved\. Thank you/ }).waitFor();
    assert.equal(journeyFixture.contacts.length, before + 1);
    const saved = journeyFixture.contacts[0];
    assert.equal(saved.outcome, "promised_return");
    assert.equal(saved.method, "in_person");
    assert(
      saved.note.includes("Plans to come on Tuesday") &&
        saved.note.includes("Friend mode fixture note"),
    );
    console.log(
      "PASS Friend mode conversation: three choices, Tuesday midweek, plain-language save",
    );

    // Offline: the save is kept on the phone, survives a reload, then sends.
    await page.getByRole("button", { name: "Back to my people" }).click();
    await page
      .getByRole("heading", { name: "My people", exact: true })
      .waitFor();
    await page
      .locator(".fm-card-open")
      .filter({ hasText: name })
      .first()
      .click();
    await page.getByRole("button", { name: "More options" }).click();
    await page
      .getByRole("button", { name: new RegExp(`${first} came to church`) })
      .click();
    await page
      .getByRole("heading", { name: `Which service did ${first} come to?` })
      .waitFor();
    await page.getByRole("radio", { name: "An earlier service" }).click();
    await page.locator('.fm-app input[type="date"]:visible').fill("2025-12-07");
    await page.locator(".fm-app select:visible").selectOption({ index: 1 });
    await page.getByRole("radio").first().click();
    const block = (route) =>
      route.request().method() === "POST"
        ? route.abort("internetdisconnected")
        : route.continue();
    await page.route("**/api/journey", block);
    const eventsBefore = journeyFixture.events.length;
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page
      .getByRole("heading", { name: "Kept safe on this phone." })
      .waitFor();
    const stored = await page.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith("vbc-friend-outbox:"))
        .map((k) => JSON.parse(localStorage.getItem(k)).length),
    );
    assert.deepEqual(stored, [1], "The update is stored on the phone");
    await page.reload();
    await page.getByRole("heading", { name: "Today’s care", exact: true }).waitFor();
    await page
      .getByText("1 update is waiting to send.", { exact: false })
      .waitFor();
    assert.equal(
      journeyFixture.events.length,
      eventsBefore,
      "Nothing reached the server while offline",
    );
    await page.unroute("**/api/journey", block);
    // The app may already be retrying on its own; pressing Send now is optional.
    await page
      .getByRole("button", { name: "Send now", exact: true })
      .click({ timeout: 3000 })
      .catch(() => {});
    await page
      .getByText("waiting to send", { exact: false })
      .first()
      .waitFor({ state: "hidden" });
    const sent = journeyFixture.events[0];
    assert.equal(sent.action, "attendance");
    assert.equal(sent.detail.verification, "independently_confirmed");
    assert.equal(sent.detail.source, "church_staff");
    assert.equal(
      await page.evaluate(
        () =>
          Object.keys(localStorage).filter((k) =>
            k.startsWith("vbc-friend-outbox:"),
          ).length,
      ),
      0,
      "Sent updates are removed from the phone",
    );
    console.log(
      "PASS Friend mode offline outbox: kept on phone, survives reload, sends once, then clears",
    );

    // Done today and switching views.
    await page
      .getByRole("button", { name: "History", exact: true })
      .click();
    await page.getByText("Came to church", { exact: false }).first().waitFor();
    // v4.20: on phones Help sits in the Menu sheet.
    await page.locator(".op-dock").getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "How to use this app" }).click();
    assert.equal(
      await page.getByRole("button", { name: /full view/i }).count(),
      0,
    );
    await page.evaluate(() => localStorage.setItem("vbc-friend-mode", "off"));
    await page.goto(origin + "/followups#friends");
    // The Friend app reopens on the tab last used; what matters is that it stays Friend-only.
    await page.locator(".op-dock").waitFor();
    assert.equal(await page.locator(".vj-sidebar").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS Friend mode for Friend-only accounts, forced Friend-only shell and activity list",
    );
  } finally {
    setJourneyFriendOnly(false);
    page.off("pageerror", listener);
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
}
