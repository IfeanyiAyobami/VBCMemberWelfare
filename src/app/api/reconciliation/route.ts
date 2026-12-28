import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { readJson } from "@/lib/reliability/json";

export async function POST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin." }, 403);
  try {
    const { op, ...p } = await readJson(req, 4096);
    if (typeof op !== "string")
      return authJSON({ message: "Choose an action." }, 400);
    const client = await createClient();
    const {
      data: { user },
    } = await client.auth.getUser();
    if (!user) return authJSON({ message: "Sign in again to continue." }, 401);
    // The RPC uses the caller's own session and rechecks scope on each write.
    const { data, error } = await client.rpc("vbc_reconcile", { op, p });
    if (!error) return authJSON(data);
    if (error.code === "42501")
      return authJSON(
        {
          message:
            "This action needs an authorised account. Ask Church Office to review this link.",
        },
        403,
      );
    if (error.code === "40001")
      return authJSON(
        {
          message:
            "The details changed. Reopen this account and select the member again.",
        },
        409,
      );
    if (error.code === "23505")
      return authJSON(
        {
          message:
            "A link already exists. Ask Church Office to check both profiles.",
        },
        409,
      );
    if (error.code === "22023")
      return authJSON(
        { message: "Check the account, member and reason before continuing." },
        400,
      );
    return authJSON(
      { message: "Directory linking is unavailable. Check migration 060." },
      503,
    );
  } catch {
    return authJSON(
      { message: "Could not check the directory. Please try again." },
      400,
    );
  }
}
