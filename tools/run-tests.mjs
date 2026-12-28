// Runs every "test:*" script in package.json plus "npm test", so a new suite
// is checked in CI without editing the workflow. Browser suites that need a
// production build or a running server are run as separate workflow steps.
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const SEPARATE = new Set([
  "test:all",
  "test:auth", // runs its own build; CI runs the gateway part after the build step
  "test:auth:dev", // needs a running dev server
  "test:home-cell:browser",
  "test:form-fields",
  "test:member-portal:browser",
]);
const scripts = JSON.parse(readFileSync("package.json", "utf8")).scripts;
const names = Object.keys(scripts).filter(
  (name) => name.startsWith("test:") && !SEPARATE.has(name),
);
names.push("test");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const failed = [];
for (const name of names) {
  const started = Date.now();
  const run = spawnSync(npm, ["run", "-s", name], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  const seconds = ((Date.now() - started) / 1000).toFixed(0);
  if (run.status === 0) console.log(`OK   ${name} (${seconds}s)`);
  else {
    console.log(`FAIL ${name} (${seconds}s)`);
    failed.push(name);
  }
}
console.log(`${names.length - failed.length}/${names.length} suites passed.`);
if (failed.length) {
  console.log("Failed: " + failed.join(", "));
  process.exitCode = 1;
}
