import { NextRequest } from "next/server";
import { actor } from "@/lib/home-cell/admin";
import { withRoute } from "@/lib/home-cell/route";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";

export const dynamic = "force-dynamic";

const denied = () =>
  authJSON(
    {
      message:
        "Sign in with your Church Admin or Home Cell Coordinator password.",
    },
    403,
  );
const invalid = () =>
  authJSON(
    { message: "Check the details and give a reason before saving." },
    400,
  );
const actions = new Set([
  "wait",
  "archive",
  "map",
  "restore",
  "same",
  "distinct",
  "place",
  "visit",
  "reconcile",
  "mark",
  "release",
]);
const fields = new Set([
  "id",
  "revision",
  "reason",
  "cell",
  "existing",
  "address",
  "leader",
  "surname",
  "given",
  "amount",
  "reference",
  "phone",
  "verified",
  "value",
]);
const messages: Record<string, string> = {
  NO_IMPORT:
    "Finish the December import and run migration 055 before opening the review centre.",
  MATCH:
    "There may already be a record for this person. Check People before adding another profile.",
  CHECK_REGISTER:
    "The register is closed, has a different mark, or the date is unavailable. Check the original report. Nothing was changed.",
  CELL_NOT_READY: "Check the active area and cell in Home cells first.",
  DUPLICATE_FIRST: "Check the duplicate profiles before placing this person.",
  DIRECTORY_CHANGED:
    "The directory has different details. Check Home cells and Leader contacts, then refresh.",
};

async function handle(req: NextRequest) {
  const save = req.method === "POST";
  if (save && !hasSameOrigin(req)) return denied();
  let a;
  try {
    a = await actor();
  } catch (e) {
    if (e instanceof Error && e.message === "UNAUTHENTICATED")
      return authJSON({ message: "Sign in again to continue." }, 401);
    if (
      e instanceof Error &&
      [
        "NO_ACCESS",
        "SUSPENDED",
        "FORBIDDEN",
        "PASSWORD_CHANGE_REQUIRED",
      ].includes(e.message)
    )
      return denied();
    throw e;
  }
  if (
    !(a.churchAdmin || a.coordinator) ||
    a.user.app_metadata?.hco_cell_login_for
  )
    return denied();

  let action = "read";
  let input: Record<string, unknown>;
  if (save) {
    const body = await req.json();
    if (!body || !actions.has(body.action)) return invalid();
    action = body.action;
    const { action: _action, ...data } = body;
    if (
      !Number.isSafeInteger(data.revision) ||
      data.revision < 1 ||
      typeof data.id !== "string" ||
      !/^[a-z]+:[0-9]+$/.test(data.id) ||
      typeof data.reason !== "string" ||
      data.reason.trim().length < 6 ||
      Object.entries(data).some(
        ([k, v]) =>
          !fields.has(k) ||
          (k !== "revision" && (typeof v !== "string" || v.length > 500)),
      )
    )
      return invalid();
    input = data;
  } else {
    const section = req.nextUrl.searchParams.get("section") || "";
    const before = req.nextUrl.searchParams.get("before");
    if (
      ![
        "",
        "cells",
        "people",
        "duplicates",
        "visits",
        "attendance",
        "finance",
        "contacts",
        "history",
      ].includes(section) ||
      (before !== null && !/^[1-9][0-9]{0,17}$/.test(before))
    )
      return invalid();
    input = { section, before };
  }
  const { data, error } = await a.db.rpc("hco_import_review", {
    p_actor: a.user.id,
    p_action: action,
    p_data: input,
  });
  if (!error) return authJSON(data);
  if (error.code === "42501") return denied();
  if (error.code === "40001" || error.code === "23505")
    return authJSON(
      {
        message:
          "Another record has changed or already exists. Refresh and check before trying again.",
        stale: true,
      },
      409,
    );
  if (Object.hasOwn(messages, error.message))
    return authJSON({ message: messages[error.message] }, 422);
  if (error.code.startsWith("22") || error.code === "23514") return invalid();
  return authJSON(
    {
      message:
        "Review is unavailable. Check migrations 055 and 056 or try again later.",
    },
    503,
  );
}
export const GET = withRoute("import-review", "GET", handle);
export const POST = withRoute("import-review", "POST", handle);
