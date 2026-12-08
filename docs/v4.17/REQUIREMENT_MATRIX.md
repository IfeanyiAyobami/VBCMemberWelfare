# VBC Member Care v4.17.0 — requirement matrix

8 December 2026. Baseline is GitHub `main` at `c08a662`: v4.16.0 plus the login diagnostics, package version 0.26.0. This release is version 0.27.0.

This package **replaces the interim v4.17.0 package sent earlier the same day.** Discard that one.

**Status key:**
- **Done**: built and tested in this release.
- **Kept**: already existed; existing tests still pass.
- **Config**: needs a dashboard or provider setting.
- **Decision**: still needs the church to decide.
- **Pending**: not built.

**Validation key:**
- "DB n" means n database checks in PGlite.
- "Browser" means the Playwright suite.

## Decisions recorded on 8 December 2026

| # | Decision |
|---|---|
| D1 | Recent converts are cared for by Follow Through counsellors, using the proposed checklist (now approved and editable) |
| D2 | PIN lockout is unchanged (no answer given, so no change) |
| D3 | Direct joining is for the Follow Through Coordinator only, with a written reason |
| D4 | The Home Cell Coordinator or a Church Admin confirms remittances. The Area Leader approves expenses. Existing expenses count as approved |
| D5 | "Late" is removed entirely. Old late marks are kept and count as Came |
| D6 | Cell Leaders record their own members at every service type |
| D7 | WhatsApp is manual only (wa.me link); nothing is sent automatically |
| D8 | Real Excel files. **Change from the approved plan:** exceljs 4.4.0 brought 8 known security advisories (2 high), so a small built-in .xlsx writer is used instead. No new dependency |
| D9 | Test records are never imported without explicit approval (no answer given, so the safe default) |
| D10 | "IHF" label on Friend screens. **Already present** since v4.16 ("IHF · New member"); no further FriendDesk edit needed |

## Requirements

