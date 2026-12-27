import { type NextRequest } from "next/server";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { adminDb } from "@/lib/home-cell/admin";
import { createHash } from "node:crypto";
import { readJson } from "@/lib/reliability/json";
export async function POST(req: NextRequest) {
  const raw = req.cookies.get("vbc-member-session")?.value;
  if (!hasSameOrigin(req) || !raw || !/^[a-f0-9]{64}$/.test(raw))
    return authJSON({ message: "Sign in again." }, 403);
  try {
    const { request, field, value } = await readJson(req, 2500);
    const { data, error } = await adminDb().rpc("vbc_request_update", {
      digest: createHash("sha256").update(raw).digest("hex"),
      rid: request ?? null,
      body: { field, value },
    });
    if (error) throw Error();
    return authJSON(data);
  } catch {
    return authJSON(
      { message: "Check your request or contact the office." },
      400,
    );
  }
}
