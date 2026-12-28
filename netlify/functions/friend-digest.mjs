// 4.22: 7am Lagos (06:00 UTC) morning WhatsApp for Friends who opted in.
// Off unless care_private.friend_digest_switch.live is true in the database.
export const config = { schedule: "*/3 6 * * *" };
export async function run(env, request = fetch) {
  const { WHATSAPP_GRAPH_VERSION: v, WHATSAPP_PHONE_NUMBER_ID: id, WHATSAPP_ACCESS_TOKEN: token,
    NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = env;
  if (env.CONTEXT !== "production") return;
  if (!token) return;
  if (!/^v\d+\.0$/.test(v) || !/^\d+$/.test(id) || !key || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url))
    throw Error("Check digest settings");
  async function rpc(name, body) {
    const r = await request(new URL("/rest/v1/rpc/" + name, url), {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(4000),
      headers: { apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify(body) });
    if (!r.ok) throw Error("Digest database request failed: " + r.status);
    return r;
  }
  const batch = await (await rpc("vbc_claim_friend_digests", {})).json();
  await Promise.all(batch.map(async (row) => {
    let state = "unknown", ref = null;
    try {
      const r = await request("https://graph.facebook.com/" + v + "/" + id + "/messages", {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(6000),
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", to: row.destination.slice(1), type: "template",
          template: { name: "vbc_friend_daily_care", language: { code: "en_US" },
            components: [{ type: "body", parameters: [{ type: "text", text: String(row.waiting) }] }] } }) });
      const result = await r.json();
      if (r.ok && result.messages?.[0]?.id) { state = "accepted"; ref = result.messages[0].id; }
      else if (!r.ok) { state = "rejected"; ref = String(result.error?.code ?? r.status); }
    } catch { /* An unclear outcome is never resent automatically. */ }
    await rpc("vbc_finish_friend_digest", { p_day: row.day, p_id: row.recipient, p_state: state, p_ref: ref });
    if (state !== "accepted") console.warn("Friend digest needs review:", state);
  }));
}
export default async () => { await run(process.env); };
