import type { NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { getStaffSession } from "@/lib/auth/staff";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { adminDb } from "@/lib/home-cell/admin";
import { authRateLimit } from "@/lib/home-cell/rate-limit";
import { PayloadError, readJson } from "@/lib/reliability/json";

const unavailable = () =>
  authJSON(
    {
      message:
        "Could not confirm account creation. Check Authentication and staff records before retrying.",
    },
    503,
  );

export async function POST(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin." }, 403);
  try {
    const client = await createClient();
    const session = await getStaffSession(client);
    if (session.status !== "ready" || session.staff.role !== "administrator")
      return authJSON({ message: "Sign in as a Church Administrator." }, 403);
    const input = await readJson(req, 2048);
    const name =
      typeof input.name === "string"
        ? input.name.trim().replace(/\s+/g, " ")
        : "";
    const email =
      typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    if (
      name.length < 2 ||
      name.length > 120 ||
      /[\u0000-\u001f]/.test(name) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      email.endsWith(".invalid") ||
      input.confirm !== true
    )
      return authJSON(
        {
          message: "Check the full name, email and administrator confirmation.",
        },
        400,
      );
    const actor = session.staff.user_id;
    const limited = await authRateLimit(req, "login", "office-create:" + actor);
    if (limited) return limited;
    const db = adminDb();
    // Only a new Auth identity can be enrolled. Never look up and promote an existing login.
    const created = await db.auth.admin.createUser({
      email,
      password: "Aa9!" + randomBytes(36).toString("base64url"),
      email_confirm: true,
      app_metadata: { office_created_by: actor, office_setup_pending: true },
    });
    if (created.error) {
      if (
        ["email_exists", "user_already_exists"].includes(
          created.error.code ?? "",
        ) ||
        created.error.status === 422
      )
        return authJSON(
          {
            message:
              "Email unavailable. Check for an existing login. No existing account was changed.",
          },
          409,
        );
      return unavailable();
    }
    const id = created.data.user.id;
    let committed = false;
    try {
      const link = await db.auth.admin.generateLink({
        type: "recovery",
        email,
      });
      if (
        link.error ||
        link.data.user.id !== id ||
        !link.data.properties.hashed_token
      )
        return unavailable();
      // Use the caller's RLS policies for the role grant. Never upsert or accept a client-supplied role.
      const grant = await client.from("care_staff").insert({
        user_id: id,
        display_name: name,
        role: "administrator",
        is_active: true,
      });
      if (grant.error) return unavailable();
      committed = true;
      return authJSON(
        {
          user_id: id,
          setup:
            "/access/setup#" +
            encodeURIComponent(link.data.properties.hashed_token),
        },
        201,
      );
    } finally {
      if (!committed) {
        const cleanup = await db.auth.admin.deleteUser(id);
        if (cleanup.error)
          console.error(
            JSON.stringify({ event: "office_setup_cleanup_failed", actor, id }),
          );
      }
    }
  } catch (e) {
    return e instanceof PayloadError
      ? authJSON({ message: e.message }, e.status)
      : unavailable();
  }
}
