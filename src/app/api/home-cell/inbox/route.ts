import { type NextRequest } from "next/server";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { actor } from "@/lib/home-cell/admin";
import { readJson } from "@/lib/reliability/json";
export async function POST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin." }, 403);
  try {
    const { op, viewer, ...p } = await readJson(req, 2048);
    const a = await actor();
    if (viewer !== a.user.id) throw Error();
    const { data, error } = await a.db.rpc("vbc_cell_inbox", {
      u: a.user.id,
      op,
      p,
    });
    if (error)
      return authJSON({ message: "Refresh to check the assignment." }, 409);
    return authJSON(data);
  } catch {
    return authJSON({ message: "Sign in again." }, 403);
  }
}
