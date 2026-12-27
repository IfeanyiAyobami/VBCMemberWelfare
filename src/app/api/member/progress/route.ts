import type { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { authJSON } from "@/lib/auth/http";
import { adminDb } from "@/lib/home-cell/admin";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const raw = req.cookies.get("vbc-member-session")?.value;
  if (!raw || !/^[a-f0-9]{64}$/.test(raw))
    return authJSON({ message: "Please sign in again." }, 401);
  try {
    const { data, error } = await adminDb().rpc("vbc_my_progress", {
      session_digest: createHash("sha256").update(raw).digest("hex"),
    });
    if (error) throw Error();
    return data
      ? authJSON(data)
      : authJSON({ message: "Please sign in again." }, 401);
  } catch {
    return authJSON(
      { message: "Your progress is unavailable. Try again later." },
      503,
    );
  }
}
