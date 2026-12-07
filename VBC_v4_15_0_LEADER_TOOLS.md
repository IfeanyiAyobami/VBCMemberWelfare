# VBC Member Care v4.15.0 — Leader tools

7 December 2026. Built on v4.14.7 (repo `597bc37`).

## What's new

### Home Cell leaders
- **Previous weeks.** "This week" now has a **Which week?** picker covering the last 8 meetings. Each one shows its status (Not recorded, Started, Sent, Approved, Sent back, No meeting). Picking a past week shows a yellow banner saying so, with **Back to this week**. Weeks that are already finished open as a status card and can't be edited.
- **My sent reports.** This is a month-by-month history covering the last 12 months. Each row shows who came, who was absent, visitors, money, notes and any sent-back reason. Rows still open for editing have **Open this week to fix it**. Each month can be downloaded as a spreadsheet (CSV). Area leaders get **Reports by week** for every cell in their area.
- **Change my PIN.** This is in Help, and only appears for people who sign in with a PIN. The leader must enter their current PIN first. Weak PINs (1111, 1234, 2580…) are refused. Wrong tries count towards the same lock used at sign-in: 5 tries per 15 minutes, then locked after 20.
- **Forgot PIN?** This is on the sign-in screen. The leader gets a 6-digit code by email, then sets a new PIN. A reset also signs them out of every other device. Leaders with only a phone number see "Your Coordinator can reset your PIN". The screen never says whether an account exists. Every change shows in Activity history.

### Follow Through and CFC
- **Officially joined → Home Cell + CFC.**
  - The joining form has a **Home Cell** choice. You can leave it as "Not decided yet".
  - Saving joins the person, adds them to that Home Cell and puts them on the CFC waiting list. All of this happens in one step.
  - If they already belong to a Home Cell, that cell is kept. Moving cells still goes through a transfer.
  - All the existing joining rules still apply: a previous visit, an evidence note and a real date.
- **CFC "Waiting for a class".**
  - This list is on the CFC People tab.
  - It shows everyone who has officially joined but isn't in a class yet, including people who joined before this release. Each row shows their joining date and Home Cell.
  - Pre-existing (legacy) members are left out.
  - Choose a cohort and press **Put in class**.

## Not changed
- The four protected files are unchanged: `care-runtime.js`, `care-office.css`, `FriendDesk.tsx` and `friend.css`.
- No new dependencies and no new environment variables.
- Existing API responses only gain fields:
  - `pinLogin` on the workspace;
  - `waiting` on CFC;
  - `homeCell`/`cfc` on a joining with a cell.
- No existing migration was edited.
- **Not done, needs your approval:** labelling the people a Friend cares for as "IHF" on the Friend screens. That text lives in the protected `FriendDesk.tsx`.

## Deploy
1. Back up the database.
2. If they're not applied yet, run `039` and `040`. Then run **`supabase/041_leader_pin_self_service.sql`** and **`supabase/042_join_home_cell_cfc.sql`**. Run each as one whole file. Both can safely be run more than once.
3. **For Forgot PIN to send email (Supabase dashboard):**
   - **Authentication → Email Templates → Magic Link:** the body must include `{{ .Token }}` so the email shows the 6-digit code. Example: `Your VBC code is {{ .Token }}. It expires in 1 hour.`
   - **Authentication → SMTP Settings:** turn on custom SMTP (for example Brevo, free tier). Supabase's built-in sender is limited to a few emails an hour and is for testing only.
   - Until both are done, leaders should ask their Coordinator to reset a PIN. That reset is unchanged.
4. Deploy to Netlify.
5. Check with fictional data:
   - change one leader's PIN;
   - pick a past week;
   - record one joining with a Home Cell, then confirm the person shows under CFC → People → Waiting for a class.

If 042 isn't run yet, the joining form still works without a Home Cell. Choosing a cell gives a clear "Run migration 042" message, and the CFC waiting list stays empty.

## Validation (this release)
- TypeScript and the production build pass.
- Browser suite: **77/77**, with screenshots at 390, 834 and 1440 px in light and dark.
- All 33 test scripts pass, including the two new database suites:
  - `test:home-cell:pin-self-service` (28 checks): three account types, lockout, stale version, invalid hash, suspended refusal, audit, browser keys closed;
  - `test:join-home-cell-cfc` (18 checks): cell added, existing cell kept, retry adds no second cell, refused joining adds nothing, waiting list, legacy members excluded, access refused for others.
- Not exercised here: live Supabase email delivery and Netlify.
