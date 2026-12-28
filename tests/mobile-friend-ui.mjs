import { prepareMobileDock } from "./prepare-mobile-dock.mjs";
import assert from "node:assert/strict";
import { readFile, writeFile, unlink } from "node:fs/promises";
import ts from "typescript";
import { JSDOM } from "jsdom";
import React, { act } from "react";
import { createRoot } from "react-dom/client";

const dom = new JSDOM('<div id="root"></div>', { url: "https://fixture.test" });
for (const key of [
  "window",
  "document",
  "navigator",
  "localStorage",
  "HTMLElement",
  "HTMLDialogElement",
])
  Object.defineProperty(globalThis, key, {
    configurable: true,
    value: dom.window[key],
  });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.scrollTo = () => {};
HTMLElement.prototype.scrollIntoView = () => {};
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
const owner = "fixture-friend";
const base = {
  version: 1,
  status: "visitor",
  assigned_to: owner,
  followup_state: "active",
  contact_consent: true,
  contact_count: 0,
  phone: "08000000000",
  email: null,
  next_due: "2020-01-01T09:00:00Z",
  membership_eligible: false,
};
const items = [
  { ...base, member_id: "a", name: "Fictional Ada" },
  {
    ...base,
    member_id: "b",
    name: "Fictional Ben",
    status: "member",
    next_due: null,
  },
  {
    ...base,
    member_id: "private",
    name: "Other worker person",
    assigned_to: "another-worker",
  },
];
let themes = 0,
  full = 0;
globalThis.fetch = async (url) =>
  Response.json(String(url).includes("friend-celebrations") ? {items:[]} : { items, total: items.length, policy: { service_types: [] } });
const dockModule=await prepareMobileDock("friend");
const temp = new URL("../.mobile-ui-test.mjs", import.meta.url);
const officeStub = new URL("../.mobile-ui-office-stub.mjs", import.meta.url);
const followStub = new URL("../.mobile-ui-follow-stub.mjs", import.meta.url);
const code = ts
  .transpileModule(await readFile("src/components/FriendDesk.tsx", "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  })
  .outputText.replaceAll(
    '"@/lib/journey/model"',
    '"./src/lib/journey/model.ts"',
  )
  .replaceAll('"@/lib/journey/outbox"', '"./src/lib/journey/outbox.ts"')
  .replace('import "./FriendRegistration";', "")
  .replace(
    'import FriendRegistration from "./FriendRegistration";',
    'const FriendRegistration=({onClose})=>globalThis.__testReact.createElement("div",{role:"dialog"},globalThis.__testReact.createElement("button",{onClick:onClose},"Close registration"));',
  )
  .replace('import "./friend.css";', "")
  .replace('"./mobile/MobileDock"',JSON.stringify(dockModule.specifier))
  // v4.20: this unit test covers the wide layout; the phone layer is checked in the browser suite.
  .replace('"./office/OfficePhone"', JSON.stringify(officeStub.href))
  .replace('"./journey/FollowPhone"', JSON.stringify(followStub.href))
  // v4.22: alert and reminder cards fetch their own data; covered by the browser and database suites.
  .replace('import FirstContactAlerts from "./journey/FirstContactAlerts";', "const FirstContactAlerts=()=>null;")
  .replace('import MorningDigest from "./journey/MorningDigest";', "const MorningDigest=()=>null;");
await writeFile(officeStub, "export const usePhone=()=>false;export const OIcon=()=>null;");
await writeFile(followStub, "const none=()=>null;export const FollowBar=none,FollowDock=none,FollowHello=none,FollowTag=none;");
await writeFile(temp, code);
globalThis.__testReact = React;
const root = createRoot(document.getElementById("root"));
const buttons = () => [...document.querySelectorAll("button")];
const click = async (text) => {
  const b = buttons().find((b) => b.textContent.trim() === text);
  assert(b, "Missing button: " + text);
  await act(async () => b.click());
};
try {
  const { default: FriendDesk } = await import(temp.href);
  await act(async () => {
    root.render(
      React.createElement(FriendDesk, {
        staff: { user_id: owner, display_name: "Fixture Friend" },
        dark: true,
        onTheme: () => themes++,
        onFullView: () => full++,
        onSignOut: () => {},
      }),
    );
  });
  assert.equal(document.querySelector("h1").textContent, "Today’s care");
  assert(!document.body.textContent.includes("Other worker person"));
  assert.deepEqual(
    [...document.querySelectorAll(".fm-metrics strong")].map(
      (x) => x.textContent,
    ),
    ["0", "1", "2", "3"],
  );
  assert(!document.body.textContent.includes("full view"));
  await click("My people");
  assert.equal(document.querySelector("h1").textContent, "My people");
  assert.equal(document.querySelectorAll(".fm-card-open").length, 2);
  await act(async()=>document.querySelector('.fm-card-open').click());
  assert.equal(document.querySelector('h1').textContent,'Fictional Ada');
  assert(document.querySelector('.fm-profile-actions'));
  assert(document.body.textContent.includes('Loading their story'));
  await click('Contacts');
  assert(document.body.textContent.includes('Contact details'));
  await click('‹ My people');
  await click("Members");
  assert.equal(document.querySelectorAll(".fm-card-open").length, 1);
  assert(document.querySelector(".fm-card-open").textContent.includes("Ben"));
  await click("All");
  const input = document.querySelector('input[type="search"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      dom.window.HTMLInputElement.prototype,
      "value",
    ).set.call(input, "Ada");
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    input.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
  // Input events are additionally exercised through React's native props in this DOM-only harness.
  const props = Object.keys(input).find((k) => k.startsWith("__reactProps"));
  await act(async () => input[props].onChange({ target: { value: "Ada" } }));
  assert.equal(document.querySelectorAll(".fm-card-open").length, 1);
  assert(document.querySelector(".fm-card-open").textContent.includes("Ada"));
  await act(async () =>
    input[props].onChange({ target: { value: "no match" } }),
  );
  assert.equal(document.querySelectorAll(".fm-card-open").length, 0);
  assert(document.body.textContent.includes("No people match"));
  await click("Register / import people");
  assert(document.querySelector('[role="dialog"]'));
  assert.equal(full, 0);
  await act(async () =>
    document.querySelector('[aria-label="Use light colours"]').click(),
  );
  assert.equal(themes, 1);
  await click("Close registration");
  await click("Help");
  assert.equal(document.querySelector("h1").textContent, "My account");
  assert(document.body.textContent.includes("Fixture Friend"));
  await click("History");
  assert.equal(document.querySelector("h1").textContent, "History");
  assert(document.body.textContent.includes("A person’s care history"));
  console.log(
    "PASS rendered Friend navigation, live metrics, assigned-person isolation, search/filter, empty results, theme toggle and in-dashboard registration and no full-view escape",
  );
} finally {
  await act(async () => root.unmount());
  await unlink(temp);
  await unlink(officeStub).catch(() => {});
  await unlink(followStub).catch(() => {});
  await dockModule.cleanup();
  dom.window.close();
}
