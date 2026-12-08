"use client";
import { useState } from "react";
import type { PreviewRow } from "@/lib/journey/care-import";

// v4.17 — import recent converts or an IHF list from a CSV, with a preview first (migration 049).
type Preview = { kind: "convert" | "ihf"; file: string; mapping: Record<string, string>; unknownHeaders: string[]; rows: PreviewRow[] };
export default function ImportCare({ onDone }: { onDone: () => void }) {
  const [kind, setKind] = useState<"convert" | "ihf">("convert");
  const [dayFirst, setDayFirst] = useState(true);
  const [p, setP] = useState<Preview | null>(null);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<{ counts: Record<string, number>; failures: { row: number; message: string }[] } | null>(null);
  async function preview(file: File) {
    setErr(""); setResult(null); setP(null); setConfirm("");
    if (file.size > 500_000) return setErr("Choose a CSV file under 500 KB.");
    setBusy(true);
    try {
      const r = await fetch("/api/journey/import-care", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step: "preview", kind, dayFirst, file: file.name, csv: await file.text() }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(d.message || "Preview failed.");
      setP(d);
    } catch (e) { setErr(e instanceof Error ? e.message : "Preview failed."); } finally { setBusy(false); }
  }
  const toSave = p ? p.rows.filter((r) => r.decision !== "skip").length : 0;
  const undecided = p ? p.rows.filter((r) => !r.decision || (r.decision === "existing" && !r.memberId)).length : 0;
  const phrase = `IMPORT ${toSave}`;
  async function commit() {
    if (!p) return;
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/journey/import-care", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step: "commit", kind: p.kind, file: p.file, rows: p.rows, confirm }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(d.message || "Import failed.");
      setResult(d); onDone();
    } catch (e) { setErr(e instanceof Error ? e.message : "Import failed."); } finally { setBusy(false); }
  }
  const setRow = (i: number, patch: Partial<PreviewRow>) => p && setP({ ...p, rows: p.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  return (
    <section className="cv-card" aria-label="Import from a spreadsheet">
      <h2>Import from a spreadsheet</h2>
      <p className="cv-muted">Use the CSV templates. You will see every row before anything is saved. No accounts are created; consent is only on where the sheet says so; joining, CFC and attendance are never created from a sheet.</p>
      {err && <p className="cv-alert" role="alert">{err}</p>}
      <div className="cv-grid two">
        <label className="cv-field">What is in the file?
          <select value={kind} onChange={(e) => { setKind(e.target.value as "convert" | "ihf"); setP(null); }}>
            <option value="convert">Recent converts</option><option value="ihf">IHF (new members) list</option>
          </select>
        </label>
        <div className="cv-choice" style={{ alignSelf: "end" }}><label><input type="checkbox" checked={dayFirst} onChange={(e) => setDayFirst(e.target.checked)} /> Dates are written day/month (e.g. 29/11/2026)</label></div>
      </div>
      <label className="cv-field">CSV file<input type="file" accept=".csv,text/csv" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void preview(f); }} /></label>
      {busy && !p && <p className="cv-muted">Checking the file…</p>}
      {p && (
        <>
          <p className="cv-muted">
            {p.rows.length} row(s): {p.rows.filter((r) => r.decision === "new" || r.decision === "shared_phone").length} new, {p.rows.filter((r) => r.decision === "existing").length} existing,{" "}
            {p.rows.filter((r) => r.decision === "skip").length} skipped, {undecided} need a decision.
            {p.unknownHeaders.length ? ` Columns not used: ${p.unknownHeaders.join(", ")}.` : ""}
          </p>
          <ul className="cv-list">
            {p.rows.map((r, i) => (
              <li key={r.row} className="cv-card" style={{ background: "var(--vb-surface-2)" }}>
                <strong>Row {r.row}: {String(r.data.first || "")} {String(r.data.last || "")}</strong>
                <span className="cv-muted">{[r.data.phone, r.data.ftf ? "FTF: " + r.data.ftf : "", r.data.convertedOn || r.data.enteredIhfOn || ""].filter(Boolean).join(" · ")}</span>
                {r.errors.map((x) => <span key={x} className="cv-chip warn">{x}</span>)}
                {r.warnings.map((x) => <small key={x} className="cv-muted">⚠ {x}</small>)}
                {!r.errors.length && (
                  <label className="cv-field">What to do
                    <select value={r.decision === "existing" ? "existing:" + r.memberId : r.decision} aria-invalid={!r.decision}
                      onChange={(e) => { const v = e.target.value; if (v.startsWith("existing:")) setRow(i, { decision: "existing", memberId: v.slice(9) }); else setRow(i, { decision: v as PreviewRow["decision"], memberId: undefined }); }}>
                      {!r.decision && <option value="">Choose…</option>}
                      <option value="new">Add as a new person</option>
                      {r.matches.map((m) => <option key={m.id} value={"existing:" + m.id}>It is {m.name} ({m.status}{m.same_phone ? ", same phone" : ""})</option>)}
                      {(r.matches.some((m) => m.same_phone) || r.decision === "shared_phone") && <option value="shared_phone">New person who shares the phone</option>}
                      <option value="skip">Skip this row</option>
                    </select>
                  </label>
                )}
              </li>
            ))}
          </ul>
          <label className="cv-field">To save, type <strong>{phrase}</strong><small>Only import into the live system with the church&rsquo;s approval. Test records belong in a test project.</small>
            <input value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
          <button className="cv-btn primary" onClick={() => void commit()} disabled={busy || undecided > 0 || confirm !== phrase || !toSave}>{busy ? "Importing…" : `Import ${toSave} row(s)`}</button>
        </>
      )}
      {result && (
        <p className="cv-ok" role="status">
          Done: {result.counts.created || 0} created, {result.counts.matched || 0} matched, {result.counts.skipped || 0} skipped, {result.counts.failed || 0} failed.
          {result.failures.map((f) => ` Row ${f.row}: ${f.message}`).join("")}
        </p>
      )}
    </section>
  );
}
