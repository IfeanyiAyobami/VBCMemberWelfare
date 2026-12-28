// Shared by the browser reporter and the server route. Error text can contain
// what someone typed, so anything that looks like contact details or a record
// ID is replaced before it leaves the page, and again on the server.
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const UUID_PART = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHONE = /\+?\d[\d\s().-]{6,}\d/g;
const HEX = /\b[0-9a-f]{16,}\b/gi;
const QUOTED = /(["'“‘])[^"'”’]{25,}\1/g;
const URLS = /https?:\/\/[^\s)]+/gi;

export const ERROR_KINDS = ["error", "unhandled", "render", "network"] as const;
export type ErrorKind = (typeof ERROR_KINDS)[number];

export function scrubMessage(value: unknown): string {
  return String(value ?? "")
    .replace(URLS, (u) => {
      try {
        return new URL(u).origin + scrubPage(new URL(u).pathname);
      } catch {
        return "[link]";
      }
    })
    .replace(EMAIL, "[email]")
    .replace(UUID, "[id]")
    .replace(HEX, "[hex]")
    .replace(PHONE, "[number]")
    .replace(QUOTED, "$1[text]$1")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

export function scrubPage(value: unknown): string {
  const path = String(value ?? "/").split(/[?#]/)[0] || "/";
  return (
    path
      .split("/")
      .map((part) =>
        UUID_PART.test(part) || /^m[A-Za-z0-9_-]{6,}$/.test(part) || /^c[A-Za-z0-9_-]{6,}$/.test(part)
          ? ":id"
          : /^\d+$/.test(part)
            ? ":n"
            : part.slice(0, 40),
      )
      .join("/")
      .replace(UUID, ":id")
      .slice(0, 120) || "/"
  );
}

export function browserFamily(ua: string | null): string {
  const s = ua || "";
  const os = /Android/i.test(s)
    ? "Android"
    : /iPhone|iPad|iPod/i.test(s)
      ? "iOS"
      : /Windows/i.test(s)
        ? "Windows"
        : /Mac OS X/i.test(s)
          ? "macOS"
          : /Linux/i.test(s)
            ? "Linux"
            : "Other";
  const m =
    s.match(/(SamsungBrowser|OPR|Edg|Firefox|CriOS|Chrome|Version)\/(\d+)/) ||
    [];
  const name =
    { OPR: "Opera", Edg: "Edge", CriOS: "Chrome", Version: "Safari" }[
      m[1] as string
    ] ||
    m[1] ||
    "Browser";
  return `${name} ${m[2] || ""} ${os}`.replace(/\s+/g, " ").trim().slice(0, 60);
}
