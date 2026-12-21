"use client";

export const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const twoDigits = (part: string) => part && part.padStart(2, "0");
// No birth year is collected. Use a leap year to allow February 29.
const daysInMonth = (month: string) =>
  month ? new Date(Date.UTC(2000, Number(month), 0)).getUTCDate() : 31;

type Props = {
  label: string;
  value: string;
  onChange: (date: string) => void;
  id?: string;
  disabled?: boolean;
  error?: string;
  // Follow Through uses separate unpadded month and day fields in FormData.
  names?: readonly [string, string];
};

export default function MonthDayPicker({
  label,
  value,
  onChange,
  id,
  disabled,
  error,
  names,
}: Props) {
  const [month = "", day = ""] = value.split("-");
  const option = (n: number) => (names ? String(n) : twoDigits(String(n)));
  function change(m: string, d: string) {
    onChange(m || d ? m + "-" + d : "");
  }
  return (
    <fieldset className="vbc-milestone" disabled={disabled}>
      <legend>{label} · optional</legend>
      <div className="vbc-month-day">
        <select
          id={id}
          aria-label={label + " month"}
          aria-invalid={!!error}
          aria-describedby={error && id ? id + "-error" : undefined}
          name={names?.[0]}
          value={month}
          required={!!day}
          onChange={(e) => {
            const next = e.target.value;
            change(next, next && Number(day) <= daysInMonth(next) ? day : "");
          }}
        >
          <option value="">Month</option>
          {monthNames.map((name, i) => (
            <option key={name} value={option(i + 1)}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label={label + " day"}
          aria-invalid={!!error}
          aria-describedby={error && id ? id + "-error" : undefined}
          name={names?.[1]}
          value={day}
          required={!!month}
          onChange={(e) => change(month, e.target.value)}
        >
          <option value="">Day</option>
          {Array.from({ length: daysInMonth(month) }, (_, i) => (
            <option key={i} value={option(i + 1)}>
              {i + 1}
            </option>
          ))}
        </select>
      </div>
      {error ? (
        <small id={id && id + "-error"} className="member-field-error">
          {error}
        </small>
      ) : (
        Boolean(month) !== Boolean(day) && (
          <small role="status">
            Choose the {month ? "day" : "month"} or leave both blank.
          </small>
        )
      )}
    </fieldset>
  );
}
