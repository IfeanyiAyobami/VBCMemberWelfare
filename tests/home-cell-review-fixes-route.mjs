import assert from "node:assert/strict";
import { readFile, writeFile, unlink } from "node:fs/promises";
import ts from "typescript";
import { monthRange, fetchMonth } from "../src/lib/home-cell/month-data.ts";
const A = "90000000-0000-4000-8000-000000000001",
  B = "90000000-0000-4000-8000-000000000002";
let coordinator = false,
  admin = false,
  roles = [{ role: "cell_leader", cell_id: "c" }],
  reportQueries = 0,
  reportScope,
  fail = false;
const cells = [
  { id: "c", area_id: A },
  { id: "d", area_id: B },
];
const db = {
  from(table) {
    if (table === "hco_area_reports") reportQueries++;
    const q = {
      select() {
        return q;
      },
      in(k, v) {
        if (table === "hco_area_reports") reportScope = v;
        return q;
      },
      gte() {
        return q;
      },
      lte() {
        return q;
      },
      order() {
        return q;
      },
      limit() {
        return q;
      },
      then(resolve) {
        return Promise.resolve(
          resolve({
            data:
              table === "hco_area_reports"
                ? reportScope.map((id) => ({
                    area_id: id,
                    notes: { care: "Fictional private note" },
                  }))
                : table === "hco_cells"
                  ? cells.map((c) => ({ ...c, landmark: null, map_url: null }))
                  : [],
            error: fail ? { code: "XX", message: "failed" } : null,
          }),
        );
      },
    };
    return q;
  },
};
globalThis.__review = {
  withRoute: (l, m, h) => h,
  authJSON: (b, s = 200) => Response.json(b, { status: s }),
  workspaceScope: async () => ({
    user: { id: "fixture" },
    churchAdmin: admin,
    coordinator,
    assignments: roles,
    cells,
    db,
  }),
};
const file = new URL("../.review-extras-test.mjs", import.meta.url);
let source = ts
  .transpileModule(
    await readFile("src/app/api/home-cell/extras/route.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    },
  )
  .outputText.replace(/^import[\s\S]*?;/gm, "");
await writeFile(
  file,
  "const {withRoute,authJSON,workspaceScope}=globalThis.__review;\n" + source,
);
try {
  const { GET } = await import(file.href);
  const req = () => ({
    nextUrl: new URL(
      "https://fixture.test/api/home-cell/extras?from=2026-09-01&to=2026-09-30",
    ),
  });
  let response = await GET(req());
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).areaReports, []);
  assert.equal(reportQueries, 0);
  roles = [
    { role: "area_leader", area_id: A },
    { role: "cell_leader", cell_id: "d" },
  ];
  response = await GET(req());
  assert.equal(response.status, 200);
  assert.deepEqual(reportScope, [A]);
  assert.equal((await response.json()).areaReports.length, 1);
  roles = [{ role: "cell_leader", cell_id: "c" }];
  coordinator = true;
  await GET(req());
  assert.deepEqual(reportScope, [A, B]);
  coordinator = false;
  admin = true;
  await GET(req());
  assert.deepEqual(reportScope, [A, B]);
  admin = false;
  roles = [{ role: "cell_leader", cell_id: "c" }];
  response = await GET(req());
  assert.deepEqual((await response.json()).areaReports, []);
  fail = true;
  assert.equal((await GET(req())).status, 503);
  console.log(
    "PASS private area notes: Cell Leader and linked Cell Leader get no report query, Area Leader sees only assigned area, Coordinator/Admin see all; database failures fail closed",
  );
} finally {
  await unlink(file);
  delete globalThis.__review;
}
assert.deepEqual(monthRange("2024-02-01"), {
  from: "2024-02-01",
  to: "2024-02-29",
});
assert.deepEqual(monthRange("2026-12-01"), {
  from: "2026-12-01",
  to: "2026-12-31",
});
const savedFetch = globalThis.fetch;
let calls = [];
try {
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return Response.json(
      String(url).includes("/extras")
        ? {
            ready: true,
            areaReports: [{ report_month: "2026-03-01", status: "approved" }],
          }
        : { meetings: [{ meeting_date: "2026-03-01" }] },
    );
  };
  const m = await fetchMonth("2026-03-01");
  assert.equal(m.extras.areaReports[0].status, "approved");
  assert.equal(calls.length, 2);
  for (const url of calls) {
    assert(url.includes("from=2026-03-01"));
    assert(url.includes("to=2026-03-31"));
  }
  globalThis.fetch = async () =>
    Response.json({ message: "Complete records unavailable" }, { status: 422 });
  await assert.rejects(
    fetchMonth("2026-03-01"),
    /Complete records unavailable/,
  );
  globalThis.fetch = async (url) =>
    Response.json(String(url).includes("/extras") ? { ready: false } : {});
  await assert.rejects(fetchMonth("2026-03-01"), /migration 036/);
  console.log(
    "PASS historical months: full month boundaries including leap year, saved status retained, load failure throws instead of zero/empty report",
  );
} finally {
  globalThis.fetch = savedFetch;
}
// The create route is new; test its server-side guard and exact retry payload too.
let active = true,
  canCreate = false,
  dbFailure = false,
  createdArgs;
