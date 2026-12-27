import { capture, verify } from "../tools/backup-059.mjs";
import {
  mkdtemp,
  rm,
  mkdir,
  writeFile,
  readFile,
  readdir,
} from "node:fs/promises";
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const folder = await mkdtemp(join(tmpdir(), "vbc-test-"));

const cmd = (tool, ...args) =>
  execFileSync(tool, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
try {
  const recipient = join(folder, "cert.pem"),
    key = join(folder, "key.pem");
  cmd(
    "openssl",
    "req",
    "-new",
    "-x509",
    "-newkey",
    "rsa:3072",
    "-nodes",
    "-keyout",
    key,
    "-out",
    recipient,
    "-days",
    "1",
    "-subj",
    "/CN=VBCFixture",
  );
  const cfg = {
    project: "a".repeat(20),
    service: "test",
    destination: folder,
    recipient,
  };
  const storage = {
    listBuckets: async () => ({ data: [{ name: "test" }] }),
    from: () => ({
      list: async (prefix, { offset }) => ({
        data: prefix
          ? [{ id: "x", name: "photo" }]
          : offset
            ? [{ id: null, name: "subfolder" }]
            : Array.from({ length: 100 }, (_, i) => ({
                name: String(i),
                id: String(i),
              })),
      }),
      download: async (path) => ({ data: new Blob([path]) }),
    }),
  };
  const execute = (tool, args) => {
    if (tool === "pg_dump")
      writeFileSync(args[args.indexOf("--file") + 1], "sample");
    else
      return [
        "public care_members",
        "public hco_attendance",
        "auth users",
        "care_private actions_log",
        "storage objects",
      ]
        .map((n) => "TABLE DATA " + n + " sample")
        .join("\n");
  };
  await assert.rejects(
    capture(cfg, { listBuckets: async () => ({ error: true }) }, execute),
  );
  assert.equal(
    (await readdir(folder)).some(
      (f) => f.endsWith(".cms.part") || f.endsWith(".tar.cms"),
    ),
    false,
  );
  const output = await capture(cfg, storage, execute);
  cmd(process.execPath, "tools/backup-059.mjs", "--check", output);
  cmd(
    "openssl",
    "cms",
    "-decrypt",
    "-binary",
    "-inform",
    "DER",
    "-in",
    output,
    "-recip",
    recipient,
    "-inkey",
    key,
    "-out",
    join(folder, "test.tar"),
  );
  const dest = join(folder, "verify");
  await mkdir(dest);
  cmd("tar", "-xf", join(folder, "test.tar"), "-C", dest);
  assert.equal(await verify(dest), 102);
  assert.equal(
    await readFile(join(dest, "object-101"), "utf8"),
    "subfolder/photo",
  );
  await writeFile(join(dest, "object-101"), "changed");
  await assert.rejects(verify(dest));
  console.log(
    "PASS disposable encrypted backup, failed listing, paging, nested files, decryption, tamper detection",
  );
} finally {
  await rm(folder, { recursive: true, force: true });
}
