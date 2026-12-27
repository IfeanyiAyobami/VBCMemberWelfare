// Run only on a private backup computer, never in a browser or serverless job.
import { createClient } from "@supabase/supabase-js";
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import {
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, sep, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";
const root = fileURLToPath(new URL("../", import.meta.url));
function check(ok, label) {
  if (!ok) throw Error(label);
}
async function external(p) {
  check(isAbsolute(p), "Use absolute paths");
  const path = await realpath(p);
  const rel = relative(await realpath(root), path);
  check(
    rel.startsWith(".." + sep) || isAbsolute(rel),
    "Keep private files outside the project",
  );
  return path;
}
function run(tool, args) {
  const result = spawnSync(tool, args, {
    windowsHide: true,
    encoding: "utf8",
    maxBuffer: 32000000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  check(result.status === 0, "External command failed");
  return result.stdout;
}
async function digest(file) {
  const h = createHash("sha256");
  for await (const part of createReadStream(file)) h.update(part);
  return h.digest("hex");
}
export async function verify(folder) {
  const manifest = JSON.parse(
    await readFile(join(folder, "manifest.json"), "utf8"),
  );
  check(
    manifest.format === 1 && manifest.files[0]?.file === "database.dump",
    "Bad manifest",
  );
  for (const entry of manifest.files) {
    check(
      /^(database\.dump|object-[0-9]+)$/.test(entry.file) &&
        (await digest(join(folder, entry.file))) === entry.sha256,
      "Integrity check failed",
    );
  }
  return manifest.files.length;
}
export async function capture(cfg, storage, execute = run) {
  check(
    /^[a-z0-9]{20}$/.test(cfg.project) &&
      /^[A-Za-z0-9_-]{1,60}$/.test(cfg.service),
    "Check project, service and recipient certificate",
  );
  const cert = await external(cfg.recipient);
  const dest = await external(cfg.destination);
  const folder = await mkdtemp(join(tmpdir(), "vbc-"));
  const output = join(
    dest,
    "vbc-" +
      new Date().toISOString().replace(/[:.]/g, "-") +
      "-" +
      randomUUID() +
      ".tar.cms",
  );
  const part = output + ".part";
  try {
    const dump = join(folder, "database.dump");
    execute("pg_dump", [
      "--format=custom",
      "--no-password",
      "--file",
      dump,
      "--dbname=service=" + cfg.service,
    ]);
    const toc = execute("pg_restore", ["--list", dump]);
    for (const table of [
      "public care_members",
      "public hco_attendance",
      "auth users",
      "care_private actions_log",
      "storage objects",
    ])
      check(toc.includes("TABLE DATA " + table + " "), "Missing expected data");
    const files = [{ file: "database.dump", sha256: await digest(dump) }];
    const buckets = [];
    const result = await storage.listBuckets();
    check(!result.error && Array.isArray(result.data), "Bucket list failed");
    for (const bucket of result.data) {
      const client = storage.from(bucket.name);
      buckets.push(bucket);
      const paths = [""];
      const seen = new Set();
      while (paths.length) {
        const prefix = paths.pop();
        for (let offset = 0; ; offset += 100) {
          const list = await client.list(prefix, {
            limit: 100,
            offset,
            sortBy: { column: "name", order: "asc" },
          });
          check(!list.error && Array.isArray(list.data), "Storage list failed");
          for (const obj of list.data) {
            check(
              obj.name &&
                !obj.name.includes("/") &&
                ![".", ".."].includes(obj.name),
              "Bad storage name",
            );
            const path = prefix ? prefix + "/" + obj.name : obj.name;
            check(!seen.has(path), "Storage changed during copy");
            seen.add(path);
            if (obj.id === null) {
              paths.push(path);
              continue;
            }
            const download = await client.download(path);
            check(
              !download.error &&
                download.data &&
                (!Number.isFinite(obj.metadata?.size) ||
                  download.data.size === obj.metadata.size),
              "Storage object missing or size changed",
            );
            const file = "object-" + files.length;
            await pipeline(
              Readable.fromWeb(download.data.stream()),
              createWriteStream(join(folder, file), {
                flags: "wx",
                mode: 0o600,
              }),
            );
            files.push({
              file,
              bucket: bucket.name,
              path,
              metadata: obj.metadata,
              sha256: await digest(join(folder, file)),
            });
          }
          if (list.data.length < 100) break;
        }
      }
    }
    await writeFile(
      join(folder, "manifest.json"),
      JSON.stringify({
        format: 1,
        project: cfg.project,
        created: new Date(),
        files,
        buckets,
      }),
      { mode: 0o600 },
    );
    await verify(folder);
    const tar = folder + ".tar";
    try {
      run("tar", ["-cf", tar, "-C", folder, "."]);
      run("openssl", [
        "cms",
        "-encrypt",
        "-binary",
        "-aes-256-gcm",
        "-stream",
        "-outform",
        "DER",
        "-in",
        tar,
        "-out",
        part,
        "-recip",
        cert,
        "-keyopt",
        "rsa_padding_mode:oaep",
        "-keyopt",
        "rsa_oaep_md:sha256",
      ]);
    } finally {
      await rm(tar, { force: true });
    }
    const sum = await digest(part);
    await rename(part, output);
    await writeFile(output + ".sha256", sum + "\n", { flag: "wx" });
    return output;
  } finally {
    await rm(folder, { recursive: true, force: true });
    await rm(part, { force: true });
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    process.umask(0o077);
    const [op, arg] = process.argv.slice(2);
    const input = await external(arg);
    if (op === "--verify") console.log("Files verified:", await verify(input));
    else if (op === "--check")
      check(
        (await readFile(input + ".sha256", "utf8")).trim() ===
          (await digest(input)),
        "Checksum mismatch",
      );
    else {
      check(op === "--config", "Choose --config, --check or --verify");
      const cfg = JSON.parse(await readFile(input, "utf8"));
      check(
        /^[a-z0-9]{20}$/.test(cfg.project) &&
          /^[A-Za-z0-9_-]{1,60}$/.test(cfg.service),
        "Invalid config",
      );
      const key = (await readFile(await external(cfg.keyFile), "utf8")).trim();
      const storage = createClient(
        "https://" + cfg.project + ".supabase.co",
        key,
        { auth: { persistSession: false, autoRefreshToken: false } },
      ).storage;
      await capture(cfg, storage);
    }
    console.log("Successful", op, new Date().toISOString());
  } catch {
    console.error(
      "VBC backup check failed. Inspect tools, private settings, space and connectivity before relying on this backup.",
    );
    process.exitCode = 1;
  }
}
