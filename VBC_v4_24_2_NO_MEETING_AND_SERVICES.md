# VBC Member Care 4.24.2 — No meeting reason, Area Leader first, church services fix

**Run `supabase/062_pin_leader_reads.sql` once** (after 061). No new packages or settings. Needs 4.24.1.

## Changed
- **No meeting?** now asks **"Why didn't you meet?"** (required). The reason is saved with the week (`hco_meetings.notes`, already supported by the database) and is shown to the Area Leader (on their cell list: "Why: …") and the Coordinator (report card and report details). The button says **Tell my Area Leader** when the cell has one. After sending, **Also send on WhatsApp to <Area Leader>** opens WhatsApp with the date and reason ready. Reports saved offline keep the reason.
- **Who a Cell Leader calls:** "Stuck? Call your Area Leader", Menu → Call my Area Leader, and Help lists **Your Area Leader · call first**, then the Coordinator. Area Leaders, and cells without an Area Leader, still go to the Coordinator.

## Fixed
- **Church services showed "Service attendance unavailable"** (and "No dates in the last 12 weeks") for Cell Leaders who sign in with a PIN. The read functions were marked STABLE, so Supabase ran them read-only, but their access check updates the PIN cell login. Migration 062 marks `hco_service_read`, `hco_service_access`, `hco_ledger_read`, `hco_balances_read`, `hco_money_access` and `hco_attendance_report` VOLATILE; the same fault affected Cell money and attendance reports for PIN sign-ins. New test `test:pin-leader-reads` stops this coming back. The services route now logs the database error code (no personal data) and names migration 062 if it is missing.

## Checks
TypeScript, production build, browser suite (141 checks) and all suites pass.
