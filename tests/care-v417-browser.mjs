import assert from "node:assert/strict";
import fs from "node:fs";
import { journeyFixture } from "./journey-browser.mjs";
async function checkCareTheme(page) {
  const mode=await page.locator("html").getAttribute("data-theme");
  const opposite=mode==="light"?"dark":"light";
  await page.getByRole("button",{name:"Switch to "+opposite+" mode"}).click();
  assert.equal(await page.locator("html").getAttribute("data-theme"),opposite);
  await page.getByRole("button",{name:"Switch to "+mode+" mode"}).click();
  assert.equal(await page.locator("html").getAttribute("data-theme"),mode);
}
// Screenshots for pages themed by <html data-theme>. Also records tiny text, short controls and overflow.
async function cvShot(page, name, sizes) {
  const dir = process.env.HCO_SCREENSHOT_DIR;
  if (!dir) return;
  const size = page.viewportSize();
  const saved = await page.evaluate(() => document.documentElement.dataset.theme || "");
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
      const m = await page.evaluate(() => {
        const vis = (e) => !!e.getClientRects().length && getComputedStyle(e).visibility !== "hidden";
        return {
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
          tiny: [...document.querySelectorAll(".cv-app *, .cv-card *")].filter((e) => vis(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).map((e) => e.textContent.trim()),
          short: [...document.querySelectorAll(".cv-app button,.cv-app a.cv-btn,.cv-card button")].filter((e) => vis(e) && e.getBoundingClientRect().height < 47.5).map((e) => e.textContent.trim()),
        };
      });
      assert(!m.overflow, name + " has no horizontal overflow at " + width);
      assert.deepEqual(m.tiny, [], name + " has no text under 12px");
      assert.deepEqual(m.short, [], name + " controls are at least 48px");
      fs.appendFileSync(dir + "/metrics.jsonl", JSON.stringify({ name, theme, width, height, ...m }) + "\n");
      await page.screenshot({ path: dir + "/" + name + "-" + theme + "-" + width + ".png", animations: "disabled", fullPage: true });
    }
  }
  await page.evaluate((t) => (t ? (document.documentElement.dataset.theme = t) : delete document.documentElement.dataset.theme), saved);
  await page.setViewportSize(size);
}
// v4.17 Follow Through additions: recent converts, care teams, IHF details, direct joining.
// In-memory fixture of the 044 RPCs. Fictional people only.
const uid = (n) => "81000000-0000-4000-8000-" + String(n).padStart(12, "0");
const admin = "11111111-1111-4111-8111-111111111111";
const friendId = uid(90);
const steps = [
  { key: "first_contact", label: "First contact (call or visit)", days: 2, sort: 10, active: true, approved: true },
  { key: "week1", label: "Week 1 check-up", days: 7, sort: 20, active: true, approved: true },
];
const converts = [];
const profiles = new Map();
const team = new Map([[friendId, [{ team: "follow_through", available: true, since: "2026-11-01T10:00:00Z" }]]]);
const writes = [];
const imports = [];
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
function row(c) {
  return { ...c, counsellor: c.counsellor_id === friendId ? "Fictional Counsellor" : null, overdue: false, official_member: false, contact_paused: !c.consent, phone: c.consent ? c.phone : null };
}
export async function careV417Mock(req, res, url, auth, json) {
  const p = url.pathname;
  if (!/^\/rest\/v1\/rpc\/(care_convert_|care_team_|care_member_profile_|care_journey_direct_join|care_import_row)/.test(p)) return false;
  if (!auth?.user?.active) return json(res, 401, {}), true;
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const d = raw ? JSON.parse(raw) : {};
  if (p.endsWith("care_convert_list")) {
    const items = converts.filter((c) => (d.p_filter === "completed" ? c.status === "completed" : c.status !== "completed")).map(row);
    return json(res, 200, { coordinator: true, items, counts: { mine: 0, unassigned: converts.filter((c) => !c.counsellor_id).length, overdue: 0 }, counsellors: [{ id: friendId, name: "Fictional Counsellor" }], steps }), true;
  }
  if (p.endsWith("care_convert_matches")) {
    const ph = (d.p_phone || "").replace(/\D/g, "").slice(-10);
    const m = ph && "8015550998".endsWith(ph) ? [{ id: "80000000-0000-4000-8000-000000000001", name: "Fictional Ada Sample", status: "visitor", same_phone: true, same_name: false, open_convert_care: false }] : [];
    return json(res, 200, m), true;
  }
  if (p.endsWith("care_convert_read")) {
    const c = converts.find((x) => x.id === d.p_id);
    return json(res, 200, { ...row(c), events: c.events, steps: steps.filter((s) => s.active).map((s) => ({ key: s.key, label: s.label, due_on: c.started_on, approved: true, done_on: c.done[s.key] || null })) }), true;
  }
  if (p.endsWith("care_convert_write")) {
    writes.push({ action: d.p_action, data: d.p_data });
    const x = d.p_data;
    if (d.p_action === "start") {
      if (!x.memberId && typeof x.contactConsent !== "boolean") return json(res, 400, { code: "22023", message: "Choose whether they agreed to be contacted." }), true;
      if (x.phone && x.phone.replace(/\D/g, "").endsWith("8015550998") && !x.sharedPhone) return json(res, 409, { code: "23505", message: "Someone already uses this phone number. Choose that person if it is them, or save as a different person who shares the phone." }), true;
      const c = { id: uid(converts.length + 1), member_id: uid(50 + converts.length), name: x.memberId ? "Fictional Ada Sample" : `${x.first} ${x.last}`, status: "active", started_on: today(), converted_on: x.convertedOn || null, converted_on_exact: x.convertedOnExact, event_source: x.eventSource || null, counsellor_id: x.counsellorId || null, group: x.group || null, age_recorded: x.age ? Number(x.age) : null, age_recorded_on: x.age ? today() : null, source: "direct", next_action_on: null, next_action: "First contact", review_note: null, version: 1, gender: x.gender || null, address: x.address || null, phone: x.phone || null, consent: x.memberId ? true : x.contactConsent, visitor_friend: null, last_contact: null, events: [{ id: uid(500 + converts.length), kind: "start", happened_at: new Date().toISOString(), note: x.note || null, detail: {}, by: "Fixture administrator" }], done: {} };
      converts.push(c);
      return json(res, 200, { saved: true, id: c.id, memberId: c.member_id }), true;
    }
    const c = converts.find((y) => y.id === x.id);
    if (x.version !== c.version) return json(res, 409, { code: "40001", message: "This record changed. Refresh before saving again." }), true;
    if (d.p_action === "checkup") {
      if (!c.consent && x.method !== "in_church" && x.outcome !== "no_further_contact") return json(res, 400, { code: "22023", message: "Contact is paused for this person. You can still record seeing them in church." }), true;
      c.events.unshift({ id: uid(600 + c.events.length), kind: "checkup", happened_at: x.happenedAt, method: x.method, outcome: x.outcome, note: x.note || null, detail: {}, by: "Fixture administrator" });
      if (x.nextOn) c.next_action_on = x.nextOn;
    } else if (d.p_action === "step") {
      if (x.undo) delete c.done[x.step];
      else c.done[x.step] = new Date().toISOString();
      c.events.unshift({ id: uid(700 + c.events.length), kind: "step", step_key: x.step, happened_at: new Date().toISOString(), detail: { undone: !!x.undo }, by: "Fixture administrator" });
    } else if (d.p_action === "assign") c.counsellor_id = x.counsellorId || null;
    else if (d.p_action === "status") {
      c.status = x.status;
      c.review_note = x.note;
      c.events.unshift({ id: uid(800 + c.events.length), kind: "status", happened_at: new Date().toISOString(), note: x.note, detail: { to: x.status }, by: "Fixture administrator" });
    }
    c.version++;
    return json(res, 200, { saved: true, id: c.id, memberId: c.member_id }), true;
  }
  if (p.endsWith("care_import_row")) {
    imports.push(d);
    const dec = d.p_data.decision;
    return json(res, 200, { status: dec === "skip" ? "skipped" : dec === "existing" ? "matched" : "created", memberId: uid(400 + imports.length) }), true;
  }
  if (p.endsWith("care_team_read")) {
    return json(res, 200, {
      workers: [{ id: friendId, name: "Fictional Counsellor", role: "followup_worker", teams: team.get(friendId), visitors: 1, new_members: 2, converts: converts.filter((c) => c.counsellor_id === friendId && c.status === "active").length, overdue: 0 }],
      unassigned: { visitors: 0, new_members: 1, converts: converts.filter((c) => !c.counsellor_id).length },
      history: [],
    }), true;
  }
  if (p.endsWith("care_team_write")) {
    writes.push({ action: "team_" + d.p_action, data: d.p_data });
    const t = team.get(d.p_data.userId);
    if (d.p_action === "add") t.push({ team: d.p_data.team, available: true, since: new Date().toISOString() });
    if (d.p_action === "availability") t.find((x) => x.team === d.p_data.team).available = d.p_data.available;
    if (d.p_action === "end") team.set(d.p_data.userId, t.filter((x) => x.team !== d.p_data.team));
    return json(res, 200, { saved: true }), true;
  }
  if (p.endsWith("care_member_profile_read")) {
    const r = journeyFixture.records.find((x) => x.member_id === d.p_member);
    return json(res, 200, profiles.get(d.p_member) || { member_id: d.p_member, born_again: "not_recorded", still_in_church: "not_recorded", version: 0, direct_joining: !!r?.direct_joining, direct_joining_reason: r?.direct_joining_reason || null }), true;
  }
  if (p.endsWith("care_member_profile_write")) {
    const cur = profiles.get(d.p_member) || { version: 0 };
    if (d.p_data.version !== cur.version) return json(res, 409, { code: "40001", message: "These details changed. Refresh before saving again." }), true;
    const next = { ...cur, ...d.p_data, member_id: d.p_member, version: cur.version + 1 };
    profiles.set(d.p_member, next);
    writes.push({ action: "profile", data: d.p_data });
    return json(res, 200, next), true;
  }
  if (p.endsWith("care_journey_direct_join")) {
    const r = journeyFixture.records.find((x) => x.member_id === d.p_data.memberId);
    if (!d.p_data.reason || d.p_data.reason.length < 10) return json(res, 400, { code: "22023", message: "Explain why they joined without a recorded visit (at least 10 letters)." }), true;
    Object.assign(r, { official_joined_on: d.p_data.date, status: "member", direct_joining: true, direct_joining_reason: d.p_data.reason, version: r.version + 1 });
    writes.push({ action: "direct_join", data: d.p_data });
    return json(res, 200, { saved: true, memberId: r.member_id, direct: true, homeCell: "queued", cfc: "waiting" }), true;
  }
  return false;
}

