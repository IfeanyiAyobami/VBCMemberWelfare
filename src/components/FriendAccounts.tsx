"use client";
import {Picker, linkCreated, type Member, LinkWorker} from "@/components/reconciliation/WorkerLinks";

import { useState, useEffect } from "react";
type Account = {
  user_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  failures: number;
  active: boolean;
};
type Credential = {
  pin: string;
  name: string;
  email: string | null;
  phone: string | null;
};
export default function FriendAccounts({adminId}:{adminId?:string}={}) {

  const [member,pick]=useState<Member|null>(null);
  const [items, setItems] = useState<Account[]>([]),
    [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [phone, setPhone] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [credential, setCredential] = useState<Credential | null>(null);
  async function load() {
    const r = await fetch("/api/journey/friends", { cache: "no-store" });
    const d = await r.json();
    if (!r.ok) throw Error(d.message);
    setItems(d.items);
  }
  useEffect(() => {
    void load().catch((e) => setError(e.message));
  }, []);
  async function save(action: string, userId?: string) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/journey/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, userId, name, email, phone, memberId:action==="create"&&adminId?member?.id:undefined }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.message);
      if(action==="create"&&member) setError(await linkCreated("care",d.user_id,member));
      setCredential(d);
      if (action === "create") {
        pick(null);setName("");
        setEmail("");
        setPhone("");
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="vj-wide vj-friend-accounts"
      style={{
        border: "1px solid var(--line,#6b6bac)",
        borderRadius: 12,
        padding: 16,
      }}
    >
      <h3>Create Follow Through Friend account</h3>
      <p>
        Email and/or phone number · four-digit PIN · Friend access only. Home
        Cell leaders receive a separate Friend login; their Home Cell password
        stays unchanged.
      </p>
      {error && <div role="alert">{error}</div>}
      {credential ? (
        <div role="alertdialog" aria-label="Friend login PIN">
          <h4>{credential.name} — login details</h4>
          <p>
            {credential.email} {credential.phone}
          </p>
          <p>
            PIN:{" "}
            <strong style={{ fontSize: 30, letterSpacing: 6 }}>
              {credential.pin}
            </strong>
          </p>
          <p>
            Sign in at <a href="/friend-login">/friend-login</a>. Share these
            details privately. Forgotten PINs can be reset below.
          </p>
          <button
            type="button"
            className="vj-primary"
            onClick={() => setCredential(null)}
          >
            I have saved the login details
          </button>
        </div>
      ) : (
        <>
          <Picker scope="care" value={member} onPick={m=>{pick(m);setName(m?.name||"");setPhone(m?.phone||"");setEmail(m?.email||"")}}/>
          <label>
            Name
            <input
              readOnly={!!member} value={name}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Email (optional if phone supplied)
            <input
              type="email"
              readOnly={!!member?.email} value={email}
              maxLength={254}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Phone (optional if email supplied)
            <input
              type="tel"
              readOnly={!!member?.phone} value={phone}
              maxLength={30}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="vj-primary"
            disabled={busy || !name.trim() || (!email.trim() && !phone.trim())}
            onClick={() => void save("create")}
          >
            {busy ? "Saving…" : "Create Friend and generate PIN"}
          </button>
        </>
      )}
      <h4>Friend PIN accounts</h4>
      {items.map((x) => (
        <div
          key={x.user_id}
          style={{
            padding: "12px 0",
            borderTop: "1px solid var(--line,#6b6bac)",
          }}
        >
          <strong>{x.name}</strong>
          <LinkWorker scope="care" worker={x.user_id} onSaved={()=>void load().catch(e=>setError(e.message))}/>
          <p>
            {x.email} {x.phone} ·{" "}
            {x.failures >= 20
              ? "Locked — reset PIN"
              : x.active
                ? "Active"
                : "Inactive"}
          </p>
          <button
            type="button"
            className="vj-secondary"
            disabled={busy || !!credential || !x.active}
            onClick={() => void save("reset", x.user_id)}
          >
            Reset four-digit PIN
          </button>
        </div>
      ))}
    </section>
  );
}
