"use client";
import {Picker, linkCreated, type Member} from "@/components/reconciliation/WorkerLinks";
import { useEffect, useRef, useState, type FormEvent } from "react";

export default function ChurchAdminDialog({ close }: { close: () => void }) {
  const modal = useRef<HTMLDialogElement>(null);
  const link = useRef<HTMLInputElement>(null);
  const [member,pick]=useState<Member|null>(null);
  const [name,setName]=useState("");
  const [setup, setSetup] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const el = modal.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (setup) link.current?.focus();
  }, [setup]);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || setup) return;
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/administrators", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"),
          email,
          confirm: form.has("verified"),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.setup)
        return setError(data.message || "Could not confirm account creation.");
      if(member)setError(await linkCreated("office",data.user_id,member));
      setSetup(window.location.origin + data.setup);
    } catch {
      setError(
        "Connection interrupted. Check whether the account was created before trying again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(setup);
      setCopied(true);
      setError("");
    } catch {
      link.current?.select();
      setError("Select the link and copy it manually.");
    }
  }
  return (
    <dialog
      className="oca"
      aria-labelledby="oca-title"
      ref={modal}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <p className="oca-kicker">CHURCH OFFICE</p>
      <h2 id="oca-title">
        {setup ? "Administrator created" : "Create Church Administrator"}
      </h2>
      {setup ? (
        <div>
          <p>
            Share this one-time link privately with <strong>{email}</strong>.
            They’ll choose their own password. Copy the link before closing; it
            expires automatically.
          </p>
          <label>
            Private setup link
            <input
              ref={link}
              value={setup}
              readOnly
              onFocus={(e) => e.target.select()}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="oca-actions">
            <button onClick={close}>Done</button>
            <button className="oca-main" onClick={copy}>
              {copied ? "Link copied" : "Copy link"}
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={create}>
          <p>
            This grants full Church Office access, including member records and
            administrator accounts.
          </p>
          <Picker scope="office" value={member} onPick={m=>{pick(m);setName(m?.name||"");setEmail(m?.email||"")}}/>
          <label>
            Full name
            <input
              name="name" value={name} readOnly={!!member} onChange={e=>setName(e.target.value)}
              required
              minLength={2}
              maxLength={120}
              autoComplete="off"
            />
          </label>
          <label>
            Email address
            <input
              type="email"
              name="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              maxLength={254}
              autoComplete="off"
            />
          </label>
          <label className="oca-verify">
            <input type="checkbox" name="verified" required key={email} />
            I’ve verified this email belongs to the new administrator.
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="oca-actions">
            <button type="button" disabled={busy} onClick={close}>
              Cancel
            </button>
            <button disabled={busy} className="oca-main">
              {busy ? "Creating…" : "Create account"}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
