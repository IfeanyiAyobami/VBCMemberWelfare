import type { NextRequest } from "next/server";
import {
  validGatewayToken,
  gatewayTokenConfigured,
} from "@/lib/guests/gateway-auth";
import { adminDb } from "@/lib/home-cell/admin";
import { isMemberId } from "@/lib/members/model";
import { authJSON } from "@/lib/auth/http";
import { readJson, PayloadError } from "@/lib/reliability/json";
export async function POST(req: NextRequest) {
  const token = process.env.VBC_MEMBER_CARE_GATEWAY_TOKEN || "";
  if (
    process.env.VBC_MEMBER_CARE_GATEWAY_ENABLED !== "true" ||
    !gatewayTokenConfigured(token) ||
    !validGatewayToken(req.headers.get("authorization"), token)
  )
    return authJSON({ success: false }, 403);
  try {
    const b = await readJson(req, 4096);
    if (!isMemberId(b.reference)) return authJSON({ success: false }, 400);
    const payload: Record<string, string> = {};
    for (const [key, max] of Object.entries({
      name: 160,
      contact: 254,
      address: 600,
      occupation: 150,
      birthday: 10,
      anniversary: 10,
      marital: 40,
      joined: 20,
      cfc: 20,
      team: 160,
      cell: 160,
      email: 254,
    })) {
      const v = b[key];
      if (v === undefined || v === "") continue;
      if (typeof v !== "string" || v.length > max)
        return authJSON({ success: false }, 400);
      payload[key] = v.trim();
    }
    if (
      !payload.name ||
      payload.name.length < 3 ||
      !payload.contact ||
      !(
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.contact) ||
        /^\+?[\d ()-]{7,25}$/.test(payload.contact)
      )
    )
      return authJSON({ success: false }, 400);
    const { data, error } = await adminDb().rpc("vbc_web_member", {
      rid: b.reference,
      payload,
    });
    if (error || data !== true)
      return authJSON({ success: false }, error?.code === "23505" ? 409 : 503);
    return authJSON({ success: true, reference: b.reference });
  } catch (e) {
    return authJSON(
      { success: false },
      e instanceof PayloadError ? e.status : 503,
    );
  }
}
