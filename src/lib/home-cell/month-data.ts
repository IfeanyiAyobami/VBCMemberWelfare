import type { WorkspaceData } from "./model";
import type { Extras } from "./extras";
export function monthRange(month: string) {
  const [y, m] = month.slice(0, 7).split("-").map(Number);
  return {
    from: month.slice(0, 7) + "-01",
    to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10),
  };
}
/** A monthly report must never be calculated from a partially loaded weekly window. */
export async function fetchMonth(
  month: string,
  signal?: AbortSignal,
): Promise<{ data: WorkspaceData; extras: Extras }> {
  const params = new URLSearchParams(monthRange(month));
  const read = async (url: string) => {
    const r = await fetch(url + "?" + params, { cache: "no-store", signal });
    const b = await r.json();
    if (!r.ok)
      throw Error(
        b.message || "The full month could not be loaded. Please retry.",
      );
    return b;
  };
  const [data, extras] = await Promise.all([
    read("/api/home-cell/workspace"),
    read("/api/home-cell/extras"),
  ]);
  if (!extras.ready)
    throw Error(
      "Monthly reports are unavailable. Ask the administrator to check migration 036.",
    );
  return { data, extras };
}
