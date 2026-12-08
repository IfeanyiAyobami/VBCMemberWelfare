# VBC Member Care v4.17.0 — completion release

8 December 2026.

**Starting point:** GitHub `main` at `c08a662` (v4.16.0 plus the login diagnostics; package version 0.26.0). The package version is now 0.27.0.

This replaces the interim v4.17.0 package sent earlier the same day. If you unzipped that one, simply unzip this PATCH over it.

The full status of every requirement is in `docs/v4.17/REQUIREMENT_MATRIX.md`. The plain-language guide for church volunteers is `docs/v4.17/DASHBOARD_MANUAL.md`.

## Implemented and tested
- **Official joining sends the person to the Home Cell Coordinator queue** (043).
  - The Coordinator chooses the cell and can fill in a missing address.
  - An existing cell is kept; moving someone goes through the transfer process.
  - The person goes on the CFC waiting list. Long-standing members can be added to it.
- **Leader messages after placement** (048).
  - The app prepares a WhatsApp message for the Cell Leader and the Area Leader. The Coordinator sends it from WhatsApp, then taps "I sent it".
  - Nothing is sent automatically.
  - A placement is never undone because a message could not be prepared.
- **Recent-convert care** (044).
  - Separate from visitor and new-member care, and run by Follow Through counsellors.
  - Uses the approved, editable checklist. Records check-ups, notes and the counsellor, who can be reassigned without giving a reason.
  - A coordinator review is needed to finish.
  - Finishing never changes membership, CFC or baptism.
- **New member (IHF) details** (044, 045).
  - FTF group, date entered IHF care, born again, activity team, fellowship group, still connected, other contact and circumstances.
  - Sunday, Tuesday and Thursday attendance are shown separately.
  - Anything unknown shows as "Not recorded".
- **Direct joining** (044). Follow Through Coordinator only, with a written reason. It is labelled everywhere and no visit is invented.
- **Care teams** (044).
  - Visitation and Follow Through, and one person can be on both. Availability, workload, unassigned and overdue counts, and history.
  - Team membership never grants access on its own.
- **Church service attendance** (045).
  - Cell Leaders record Sunday, Tuesday and Thursday services, Leadership Training (3rd Saturday), Home Cell evangelism (5th Sunday) and door-to-door (on the date the Coordinator sets) for their own members.
  - Several activities can be recorded on the same date.
  - No mark is "not recorded", never "absent". A cancelled service is kept but never counted.
  - Records can be edited for 8 weeks; after that an Area Leader or the Coordinator must give a reason. Every change is logged.
- **"Late" removed.** It is no longer offered anywhere. Older late marks are kept and count as Came.
- **Attendance sheets and Top Attendants** (046).
  - Filters by date, area, cell, service type and person.
  - Attendance matrix, session totals and by-service view. Real Excel download, CSV and print.
  - Each person is ranked only over sessions they could have attended, with minimum-record rules and a "How it is counted" explanation.
- **Cell balances, remittances and the ₦20,000 alert** (047).
  - A running balance with an opening balance, offerings, dues, approved expenses, confirmed remittances, adjustments and reversals.
  - The Area Leader approves expenses. The Coordinator or a Church Admin confirms remittances.
  - The Overview shows an alert while a cell holds more than ₦20,000; it closes at or below ₦20,000, with history kept.
- **Reviewed spreadsheet import** for recent converts and IHF lists (049).
  - A preview that saves nothing, showing validation, ambiguous dates, possible duplicates (a decision is needed for each) and counts.
  - Saving needs a typed confirmation. Each row records its file and row number and is safe to retry.
  - No accounts are created and consent is never assumed.

## Tests (run for this release)
See the final run in the delivery message. Coverage:
- TypeScript and the production build.
- The browser suite, with screenshots at 360, 390, 834 and 1440 px in light and dark, plus automatic checks for horizontal overflow, text under 12px and controls under 48px.
- Every `npm run test:*` script, including the new database suites:
  - joining queue: 34 checks
  - care journeys, teams and import: 43
  - service attendance and reports: 25
  - cell ledger: 29
  - leader messages: 15
- The report helper (15 checks) and the import helper (11 checks).

## Needs configuration
1. **Supabase.**
   1. Back up the database.
   2. Run `docs/v4.17/PREFLIGHT.sql`. It only reads. 039–042 must show "yes".
   3. Run **043, 044, 045, 046, 047, 048 and 049 in that order**, each as one whole file. Each can safely be run again.
   4. Run the preflight again; every row should now show "yes".
2. **PIN recovery email** (unchanged since v4.15):
   - Authentication → Email Templates → Magic Link must include `{{ .Token }}`.
   - Authentication → SMTP: turn on custom SMTP (for example Brevo).
3. **WhatsApp:** nothing to set up. Messages to leaders are sent by hand through wa.me links.
4. **Netlify:** no new environment variables and no new packages.
   - Deploy as usual.
   - Keep `SUPABASE_SERVICE_ROLE_KEY` and `HOME_CELL_PIN_SECRET` server-only, in the Functions/Runtime scopes, not Builds.

## Needs a church decision
1. **Friends opening Recent converts.**
   - Counsellors can already use `/converts`, and the database limits them to their own people. There is no button for it on the Friend dashboard yet, because that needs one line in the protected `FriendDesk.tsx`.
   - The proposed change is to add this to the Friend action sheet (`actions=[…]`, after "Register / import people"):
     `{key:"converts",label:"Recent converts",icon:"people",onSelect:()=>{location.href="/converts"}},`
   - Nothing else in FriendDesk would change. Approve it, and it goes in the next package.
2. **Importing the supplied test records.** Recommended: only into a separate Supabase test project.

## Pending / not done
- Automatic WhatsApp sending: not requested (manual only).
- Live Supabase, Netlify and email delivery were not exercised from here.

## Rollback
1. Deploy the previous app.
2. The new tables can stay; nothing else depends on them.
3. To stop the automatic behaviours, run in SQL:
   ```
   drop trigger if exists care_journey_official_joining on public.care_journeys;
   drop trigger if exists hco_assignment_queue_notices on public.hco_assignment_queue;
   drop trigger if exists hco_finances_balance_alert on public.hco_finances;
   drop trigger if exists hco_expense_reviews_balance_alert on public.hco_expense_reviews;
   drop trigger if exists hco_cell_ledger_balance_alert on public.hco_cell_ledger;
   ```
4. Re-run `042` to restore its joining wrapper.

No existing data is changed by 043–049. Existing finance rows, attendance (including late marks), accounts and audit history are untouched.

## Unchanged
- Protected files: `care-runtime.js`, `care-office.css`, `FriendDesk.tsx`, `friend.css`.
- No existing migration was edited.
- No new npm dependency.
- No new environment variable.
- No credentials were changed.