| § | Requirement | Existing | What changed | Migration / config | Validation | Status |
|---|---|---|---|---|---|---|
| 1 | Baseline, version alignment | `main` c08a662 = ZIP + diagnostics | Worked from `main`. Fixed the stale `test:auth` fixture (missing RPC stub). Production-mode auth tests need `CARE_AUTH_MOCK_PORT` | `docs/v4.17/PREFLIGHT.sql` (read-only) | All baseline suites; auth 158 PASS | Done |
| 2 | Rules: protected files, additive SQL, no new dependencies or environment variables, no credential resets | — | `care-runtime.js`, `care-office.css`, `friend.css` and `FriendDesk.tsx` are untouched. 043–049 are new files; no existing migration was edited | — | Diff against c08a662 | Done |
| 3 | Separate journeys, one person record | One visitor→member journey per person | Visitor care and new-member care stay on `care_journeys`: before joining it is visitor care, after joining it is IHF care, and history is kept. **Recent-convert care is a separate journey** (`care_convert_journeys`) that can run alongside either. It never sets membership, CFC or baptism, and never ends visitor care | 044 | DB 43 (care-journeys) + Browser | Done |
| 4 | Teams and multiple memberships | Roles: coordinator / foundation / friend | `care_team_members` (Visitation, Follow Through). One person can be on both teams, with availability and history. **Team rows grant no access.** Screen: Care teams (workload, unassigned, overdue, history). No reason is needed to assign; every change is audited | 044 | DB + Browser | Done |
| 4 | Visitation accounts, Friend-style | Friend PIN accounts | Created in Friends & accounts, then added to the Visitation team | — | — | Done |
| 5 | Visitor care (registration, import, contacts, visits, handover, history) | v3.7–v4.5 | Unchanged | — | Journey suites | Kept |
| 5 | Direct joining without a recorded visit | Refused | `care_journey_direct_join`: Follow Through Coordinator only, reason of at least 10 letters, labelled "Direct joining" everywhere, no visit invented, then queued like any joining | 044 | DB | Done |
| 6 | Recent-convert care | None | Screen: Recent converts. It records conversion date (with exact or approximate), event, counsellor, group A–D, age as told (never a birthday), gender, phone (only with consent), address, check-ups, notes and the checklist. Coordinator review is needed to finish. The checklist is editable. Possible duplicates are shown; a shared phone is never merged | 044 | DB + Browser | Done |
| 6 | Friends (counsellors) opening Recent converts from the Friend dashboard | — | The route `/converts` works for Friend accounts, and the database limits them to their own people. **A link from the Friend dashboard needs one navigation line in protected `FriendDesk.tsx`**; it is proposed in the release notes | — | — | Decision |
| 7 | IHF profile details | Partial | FTF group, date entered IHF care, born again, activity team, fellowship group, still connected, other contact, circumstances. Sunday, Tuesday and Thursday attendance are shown separately. Unknown stays "Not recorded"; change history is kept | 044, 045 | DB + Browser | Done |
| 8 | Official joining → Home Cell Coordinator queue | — | Built in phase 3 (see the interim notes): one queue item per joining, a missing-address flag, the coordinator chooses the cell, an existing cell is kept, moves go through transfer, retries are idempotent | 043 | DB 34 + Browser | Done |
| 9 | CFC (all existing features) | 031/032 | Unchanged | — | CFC suites | Kept |
| 9 | Waiting list, legacy members | Derived; legacy members excluded | Explicit `care_cfc_waitlist`. CFC staff can add long-standing members with no invented joining date | 043 | DB | Done |
| 10 | Multi-service attendance | Home Cell meetings only | Sunday, Tuesday and Thursday are each separate. Leadership Training falls on the 3rd Saturday; Home Cell evangelism on the 5th Sunday (only in months that have one). Door-to-door uses the date the Coordinator sets. Several activities can share a date. "Not recorded" is never counted as absent. A cancelled service is kept but never counted; one-off reschedules are supported | 045 | DB 25 + Browser | Done |
| 10 | Remove "Late" | Offered | No longer offered anywhere. Old marks are kept, shown and counted as Came; no data was rewritten | — | Browser | Done |
| 11 | Past weeks, preserved register, corrections, submission history | v4.14.7 / v4.15 | Services: Cell Leaders can edit for 8 weeks; after that an Area Leader or Coordinator must give a reason. Old and new values, actor and time are logged. Stale saves are refused | 045 | DB | Done |
| 12 | Coordinator attendance sheets | CSV of reports | Screen: Attendance sheets. Filters: dates, area, cell, service types, person. Tabs: matrix, session totals, by service. Downloads: **real Excel workbook** and CSV, plus a print view. The CSV protects against formulas and has a byte-order mark; phones stay text; scope matches the screen; nothing is truncated | 046 | Helper 15 + DB + Browser | Done |
| 13 | Top Attendants | — | Ranks people only over sessions they were eligible for. Attendance % = came ÷ recorded. Coverage is shown; ranking needs at least 3 recorded sessions and 50% coverage. Duplicates and overlaps are not counted twice. Not-held sessions are excluded. A "How it is counted" tab explains the rules | 046 | Helper + Browser | Done |
| 14 | Ledger, remittance, ₦20,000 alert | Per-meeting offering, dues and expense only | Running balance = opening + offerings + dues − approved expenses − confirmed remittances ± adjustments. Corrections are append-only reversals. Exactly one open alert per cell above ₦20,000, closing at or below it, with history. A single large offering is allowed. A remittance is never also an expense | 047 | DB 29 + Browser | Done |
| 15 | Notify Cell and Area Leader on placement | — | Manual WhatsApp (decision D7): durable notices, one per recipient per placement. A placement never fails because of notices. Leaders who lost their role can't be messaged. The message holds only care details. Staff mark each message sent or skipped | 048 | DB 15 + Browser | Done |
| 15 | Automatic WhatsApp API delivery | Cloud API code exists | Not used, per decision D7 | — | — | Not requested |
| 16 | PINs, recovery, revocation | v4.15 | Unchanged lockout (D2). New test: suspending Home Cell access leaves an unrelated Friend role working | — | PIN suites + DB | Kept |
| 16 | Email PIN recovery delivery | Built | Supabase email template with `{{ .Token }}` and custom SMTP | — | — | Config |
| 17 | Mobile UI on changed screens | v4.16 design | New screens use the existing tokens: 48px controls, 12px minimum text, opaque select colours, visible focus, aria-live messages, safe-area padding. Checked at 360, 390, 834 and 1440 px, light and dark. The Coordinator date-field colours were fixed | — | Browser (overflow, text-size and target-size checks) | Done |
| 18 | Imports and deduplication | Follow Through CSV | Recent convert / IHF import with a preview that saves nothing. Shows validation, ambiguous dates, mapping, possible matches needing a decision, and counts. Saving needs typed confirmation; every row is idempotent and keeps its file and row number. No accounts are created and consent is never assumed. IHF rows never get joining or CFC records | 049 | Helper 11 + DB + Browser | Done |
| 18 | Importing the supplied private test records | PRIVATE_TEST (local only) | Not imported anywhere (D9) | — | — | Decision |
| 19 | Existing features | — | All earlier suites run | — | See the release notes | Kept |
| 20 | Tests | — | New: `test:joining-queue`, `test:care-journeys`, `test:service-attendance`, `test:cell-ledger`, `test:assignment-notices`, `test:attendance-report`, `test:care-import`, and browser blocks "v4.17 …" | — | — | Done |
| 21 | Delivery: FULL, PATCH, notes, manual, configuration | — | In this package | — | — | Done |

## Still open
1. The Friend dashboard link to Recent converts: one line in protected `FriendDesk.tsx`. It needs your approval; see the release notes.
2. Whether to import the supplied test records, and where. A separate Supabase test project is recommended.
3. Live Supabase, Netlify and email delivery were not exercised from here.
