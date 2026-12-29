// 4.24.2: read functions reached by PIN cell logins must not be STABLE/IMMUTABLE, because the
// access check syncs the cell login (an UPDATE) and PostgREST runs STABLE functions read-only.
import fs from "node:fs";
import assert from "node:assert/strict";
const dir = new URL("../supabase/", import.meta.url);
const files = fs.readdirSync(dir).filter((f) => /^\d{3}_.*\.sql$/.test(f)).sort();
const defs = new Map();
for (const f of files) {
  const s = fs.readFileSync(new URL(f, dir), "utf8");
  for (const m of s.matchAll(/create or replace function ([\w.]+)\((.*?)\)\s*returns(.*?)as \$\$(.*?)\$\$/gis))
    defs.set(m[1].toLowerCase(), { file: f, nonVolatile: /\b(stable|immutable)\b/i.test(m[3]), body: m[4].toLowerCase() });
}
const writers = new Set(["public.hco_cell_login_sync"]);
for (let grew = true; grew; ) {
  grew = false;
  for (const [n, d] of defs) if (!writers.has(n) && [...writers].some((w) => d.body.includes(w.split(".").pop() + "("))) { writers.add(n); grew = true; }
}
const fix = fs.readFileSync(new URL("062_pin_leader_reads.sql", dir), "utf8").toLowerCase();
const left = [...writers].filter((n) => defs.get(n)?.nonVolatile && !new RegExp(`alter function ${n.replace(".", "\\.")}\\([^)]*\\) volatile`).test(fix));
assert.deepEqual(left, [], "STABLE functions that reach hco_cell_login_sync: " + left.join(", "));
assert.ok(/begin;[\s\S]*commit;/.test(fix), "062 runs in one transaction");
console.log("PASS PIN cell-login read functions are volatile (" + [...writers].filter((n) => defs.get(n)?.nonVolatile).length + " fixed in 062)");
