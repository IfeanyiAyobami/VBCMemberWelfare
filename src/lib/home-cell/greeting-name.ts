// Older role records sometimes use the login address as the display name.
// Keep the original identity untouched in account and contact views.
export function greetingName(name?: string | null, email?: string | null) {
  const label = name?.trim() || email?.trim() || "";
  const first = label.includes("@")
    ? label.split("@")[0].split(/[._+\s-]+/)[0]
    : label.split(/\s+/)[0];
  if (!first || /^\+?[\d-]+$/.test(first)) return "";
  return first.charAt(0).toUpperCase() + first.slice(1);
}