const createFile = new URL("../.review-create-test.mjs", import.meta.url);
globalThis.__reviewCreate = {
  withRoute: (l, m, h) => h,
  authJSON: (b, s = 200) => Response.json(b, { status: s }),
  hasSameOrigin: (r) => r.headers.get("origin") === "https://fixture.test",
  UUID: /^[0-9a-f-]{36}$/i,
  MAP_LINK: /^https:\/\/maps\.app\.goo\.gl\//,
  workspaceScope: async () => {
    if (!active) throw Error("UNAUTHENTICATED");
    return {
      user: { id: A },
      churchAdmin: false,
      coordinator: canCreate,
      db: {
        rpc: async (name, args) => {
          assert.equal(name, "hco_cell_create");
          createdArgs = args;
          return {
            data: { id: B },
            error: dbFailure
              ? { code: "XX", message: "persistence failed" }
              : null,
          };
        },
      },
    };
  },
};
source = ts
  .transpileModule(
    await readFile("src/app/api/home-cell/cells/route.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    },
  )
  .outputText.replace(/^import[\s\S]*?;/gm, "");
await writeFile(
  createFile,
  "const {withRoute,authJSON,hasSameOrigin,UUID,MAP_LINK,workspaceScope}=globalThis.__reviewCreate;\n" +
    source,
);
try {
  const { POST } = await import(createFile.href);
  const payload = {
    request_id: A,
    area_id: B,
    name: " New cell ",
    address: " Fictional Road ",
    landmark: " Gate ",
    map_url: "",
  };
  const request = (body = payload, origin = "https://fixture.test") =>
    new Request("https://fixture.test/api/home-cell/cells", {
      method: "POST",
      headers: { origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  assert.equal(
    (await POST(request(payload, "https://foreign.test"))).status,
    403,
  );
  active = false;
  assert.equal((await POST(request())).status, 403);
  active = true;
  assert.equal((await POST(request())).status, 403);
  assert.equal(createdArgs, undefined);
  canCreate = true;
  assert.equal((await POST(request({ ...payload, name: "" }))).status, 400);
  assert.equal(
    (await POST(request({ ...payload, map_url: "https://other.example/maps" })))
      .status,
    400,
  );
  assert.equal((await POST(request())).status, 200);
  assert.equal(createdArgs.p_request, A);
  assert.equal(createdArgs.p_actor, A);
  assert.deepEqual(createdArgs.p_data, {
    name: "New cell",
    area_id: B,
    address: "Fictional Road",
    landmark: "Gate",
    map_url: "",
  });
  dbFailure = true;
  const response = await POST(request());
  assert.equal(response.status, 409);
  assert.equal((await response.json()).ok, undefined);
  console.log(
    "PASS atomic create route: origin/auth/role/input guards, stable retry key, normalized single RPC and failed persistence never reports success",
  );
} finally {
  await unlink(createFile);
  delete globalThis.__reviewCreate;
}