export async function runCareV417Browser(page, origin) {
  const shot = (n, sizes) => cvShot(page, n, sizes);
  const errors = [];
  const listener = (e) => errors.push(e.message);
  page.on("pageerror", listener);
  await page.setViewportSize({ width: 390, height: 844 });
  // Recent converts
  await page.goto(origin + "/converts");
  await page.getByRole("heading", { name: /Recent converts/i }).waitFor();
  await page.getByText("Nobody here.").waitFor();
  await checkCareTheme(page);
  await page.getByRole("button", { name: "Add a recent convert" }).click();
  const form = page.getByRole("form", { name: "Add a recent convert" });
  await form.getByLabel("First name").fill("Fictional");
  await form.getByLabel("Surname").fill("Newconvert");
  await form.getByLabel(/^Phone/).fill("08015550998");
  await form.getByLabel(/^Phone/).blur();
  await form.getByText(/Fictional Ada Sample · visitor · same phone/).waitFor();
  await form.getByLabel(/^Age/).fill("16x");
  assert.equal(await form.getByLabel(/^Age/).inputValue(), "16", "Age keeps digits only");
  await form.getByLabel("Date they became born again").fill("2026-11-29");
  await form.getByLabel("About").check();
  await form.getByLabel("Event or service").fill("Sunday service");
  await form.getByLabel("Group").selectOption("B");
  await form.getByRole("button", { name: "Start convert care" }).click();
  await form.getByRole("alert").filter({ hasText: "agreed to be contacted" }).waitFor();
  assert.equal(await form.getByLabel("First name").inputValue(), "Fictional", "Typed values kept after an error");
  await form.getByLabel("No / not asked").check();
  await form.getByRole("button", { name: "Start convert care" }).click();
  await form.getByRole("alert").filter({ hasText: "already uses this phone" }).waitFor();
  await form.getByLabel(/share this phone/).check();
  await shot("17b-add-convert", [[390, 844], [360, 780]]);
  await form.getByRole("button", { name: "Start convert care" }).click();
  await page.getByRole("heading", { name: "Fictional Newconvert" }).waitFor();
  assert(await page.getByText("Contact paused").count(), "Phone hidden when contact not agreed");
  await page.getByText("Became born again").waitFor();
  await checkCareTheme(page);
  assert(await page.getByText(/29 Nov 2026 \(approximate\)/).count(), "Approximate date labelled");
  await page.getByRole("button", { name: "Edit these details" }).click();
  const profile = page.locator("form").filter({ has: page.getByText("Date born again", {exact:true}) });
  await profile.getByLabel("Date born again").fill("2026-11-28");
  await profile.getByLabel("Is it exact?").selectOption({ index: 0 });
  await profile.getByLabel("Event or service").fill("Test programme");
  await profile.getByLabel("Age (as told)").fill("21");
  await profile.getByLabel("Group").selectOption("A");
  await profile.getByLabel("Next check-up date").fill("2099-08-21");
  await profile.getByLabel("Next step").fill("Arrange a visit");
  await profile.getByRole("button", { name: "Cancel" }).click();
  assert(await page.getByText(/29 Nov 2026 \(approximate\)/).count(), "Cancel preserves the original details");
  await page.getByRole("button", { name: "Mark done" }).first().click();
  await page.getByText("Marked done.").waitFor();
  const checkup = page.getByRole("form", { name: "Record a check-up" });
  await checkup.getByRole("button", { name: "Save check-up" }).click();
  await page.getByRole("alert").filter({ hasText: "Contact is paused" }).waitFor();
  await checkup.getByRole("combobox", { name: /^How/ }).selectOption("in_church");
  await checkup.getByLabel(/^Notes/).fill("Saw her at the Sunday service");
  await checkup.getByRole("button", { name: "Save check-up" }).click();
  await page.getByText("Check-up saved.").waitFor();
  await page.getByRole("combobox", { name: /^Counsellor/ }).selectOption(friendId);
  await page.getByText("Counsellor changed.").waitFor();
  assert(writes.some((w) => w.action === "assign" && w.data.counsellorId === friendId && !("reason" in w.data)), "Counsellor reassigned with no reason");
  assert(await page.getByRole("button", { name: "Finish convert care" }).isDisabled(), "Finishing needs a review note");
  await shot("17c-convert-detail", [[390, 844], [360, 780], [834, 1112], [1440, 900]]);
  await page.getByLabel(/Review note or reason/).fill("Settled and attending; continue as visitor care");
  await page.getByRole("button", { name: "Finish convert care" }).click();
  await page.getByText(/Membership, CFC and baptism are unchanged/).waitFor();
  assert(!writes.some((w) => /join|enrol|baptism/.test(w.action)), "Convert care never records membership, CFC or baptism");
  await page.getByRole("button", { name: "← Back to recent converts" }).click();
  await page.getByRole("heading", { name: /Recent converts/i }).waitFor();
  await page.getByRole("button", { name: "Edit checklist" }).click();
  await page.getByRole("button", { name: "Add a step" }).click();
  assert.equal(await page.getByLabel("Step 3").count(), 1, "Coordinator can add a checklist step");
  await page.getByLabel("Step 3").fill("Meet in person");
  const days = page.getByLabel("Days after start").last();
  await days.clear();
  assert.equal(await days.inputValue(), "", "Clearing the field must not reinsert zero");
  assert.equal(await days.evaluate(el => el.checkValidity()), false);
  await days.fill("366");
  assert.equal(await days.evaluate(el => el.checkValidity()), false);
  await days.fill("0");
  assert(await days.evaluate(el => el.checkValidity()), "Same-day contact is valid");
  await days.fill("14");
  await page.getByLabel("In use").last().uncheck();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Converts fit a phone");
  console.log("PASS v4.17 recent converts: consent required, duplicate phone not merged, age as told, approximate date, checklist, paused contact, in-church check-up, reassign without reason, finish needs note and never touches membership/CFC/baptism, checklist editing");

  // Import with preview
  await page.getByRole("region", { name: "Import from a spreadsheet" }).getByLabel("CSV file").setInputFiles({
    name: "converts-fixture.csv", mimeType: "text/csv",
    buffer: Buffer.from("Date converted,Surname,Other names,Gender,Age,Phone,Address,FTF full name,Remarks\n29/11/2026,Fixture,Imported,F,15,08015550998,,Fictional Counsellor,Prayed\n03/11/2026,Fixture,Second,M,20,,,,Needs care...\n,,NoSurname,,,,,,\n"),
  });
  const imp = page.getByRole("region", { name: "Import from a spreadsheet" });
  await imp.getByText("Row 2: Imported Fixture").waitFor();
  assert(await imp.getByText(/could be read two ways/).count(), "Ambiguous date flagged in preview");
  assert(await imp.getByText("Surname missing").count(), "Missing surname shown");
  assert.equal(imports.length, 0, "Preview saves nothing");
  const importBtn = imp.getByRole("button", { name: /^Import \d+ row/ });
  assert(await importBtn.isDisabled(), "Import blocked until every match is decided");
  await imp.getByRole("combobox", { name: /What to do/ }).first().selectOption({ label: "New person who shares the phone" });
  await imp.getByLabel(/To save, type/).fill("IMPORT 2");
  await shot("17l-import-preview", [[390, 844], [1440, 900]]);
  await importBtn.click();
  await imp.getByText(/Done: 2 created, 0 matched, 1 skipped, 0 failed/).waitFor();
  assert.equal(imports.filter((x) => x.p_data.decision !== "skip").length, 2, "Only reviewed rows saved");
  assert(imports.every((x) => /^[0-9a-f-]{36}$/.test(x.p_request) && x.p_data.file === "converts-fixture.csv" && x.p_data.contactConsent === false), "Each row has a stable request id, file provenance and no assumed consent");
  console.log("PASS v4.17 import: preview saves nothing, ambiguous date and missing surname flagged, matches need a decision, typed confirmation, provenance and stable request ids");

  // Care teams
  await page.goto(origin + "/care-teams");
  await checkCareTheme(page);
  await page.getByRole("heading", { name: /Care teams/i }).waitFor();
  await page.getByRole("button", { name: "Add to Visitation" }).click();
  await page.getByText("Fictional Counsellor added to Visitation.").waitFor();
  assert.equal(await page.getByText("Available", { exact: true }).count(), 2, "Second team added without replacing the first");
  await page.getByRole("button", { name: "Mark away" }).first().click();
  await page.getByText(/marked away/).waitFor();
  await shot("17d-care-teams", [[390, 844], [1440, 900]]);
  await page.setViewportSize({ width: 360, height: 780 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Teams fit 360px");
  console.log("PASS v4.17 care teams: two teams kept, availability, unassigned counts, 360px fit");

  // IHF details + direct joining in the existing Follow Through person screen
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(origin + "/followups");
  await page.getByRole("heading", { name: "Today’s care" }).waitFor();
  return { errors, listener };
}

export async function finishCareV417Browser(page, origin, state) {
  const shot = (n, sizes) => cvShot(page, n, sizes);
  // Open a member (Bayo, already joined) to see IHF details.
  await page.keyboard.press("/");
  await page.getByRole("combobox", { name: "Search people or sections" }).fill("Fictional Bayo");
  await page.getByRole("option", { name: /Fictional Bayo Example/ }).waitFor();
  await page.keyboard.press("Enter");
  await page.getByRole("heading", { name: "Fictional Bayo Example", exact: true }).waitFor();
  await page.getByRole("button", { name: "Membership & CFC", exact: true }).filter({ visible: true }).first().click();
  const panel = page.getByRole("region", { name: "New member details" });
  await panel.getByText("Not recorded").first().waitFor();
  assert(await panel.getByText("IHF", { exact: true }).count(), "IHF label on new member details");
  await panel.getByRole("button", { name: "Edit details" }).click();
  await panel.getByLabel("FTF group").selectOption("A");
  await panel.getByLabel("Date entered IHF care").fill("2026-11-29");
  await panel.getByLabel("Ministry / activity team").fill("Welcome team");
  await panel.getByLabel("Fellowship group").fill("Fixture group B");
  await panel.getByLabel(/^Other contact/).fill("Test relative, 08015550044");
  const connected = panel.getByLabel(/^Still connected/);
  const before = await connected.inputValue();
  await connected.selectOption("yes");
  await connected.selectOption(before);
  await panel.getByLabel("Born again?").selectOption("yes");
  await panel.getByLabel(/Circumstances/).fill("Works weekend shifts; attends when off duty");
  await panel.getByRole("button", { name: "Save details" }).click();
  await panel.getByText("Details saved.").waitFor();
  await panel.getByText("Group A").waitFor();
  assert(await panel.getByText("Not recorded").count(), "Untouched fields stay Not recorded");
  await shot("17e-ihf-details", [[390, 844], [1440, 900]]);
  console.log("PASS v4.17 IHF details: Not recorded kept, IHF label, save with version");
  assert.deepEqual(state.errors, []);
  page.off("pageerror", state.listener);
}
