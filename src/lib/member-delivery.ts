import "server-only";
import { adminDb } from "@/lib/home-cell/admin";

export async function deliverySettings(sms: boolean) {
  const { data, error } = await adminDb().rpc("vbc_portal_delivery", {
    p_sms: sms,
  });
  if (error || !data?.api || !data?.sender) return null;
  return { key: String(data.api), sender: String(data.sender) };
}

export async function deliverMemberCode(
  config: { key: string; sender: string },
  contact: string,
  code: string,
  reset: boolean,
  transport: typeof fetch = fetch,
) {
  const sms = !contact.includes("@");
  const text = `Vine Branch Church: ${code} is your member ${reset ? "PIN reset" : "activation"} code. Valid for 10 minutes. Do not share it. Ignore if you did not request it.`;
  const payload = sms
    ? {
        sender: config.sender,
        recipient: contact.slice(1),
        content: text,
        type: "transactional",
      }
    : {
        sender: { name: "Vine Branch Church", email: config.sender },
        to: [{ email: contact }],
        subject: "Your Vine Branch member code",
        textContent: text,
      };
  const response = await transport(
    "https://api.brevo.com/v3/" +
      (sms ? "transactionalSMS/send" : "smtp/email"),
    {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        "api-key": config.key,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(payload),
    },
  );
  await response.body?.cancel();
  if (!response.ok) throw Error("DELIVERY_FAILED");
}
