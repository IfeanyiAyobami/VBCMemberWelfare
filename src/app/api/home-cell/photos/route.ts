import { withRoute } from "@/lib/home-cell/route";
import { NextRequest } from "next/server";
import { authJSON, hasSameOrigin } from "@/lib/auth/http";
import { workspaceScope } from "@/lib/home-cell/workspace";
import { UUID } from "@/lib/home-cell/extras";
export const dynamic = "force-dynamic";
const BUCKET = "hco-meeting-photos";
const MAX = 2 * 1024 * 1024;
const fail = (error: { code?: string; message: string }) =>
  authJSON(
    {
      message:
        error.code === "42883" || error.code === "PGRST202"
          ? "Run migration 036 to turn on meeting photos."
          : error.message.includes("HCO_")
            ? error.message
            : "The photo was not saved. Please try again.",
    },
    error.code === "42501" ? 403 : 409,
  );
/** Upload uses PUT with multipart form data (file, meeting_id, caption). */
async function handlePUT(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin" }, 403);
  try {
    const a = await workspaceScope(null);
    const reader = req.body?.getReader();
    if (!reader) return authJSON({ message: "Choose a photo." }, 400);
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX + 65536) {
        await reader.cancel();
        return authJSON({ message: "That photo is too large. Try again; the app makes it smaller first." }, 413);
      }
      chunks.push(value);
    }
    const form = await new Response(Buffer.concat(chunks), { headers: { "Content-Type": req.headers.get("content-type") || "" } }).formData();
    const file = form.get("file"),
      meetingId = String(form.get("meeting_id") || ""),
      caption = String(form.get("caption") || "").trim().slice(0, 300);
    if (!UUID.test(meetingId)) return authJSON({ message: "Open this week's report first." }, 400);
    if (!(file instanceof File) || !file.size || file.size > MAX) return authJSON({ message: "Choose a JPG, PNG or WebP photo." }, 400);
    const b = Buffer.from(await file.arrayBuffer());
    let ext = "", mime = "";
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) [ext, mime] = ["jpg", "image/jpeg"];
    else if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) [ext, mime] = ["png", "image/png"];
    else if (b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") [ext, mime] = ["webp", "image/webp"];
    if (!ext) return authJSON({ message: "Upload a real photo (JPG, PNG or WebP)." }, 400);
    // Check access before anything is stored; the database checks again when the photo is recorded.
    const m = await a.db.from("hco_meetings").select("id,cell_id,status").eq("id", meetingId).maybeSingle();
    const meeting = m.data;
    if (m.error || !meeting || !a.cells.some((c) => c.id === meeting.cell_id)) return authJSON({ message: "Report access denied" }, 403);
    const leads = a.churchAdmin || a.assignments.some((x) => x.role === "cell_leader" && x.cell_id === meeting.cell_id);
    if (!leads) return authJSON({ message: "Only the Cell Leader adds photos to this report." }, 403);
    if (!["draft", "correction_requested"].includes(meeting.status)) return authJSON({ message: "This report has been sent, so photos are locked." }, 409);
    const path = `meetings/${meetingId}/${crypto.randomUUID()}.${ext}`;
    const up = await a.db.storage.from(BUCKET).upload(path, b, { contentType: mime, upsert: false, cacheControl: "3600" });
    if (up.error) return authJSON({ message: "The photo was not uploaded. Check Storage setup and try again." }, 503);
    const { data, error } = await a.db.rpc("hco_meeting_photo_write", { p_actor: a.user.id, p_action: "add", p_data: { meeting_id: meetingId, storage_path: path, caption } });
    if (error) {
      await a.db.storage.from(BUCKET).remove([path]);
      return fail(error);
    }
    return authJSON({ ok: true, result: { id: data.id, meeting_id: meetingId, caption: data.caption } });
  } catch {
    return authJSON({ message: "The photo could not be uploaded. Please try again." }, 503);
  }
}
async function handleDELETE(req: NextRequest) {
  if (!hasSameOrigin(req)) return authJSON({ message: "Invalid origin" }, 403);
  try {
    const a = await workspaceScope(null);
    const id = req.nextUrl.searchParams.get("photo") || "";
    if (!UUID.test(id)) return authJSON({ message: "Choose a photo." }, 400);
    const { data, error } = await a.db.rpc("hco_meeting_photo_write", { p_actor: a.user.id, p_action: "remove", p_data: { photo_id: id } });
    if (error) return fail(error);
    if (data?.storage_path) await a.db.storage.from(BUCKET).remove([data.storage_path]);
    return authJSON({ ok: true });
  } catch {
    return authJSON({ message: "Please sign in with active Home Cell access." }, 403);
  }
}
export const PUT = withRoute("photos", "PUT", handlePUT);
export const DELETE = withRoute("photos", "DELETE", handleDELETE);
