/*
 * Cell Leader outbox — reports typed at the meeting survive a dropped
 * connection. When a save fails because there is no network, the report is
 * kept on this phone and sent automatically when the phone is back online.
 *
 * Only IDs, Came/Absent marks, amounts and the money note are kept; no
 * phone numbers or addresses. Cleared on sign-out.
 *
 * Replay is safe to repeat:
 *  - attendance and "No meeting" set a state, so sending twice changes nothing;
 *  - money is added, so before sending it checks whether the same amount and
 *    note already arrived after the item was saved (a lost reply).
 */
import type { WorkspaceData } from "./model";
import { weekView } from "./leader-week";

export type LeaderItem =
  | {
      kind: "attendance";
      rows: ({ member_id: string; status: string } | { visit_id: string; status: string })[];
    }
  | { kind: "finance"; type: "offering" | "dues" | "expense"; amount: number; description: string }
  | { kind: "no_meeting"; notes?: string };

export type QueuedReport = LeaderItem & {
  id: string;
  createdAt: string;
  cellId: string;
  date: string;
  label: string;
  error?: string | null;
};

const key = (user: string) => "vbc-leader-outbox:" + user;

export function loadReports(user: string): QueuedReport[] {
  if (!user) return [];
  try {
    const v = JSON.parse(localStorage.getItem(key(user)) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function save(user: string, items: QueuedReport[]) {
  if (items.length) localStorage.setItem(key(user), JSON.stringify(items));
  else localStorage.removeItem(key(user));
  // Read back so a full or blocked storage never pretends to have saved.
  if ((localStorage.getItem(key(user)) || "[]") !== (items.length ? JSON.stringify(items) : "[]"))
    throw Error("STORAGE");
}
export function queueReport(
  user: string,
  item: LeaderItem & { cellId: string; date: string; label: string },
): QueuedReport {
  const full = {
    ...item,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    error: null,
  } as QueuedReport;
  const items = loadReports(user);
  // A newer Who came? for the same week replaces the older one.
  const kept =
    item.kind === "attendance" || item.kind === "no_meeting"
      ? items.filter((i) => !(i.cellId === item.cellId && i.date === item.date && i.kind === item.kind))
      : items;
  save(user, [...kept, full]);
  return full;
}
export function updateReport(user: string, id: string, patch: Partial<QueuedReport>) {
  save(
    user,
    loadReports(user).map((i) => (i.id === id ? ({ ...i, ...patch } as QueuedReport) : i)),
  );
}
export function dropReport(user: string, id: string) {
  save(
    user,
    loadReports(user).filter((i) => i.id !== id),
  );
}
export function clearReports(user: string) {
  try {
    localStorage.removeItem(key(user));
  } catch {
    /* ignore */
  }
}

/** A failure that means "no connection", not "the server said no". */
export function isNetworkError(e: unknown) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  return e instanceof TypeError || (e instanceof Error && /Failed to fetch|NetworkError|Load failed|network/i.test(e.message));
}

type Post = (body: Record<string, unknown>) => Promise<unknown>;

/** Sends one queued report against fresh workspace data. Returns "sent" or "already". */
export async function sendReport(
  item: QueuedReport,
  data: WorkspaceData,
  post: Post,
): Promise<"sent" | "already"> {
  const cell = data.cells.find((c) => c.id === item.cellId);
  if (!cell) throw Error("This cell is no longer yours. Discard this report.");
  const w = weekView(data, cell, item.date);
  if (item.kind === "no_meeting") {
    if (w.meeting?.status === "no_meeting") return "already";
    await post({ action: "no_meeting", cell_id: cell.id, meeting_date: item.date, ...(item.notes ? { notes: item.notes } : {}) });
    return "sent";
  }
  if (item.kind === "finance") {
    const since = Date.parse(item.createdAt) - 120_000;
    const arrived = w.money[item.type].some(
      (f) =>
        Math.abs(Number(f.amount) - item.amount) < 0.005 &&
        (f.description || "") === (item.description || "") &&
        Date.parse(f.created_at) >= since,
    );
    if (arrived) return "already";
  }
  const m =
    w.meeting ||
    ((await post({ action: "meeting", cell_id: cell.id, meeting_date: item.date })) as {
      id: string;
      version: number;
      notes: string | null;
    });
  if (item.kind === "attendance")
    await post({
      action: "attendance",
      meeting_id: m.id,
      version: m.version,
      notes: m.notes || "",
      rows: item.rows,
    });
  else
    await post({
      action: "finance",
      meeting_id: m.id,
      version: m.version,
      kind: item.type,
      amount: item.amount,
      description: item.description,
    });
  return "sent";
}
