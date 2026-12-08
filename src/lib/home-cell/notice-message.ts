// v4.17 — the WhatsApp message the Coordinator sends BY HAND when a new member is placed in a cell.
// Only what the leader needs to welcome them. This is a wa.me link, not automatic sending.
export type Notice = { role: "cell_leader" | "area_leader"; recipient: string; recipient_phone: string | null; member: string; member_phone: string | null; address: string | null; joined_on: string | null; cell: string; area: string };
export function noticeText(n: Notice) {
  const first = (n.recipient || "").split(/\s+/)[0];
  return [
    `Hello${first && first !== "Leader" ? " " + first : ""},`,
    `${n.member} has officially joined Vine Branch Church${n.joined_on ? " (" + n.joined_on + ")" : ""} and has been placed in ${n.cell} Home Cell (${n.area}).`,
    n.member_phone ? `Phone: ${n.member_phone.replace(/^\+234/, "0")}` : "Phone: not shared — please ask their Follow Through Friend.",
    n.address ? `Lives at: ${n.address}` : "",
    n.role === "cell_leader" ? "Please welcome them and invite them to your next meeting." : "For your information as Area Leader.",
    "— Home Cell Coordinator",
  ].filter(Boolean).join("\n");
}
export function waLink(phone: string | null, text: string) {
  const digits = (phone || "").replace(/\D/g, "").replace(/^0(\d{10})$/, "234$1");
  return digits.length >= 10 ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null;
}
