import { after, type NextRequest } from "next/server";
import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";
import { isIP } from "node:net";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { REMEMBER_SECONDS } from "@/lib/auth/persistence";
import { adminDb } from "@/lib/home-cell/admin";
import { loginIdentity } from "@/lib/home-cell/identity";
import { hashPin, checkPin, validPin, weakPin } from "@/lib/home-cell/pin";
import { deliverySettings, deliverMemberCode } from "@/lib/member-delivery";
import { readJson, PayloadError } from "@/lib/reliability/json";

export const dynamic = "force-dynamic";
const session = "vbc-member-session",
  proofCookie = "vbc-member-proof";
const cookie = {
  path: "/api/member",
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
};
const token = () => randomBytes(32).toString("hex");
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const fail = (message: string, status = 400) => authJSON({ message }, status);
const unavailable = () =>
  fail(
    "Member access is temporarily unavailable. Please try again later.",
    503,
  );
const badCode = () =>
  fail(
    "That code is incorrect or expired. Use the latest code on this device.",
  );
const wrong = () =>
  fail(
    "Unable to sign in. Check your details, reset your PIN or try later.",
    401,
  );

function mac(...parts: string[]) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret || secret.length < 32) throw Error("CONFIG");
  return createHmac("sha256", secret)
    .update(JSON.stringify(["vbc-member-v1", ...parts]))
    .digest("hex");
}
async function call(action: string, p: Record<string, unknown>) {
  const { data, error } = await adminDb().rpc("vbc_portal", {
    p_action: action,
    p,
  });
  if (error) throw Error("PORTAL_UNAVAILABLE");
  return data;
}
async function allowed(key: string, limit: number, seconds: number) {
  const { data, error } = await adminDb().rpc("hco_rate_limit", {
    p_bucket: mac("limit", key),
    p_limit: limit,
    p_window: seconds,
  });
  if (error || typeof data?.allowed !== "boolean")
    throw Error("LIMIT_UNAVAILABLE");
  return data.allowed as boolean;
}
export async function GET(req: NextRequest) {
  const raw = req.cookies.get(session)?.value;
  if (!raw || !/^[a-f0-9]{64}$/.test(raw)) return authJSON({ member: null });
  try {
    const member = await call("me", { session: digest(raw) });
    return authJSON({
      member: member
        ? { name: member.name, cell: member.cell, channel: member.channel }
        : null,
    });
  } catch {
    return unavailable();
  }
}

export async function POST(req: NextRequest) {
  if (!hasSameOrigin(req)) return fail("Please use the church website.", 403);
  try {
    const b = await readJson(req, 1536);
    const action = b.action;
    if (action === "logout") {
      const raw = req.cookies.get(session)?.value;
      if (raw) await call("logout", { session: digest(raw) });
      const res = authJSON({ ok: true });
      for (const name of [session, proofCookie])
        res.cookies.set(name, "", { ...cookie, maxAge: 0 });
      return res;
    }
    const id =
      typeof b.identifier === "string" && b.identifier.length <= 254
        ? loginIdentity(b.identifier)
        : null;
    const contact = id?.email || id?.phone;
    if (!contact || /[\x00-\x1f\x7f]/.test(contact))
      return fail("Enter your registered email or phone number.");
    if (
      action !== "login" &&
      action !== "issue" &&
      action !== "verify" &&
      action !== "save"
    )
      return fail("Unknown request.");
    const addr =
      process.env.NETLIFY === "true"
        ? req.headers.get("x-nf-client-connection-ip")?.trim()
        : "";
    const ip = addr && isIP(addr) ? addr : "shared";
    const issue = action === "issue";
    if (
      !(await allowed(action + ":ip:" + ip, issue ? 25 : 100, 300)) ||
      !(await allowed(
        action + ":contact:" + contact,
        issue ? 3 : 10,
        issue ? 900 : 300,
      ))
    )
      return fail(
        "Too many attempts. Please wait a few minutes before trying again.",
        429,
      );

    if (action === "login") {
      if (!validPin(b.pin)) return wrong();
      const candidate = await call("login", { contact });
      // Do the same expensive work for an unknown, suspended or locked account.
      const matches = await checkPin(
        b.pin,
        candidate?.pinHash || "0".repeat(32) + ":" + "0".repeat(128),
        mac("pin"),
      );
      const raw = token(),
        remember = b.remember === true;
      const ok = await call("finish", {
        contact,
        revision: candidate?.revision || "",
        remember,
        session: matches && candidate ? digest(raw) : null,
      });
      if (!candidate || !matches || ok !== true) return wrong();
      const res = authJSON({ ok: true });
      res.cookies.set(session, raw, {
        ...cookie,
        ...(remember ? { maxAge: REMEMBER_SECONDS } : {}),
      });
      return res;
    }
    const purpose = b.purpose;
    if (purpose !== "activate" && purpose !== "reset")
      return fail("Choose activation or PIN reset.");
    const raw = req.cookies.get(proofCookie)?.value;
    if (issue) {
      const sms = Boolean(id?.phone);
      const config = await deliverySettings(sms);
      if (!config)
        return fail(
          (sms ? "SMS" : "Email") +
            " verification is not set up. Please contact the church office.",
          503,
        );
      const nonce = raw && /^[a-f0-9]{64}$/.test(raw) ? raw : token();
      const code = String(randomInt(1000000)).padStart(6, "0");
      const proof = mac("code", purpose, contact, nonce, code);
      // Eligibility and delivery happen after the identical acknowledgement.
      after(async () => {
        try {
          if ((await call("issue", { purpose, contact, proof })) !== true)
            return;
          if (
            !(await allowed(
              sms ? "sms-send" : "email-send",
              sms ? 30 : 100,
              3600,
            ))
          ) {
            console.warn("member_delivery_limit");
            return;
          }
          await deliverMemberCode(config, contact, code, purpose === "reset");
        } catch {
          console.error("member_delivery_failed");
        }
      });
      const res = authJSON({ ok: true });
      res.cookies.set(proofCookie, nonce, { ...cookie, maxAge: 600 });
      return res;
    }
    if (!raw || !/^[a-f0-9]{64}$/.test(raw)) return badCode();
    if (action === "verify") {
      if (typeof b.code !== "string" || !/^\d{6}$/.test(b.code))
        return badCode();
      const ticket = token();
      if (
        (await call("verify", {
          contact,
          purpose,
          proof: mac("code", purpose, contact, raw, b.code),
          ticket: mac("ticket", purpose, contact, ticket),
        })) !== true
      )
        return badCode();
      const res = authJSON({ ok: true });
      res.cookies.set(proofCookie, ticket, { ...cookie, maxAge: 300 });
      return res;
    }
    if (!validPin(b.pin) || weakPin(b.pin))
      return fail(
        "Choose four digits. Avoid repeated numbers and sequences like 1234.",
      );
    const saved = await call("save", {
      purpose,
      contact,
      proof: mac("ticket", purpose, contact, raw),
      pinHash: await hashPin(b.pin, mac("pin")),
    });
    if (saved !== true)
      return fail(
        "Verification expired. Start again and request a new code.",
        409,
      );
    const res = authJSON({ ok: true });
    res.cookies.set(proofCookie, "", { ...cookie, maxAge: 0 });
    return res;
  } catch (e) {
    if (e instanceof PayloadError) return fail(e.message, e.status);
    return unavailable();
  }
}
