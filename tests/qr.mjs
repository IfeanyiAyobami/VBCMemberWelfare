// 4.22.0: the poster QR encoder matches a reference encoder module for module.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { encodeQR, qrSvg } from "../src/lib/qr/qr.ts";
const cases = JSON.parse(readFileSync("tests/fixtures/qr-reference.json", "utf8"));
for (const c of cases) {
  const q = encodeQR(c.text, c.mask, c.version);
  assert.equal(q.size, 17 + 4 * c.version, "version for " + c.text.slice(0, 20));
  assert.deepEqual(q.modules.map((r) => r.map((x) => (x ? "1" : "0")).join("")), c.rows, `matrix v${c.version} mask ${c.mask}`);
}
assert.match(qrSvg("https://vinebranchchurch.org/"), /^<svg [^>]+viewBox="0 0 \d+ \d+"/);
assert.throws(() => encodeQR("x".repeat(500)), /too long/);
console.log(`PASS QR encoder matches the reference for ${cases.length} versions and masks`);
