import { useEffect, useState } from "react";
import { normalizeLoginPhone } from "@/lib/home-cell/identity";
import { waShare } from "@/lib/home-cell/extras";
import type { Cell, RoleHolder } from "@/lib/home-cell/model";

// Directory entries are notes, not login identities. Offer complete Nigerian
// numbers individually; never concatenate two numbers or use team contacts.
function directoryPhones(details: string) {
  const numbers = new Set<string>();
  const pattern = /(?:^|[^+0-9])((?:\+?234|0)[ .()-]*[789](?:[ .()-]*\d){9})(?!\d)/g;
  for (const match of details.matchAll(pattern)) {
    const number = normalizeLoginPhone(match[1]);
    if (number) numbers.add(number);
  }
  return [...numbers];
}

export default function LeaderReach({ cell, scope, leaders, message, action, onChangeLeader }: {
  cell: Cell;
  scope: string;
  leaders: RoleHolder[];
  message: string;
  action: "call" | "message";
  onChangeLeader?: () => void;
}) {
  const [details, setDetails] = useState("");
  const [status, setStatus] = useState("Checking the church directory…");
  const [edited, edit] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function read() {
      try {
        const response = await fetch("/api/home-cell/contacts?scope=" + encodeURIComponent(scope), {
          cache: "no-store", signal,
        });
        if (!response.ok) throw Error();
        const data = await response.json();
        const contact = data.contacts.find((entry: { cell_id: string }) => entry.cell_id === cell.id);
        if (signal.aborted) return;
        const text = String(contact?.leader_details || "").trim();
        setDetails(text);
        setStatus("");
      } catch {
        if (!signal.aborted) setStatus("Directory unavailable. You can still enter a verified phone number.");
      }
    }
    void read();
    return () => controller.abort();
  }, [scope, cell.id]);

  const options = new Map<string, string>();
  for (const leader of leaders) {
    const value = normalizeLoginPhone(leader.phone || "");
    if (value) options.set(value, leader.name);
  }
  for (const value of directoryPhones(details)) {
    if (!options.has(value)) options.set(value, "Directory");
  }
  const number = edited ?? (options.size === 1 ? [...options.keys()][0] : "");
  const phone = normalizeLoginPhone(number);
  return (
    <section className="cx-reach">
      <h2 className="cx-bt">{cell.name}</h2>
      {leaders.length > 0 && <p>Assigned: {leaders.map(l => l.name).join(", ")}</p>}
      {details && <p className="cx-note"><b>Church directory:</b> {details}</p>}
      {status && <p role="status">{status}</p>}
      {options.size > 1 && Array.from(options, ([value, source]) =>
        <button key={value} className="cx-btn" aria-pressed={phone === value}
          onClick={() => edit(value)}>{source} · {value}</button>)}
      <label className="cx-field">Leader’s phone number
        <input className="cx-input" type="tel" autoComplete="off" placeholder="080… or +234…" value={number}
          onChange={e => edit(e.target.value)} />
        <i>{options.size ? "Check this is the current leader’s number. Edit it here if needed." : "Enter the current leader’s number for this message or call."}</i>
      </label>
      {number && !phone && <p role="alert">Enter a complete phone number.</p>}
      {phone && (action === "call" ?
        <a className="cx-btn navy" href={"tel:" + phone}>Confirm &amp; call</a> : <>
        <a className="cx-btn wa" href={waShare(message, phone)} target="_blank" rel="noopener noreferrer">Confirm &amp; open WhatsApp</a>
        <a className="cx-btn" href={"sms:" + phone + "?body=" + encodeURIComponent(message)}>Use SMS instead</a>
      </>)}
      {onChangeLeader && !options.size && !status && <button className="cx-btn ghost" onClick={onChangeLeader}>Change Leader</button>}
    </section>
  );
}
