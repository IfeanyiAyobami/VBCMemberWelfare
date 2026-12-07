import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/** Isolated local testing only. Never serves personal test records in a production build. */
export async function GET() {
  if (process.env.NODE_ENV !== "development") return new Response("Not found", {status:404});
  try {
    const html = await readFile(join(process.cwd(), "PRIVATE_TEST", "care-journey.html"), "utf8");
    return new Response(html, {headers:{
      "Content-Type":"text/html; charset=utf-8",
      "Cache-Control":"private, no-store",
      "X-Robots-Tag":"noindex, nofollow, noarchive",
      "Content-Security-Policy":"default-src 'none'; script-src 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
      "Referrer-Policy":"no-referrer"
    }});
  } catch {
    return new Response("Local test records are not installed. See VBC_v4_16_MOBILE_INTEGRATION.md.", {status:404});
  }
}
