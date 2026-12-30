/*
 * v4.23 — one way out of every app. Signing out (or "Switch account") lands
 * on the shared sign-in, which opens the "Who's signing in?" chooser and says
 * which account just left. Nothing personal goes in the address: only a role.
 */
export type SignInRole = "office" | "coordinator" | "friend" | "leader" | "cfc" | "member";
export const ROLE_PATH: Record<Exclude<SignInRole, "member">, string> = {
  office: "/access",
  coordinator: "/coordinator-login",
  friend: "/friend-login",
  leader: "/home-cell/login",
  cfc: "/cfc-login",
};
/** Where someone just signed out from (a role, or a Home Cell area/office view). */
export type LeftFrom = SignInRole | "area" | "homecell";
export function switchUrl(from: LeftFrom) {
  return `/access?switch=1&from=${from}`;
}
/** Ends this sign-in, then opens the chooser. Returns false if sign-out failed. */
export async function switchAccount(
  from: LeftFrom,
  beforeLeave?: () => void,
): Promise<boolean> {
  try {
    const r = await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!r.ok) return false;
    try {
      beforeLeave?.();
    } catch {
      /* local clean-up never blocks leaving */
    }
    window.location.replace(switchUrl(from));
    return true;
  } catch {
    return false;
  }
}
