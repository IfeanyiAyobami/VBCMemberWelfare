import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { readJson } from "@/lib/reliability/json";

const OPS = new Set(["find", "preview", "erase", "log"]);

/** Church Office data-protection requests. The RPC rechecks role and authenticator. */
export async function POST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin." }, 403);
  try {
    const { op, ...p } = await readJson(req, 2048);
    if (typeof op !== "string" || !OPS.has(op))
      return authJSON({ message: "Choose an action." }, 400);
    const client = await createClient();
    const {
      data: { user },
    } = await client.auth.getUser();
    if (!user) return authJSON({ message: "Sign in again to continue." }, 401);
    const { data, error } = await client.rpc("vbc_privacy", { op, p });
    if (!error) return authJSON(data);
    if (error.code === "42501")
      return authJSON({ message: "Only a verified Church Office administrator can do this." }, 403);
    if (error.code === "22023")
      return authJSON(
        {
          message:
            op === "erase"
              ? "Type ERASE and give a reason of at least 5 characters. A person can only be erased once."
              : "Check the search or person and try again.",
        },
        400,
      );
    return authJSON({ message: "Data protection tools are unavailable. Check migration 061." }, 503);
  } catch {
    return authJSON({ message: "Could not complete the request. Please try again." }, 400);
  }
}
