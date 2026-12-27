import assert from "node:assert/strict";
import { enqueue, loadOutbox, flushOutbox } from "../src/lib/journey/outbox.ts";
const storage = new Map();
const setItem = (k, v) => storage.set(k, v);
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k) => storage.get(k) ?? null,
    setItem,
    removeItem: (k) => storage.delete(k),
  },
});
const item = {
  action: "contact",
  memberId: crypto.randomUUID(),
  data: {},
  summary: "Test",
  name: "Test",
};
localStorage.setItem = () => {
  throw Error("Storage full");
};
assert.throws(() => enqueue("first", item));
localStorage.setItem = () => {};
assert.throws(() => enqueue("first", item));
localStorage.setItem = setItem;
enqueue("first", item);
assert.deepEqual(loadOutbox("second"), []);
const posts = [];
globalThis.fetch = async (url, o) => {
  if (!o.body) return Response.json({ detail: { person: { version: 7 } } });
  posts.push(o.body);
  if (posts.length === 1) throw Error("Lost reply");
  if (posts.length === 2) return new Response("<html>Sign in</html>");
  return Response.json({ ok: true });
};
assert.equal((await flushOutbox("first")).waiting, 1);
assert.equal((await flushOutbox("second")).waiting, 0);
assert.equal((await flushOutbox("first")).waiting, 1);
const [one, two] = await Promise.all([
  flushOutbox("first"),
  flushOutbox("first"),
]);
assert.equal(one.sent, 1);
assert.equal(two.sent, 1);
assert.equal(posts.length, 3);
assert.equal(JSON.parse(posts[0]).queueOwner, "first");
assert.equal(new Set(posts).size, 1);
assert.equal(loadOutbox("first").length, 0);
console.log(
  "PASS blocked storage, failed writes, lost reply, sign-in HTML, isolated and coalesced retry",
);
