"use client";
import { useState, useEffect, useRef } from "react";
type RequestData = {
  enabled: boolean;
  items: { field: string; received: string; decision: string | null }[];
};
async function request(data: object): Promise<RequestData> {
  const r = await fetch("/api/member/requests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    cache: "no-store",
  });
  if (!r.ok) throw Error();
  return r.json();
}
export default function Requests() {
  const [value, V] = useState(""),
    [field, F] = useState("Address"),
    [data, D] = useState<RequestData>(),
    [busy, B] = useState(false),
    [message, M] = useState("");
  const attempt = useRef("");
  useEffect(() => {
    let active = true;
    request({})
      .then((x) => {
        if (active) D(x);
      })
      .catch(() => {
        if (active) M("Requests unavailable. Contact the office.");
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="mp-progress">
      <h2>Profile corrections</h2>
      {data?.enabled && (
        <details>
          <summary>Request a correction</summary>
          <small>
            The office will check this before changing your record. Never enter
            a PIN or password.
          </small>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              B(true);
              M("");
              attempt.current ||= crypto.randomUUID();
              try {
                D(await request({ request: attempt.current, field, value }));
                V("");
                attempt.current = "";
                M("Sent to the church office.");
              } catch {
                M("Not confirmed. Keep this page open and try again.");
              } finally {
                B(false);
              }
            }}
          >
            <label>
              What needs changing?
              <select
                value={field}
                disabled={busy}
                onChange={(e) => {
                  F(e.target.value);
                  attempt.current = "";
                }}
              >
                {[
                  "Name",
                  "Address",
                  "Phone",
                  "Email",
                  "Birthday",
                  "Wedding anniversary",
                  "Occupation",
                  "Other",
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Correct details
              <input
                minLength={2}
                maxLength={400}
                disabled={busy}
                required
                value={value}
                onChange={(e) => {
                  V(e.target.value);
                  attempt.current = "";
                }}
              />
            </label>
            <button className="mp-primary" disabled={busy}>
              Send request
            </button>
          </form>
        </details>
      )}
      <p role="status">{message}</p>
      {data?.items.map((x, i) => (
        <p key={i}>
          {x.field} · {x.received.slice(0, 10)} ·{" "}
          {x.decision || "Awaiting review"}
        </p>
      ))}
    </section>
  );
}
