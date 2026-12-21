"use client";
import { useEffect, useState, useRef } from "react";
import MonthDayPicker from "./MonthDayPicker";

export const blankCelebrations = {
  birthdayMonth: "",
  birthdayDay: "",
  anniversaryMonth: "",
  anniversaryDay: "",
};

export function CelebrationFields({
  values,
  onChange,
}: {
  values: typeof blankCelebrations;
  onChange: (change: Partial<typeof blankCelebrations>) => void;
}) {
  return (
    <div className="vj-wide vj-celebrations">
      <small>Choose a month and day only. Leave both blank if unsure.</small>
      {(
        [
          ["Birthday", "birthdayMonth", "birthdayDay"],
          ["Wedding anniversary", "anniversaryMonth", "anniversaryDay"],
        ] as const
      ).map(([label, monthKey, dayKey]) => {
        return (
          <MonthDayPicker
            key={monthKey}
            label={label}
            names={[monthKey, dayKey]}
            value={values[monthKey] + "-" + values[dayKey]}
            onChange={(value) => {
              const [month = "", day = ""] = value.split("-");
              onChange({ [monthKey]: month, [dayKey]: day });
            }}
          />
        );
      })}
    </div>
  );
}

export default function JourneyCelebrationDates({
  member,
}: {
  member: string;
}) {
  const [values, setValues] = useState(blankCelebrations),
    [message, setMessage] = useState(""),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false);
  const replay = useRef<{ body: string; id: string } | null>(null);
  useEffect(() => {
    let active = true;
    setReady(false);
    fetch("/api/journey/celebration-dates?member=" + member, {
      cache: "no-store",
    })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.message);
        if (active) {
          setValues({
            birthdayMonth: String(d.birthdayMonth ?? ""),
            birthdayDay: String(d.birthdayDay ?? ""),
            anniversaryMonth: String(d.anniversaryMonth ?? ""),
            anniversaryDay: String(d.anniversaryDay ?? ""),
          });
          setReady(true);
        }
      })
      .catch((e) => {
        if (active) setMessage(e.message);
      });
    return () => {
      active = false;
    };
  }, [member]);
  return (
    <section className="vj-card">
      <h3>Birthday & wedding anniversary</h3>
      <p>Saved in the church directory for celebration messages.</p>
      <form
        className="vj-date-editor"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!ready || busy) return;
          setBusy(true);
          setMessage("");
          const body = JSON.stringify({ member, data: values });
          if (replay.current?.body !== body)
            replay.current = { body, id: crypto.randomUUID() };
          try {
            const r = await fetch("/api/journey/celebration-dates", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                member,
                data: values,
                requestId: replay.current.id,
              }),
            });
            const d = await r.json();
            if (!r.ok) throw Error(d.message);
            setMessage(
              "Saved to the central directory. Messaging preferences remain unchanged.",
            );
            replay.current = null;
          } catch (e) {
            setMessage(e instanceof Error ? e.message : "Unable to save.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={!ready || busy}>
          <CelebrationFields
            values={values}
            onChange={(change) => {
              setValues({ ...values, ...change });
              setMessage("");
            }}
          />
        </fieldset>
        <p role="status">{message}</p>
        <button
          type="submit"
          className="vj-secondary"
          disabled={!ready || busy}
        >
          {busy ? "Saving…" : "Save celebration dates"}
        </button>
      </form>
    </section>
  );
}
