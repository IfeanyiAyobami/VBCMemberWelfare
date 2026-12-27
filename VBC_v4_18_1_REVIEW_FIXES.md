# VBC Member Care v4.18.1 — review fixes

8 December 2026. Based on the supplied v4.18.0 FULL archive; package version 0.28.1.

## What changed

1. **Assigned-person access in convert registration.** Friends may select an existing person only when that person's visitor/IHF journey or convert care is already assigned to them. A guessed UUID or a match by name/phone cannot give them someone else's care. Duplicate matching uses the same boundary. Coordinators retain their existing global access. Friends can still register genuinely new converts and use shared-phone registration. An additional Foundation role does not bypass the assignment check.
2. **Existing IHF imports.** Import now fills unknown born-again status, activity team, fellowship group, continued church connection, group and IHF entry date. Empty or “not recorded” answers preserve known facts. If a supplied known answer differs from the saved answer, the entire row fails with a field-specific message; review the person's profile and correct the CSV before retrying. Other rows retain the existing per-row import behaviour. A failed row is not marked imported; identical successful retries remain harmless. The existing import result screen already displays row failures, so no screen/API redesign was needed.
3. **Earlier Home Cell placement backlog.** Existing official members with a recorded joining date, no active cell and no placement-queue history are added to the Coordinator's queue. Their actual joining date is preserved. Already placed, archived and unjoined people are excluded. Previously handled queue decisions are not reopened. Nothing automatically chooses a cell or sends a WhatsApp message.

## Apply

1. Back up Supabase. If your last migration is 040, first apply 041 through 049 in numeric order, using the included original files. If you already applied 049, do not rerun earlier migrations.
2. Optionally run `docs/v4.18.1/VERIFY.sql` to see the missing fixes/backlog. This query is read-only and assumes 049 is already applied.
3. In Supabase SQL Editor, paste and run **all of** `supabase/050_care_scope_import_queue_fixes.sql` as one file. It is transactional and safe to rerun. Run it last: reapplying 044 or 049 afterwards would restore their older function bodies.
4. Run `docs/v4.18.1/VERIFY.sql` again: all three checks should be true; the missing-placement count should be zero.
5. Apply the PATCH over the v4.18.0 source folder, or use FULL as a fresh source folder. Keep your existing `.env.local`. Run your normal install/build/Git/Netlify deployment. This package does not deploy itself or run SQL against the church database.
6. In the Home Cell Coordinator dashboard, review the awaiting-placement queue, fill missing addresses and choose cells as usual. The original placement/transfer checks still apply.

**No login details need to be recreated.** No PIN hashes, passwords, secrets, accounts, sessions or environment settings are changed. Existing migration files 001–049 remain byte-identical. No npm dependency was added. The four protected Overview/Friend files remain byte-identical to the supplied archive. API signatures and response contracts are unchanged.

## Validation

- TypeScript (`npx tsc --noEmit`): passed.
- Production build with fixture Supabase settings: passed.
- `test:care-journeys`: **63 checks passed**, including 20 new regression checks, applying 043–050 in sequence and rerunning 050. Covers scope denial, scoped duplicate lookup, allowed assigned/new registration, dual-role boundaries, imports, conflicts, atomic failure/retry, backfill exclusions and preserved decisions.
- Home Cell database: **110 checks passed**.
- Home Cell PINs, CFC, mobile Friend, member validation and greetings suites: passed.
- Joining queue (34), service attendance (25), cell ledger (29), assignment notices (15), report helper (15) and import helper (11): passed.
- Full Playwright browser suite: **not run successfully**. The installed `/usr/bin/chromium` launcher points to a missing binary; Playwright's browser download failed. No claim is made that the supplied release's browser count was independently reproduced. This patch changes no UI component or stylesheet.
- Hosted Supabase, real login, Netlify deployment and messaging delivery: not exercised.

## Existing data caveats

This prevents future unauthorized registration; it does not automatically undo existing convert assignments, since legitimate and unwanted historical assignments cannot safely be distinguished. A Coordinator should review suspicious past assignments and reassign them through the existing workflow.

Information previously discarded by an older import cannot be reconstructed from the profile. Re-import reviewed source rows that failed to populate those fields. A successfully imported row with the exact same file/row/data/request retains its historical idempotent result; to repair an old import intentionally, use a new clearly named CSV (for example `ihf-reviewed-repair.csv`) and review its matches before committing. The new merge/conflict rules then apply without creating duplicate people.

Queue history is deliberately preserved. A previously closed/handled person is not silently reopened; the Coordinator should review such cases through the existing management workflow.
