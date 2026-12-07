# VBC Member Care v4.14.5 — Fixes

7 December 2026. Built on the v4.14.4 FULL package, which was built on v4.14.3 (GitHub `main`, commit `fd07a39`).

v4.14.5 fixes the defects found in the 7 December code review that need no decision from the church. It adds no new features, packages, environment variables or API changes, and it doesn't touch the protected files (`care-runtime.js`, `care-office.css`, `FriendDesk.tsx`, `friend.css`).

## Do this first: make the GitHub repository private

The repository is public. Three files hold leaders' real names, phone numbers and home-cell addresses:

- `docs/v4.14.2/CORRECTED_HOME_CELL_SOURCE.csv`: removed from this package.
- `supabase/012_home_cell_leader_directory.sql`
- `supabase/038_corrected_home_cell_directory.sql`

The two migrations stay, because they're already applied and editing them would break fresh installs. **Only making the repository private protects them.** Removing a file in a new commit doesn't erase it from history or from copies people already have.

GitHub → the repository → Settings → General → Danger zone → Change visibility → Private. Netlify keeps deploying from a private repository once its GitHub app has access, and it normally does already.

## Apply the update

The repository is at v4.14.3, and v4.14.4 was never committed. This package contains both releases.

1. Back up the database.
2. Copy this package over your working folder. Keep your `.env.local`.
3. Remove the files that shouldn't be in the repository (run in PowerShell, in the project folder):

   ```powershell
   git rm --cached docs/v4.14.2/CORRECTED_HOME_CELL_SOURCE.csv preview.html tsconfig.tsbuildinfo Historical_Data_Dry_Run.json .pin-route-test.mjs
   git rm -r --cached VBCMemberWelfare_Gateway_Integration_v0.6.1 .vscode
   ```

   `--cached` removes them from Git but leaves them on your computer. Move `CORRECTED_HOME_CELL_SOURCE.csv` into `PRIVATE_IMPORT/`, which Git already ignores. If a command says a path doesn't match, that file is already gone; carry on.
4. In the Supabase SQL editor, run `supabase/039_attendance_corrections_history.sql` **as one whole file**. It's safe to run twice. It can run before or after the deploy, because the app's requests don't change.
5. Commit and push:

   ```powershell
   git add -A
   git commit -m "v4.14.5: theme fix, attendance corrections and history, privacy clean-up"
   git push origin main
   git log origin/main -1 --oneline
   ```

   The last line must show the v4.14.5 commit. Then check that the Netlify deploy is green.

## What's fixed

1. **Close button contrast (v4.14.4 defect).** v4.14.4's own new test failed: the × on account and password dialogs was grey `#63759b` on `#f7f9fd` in the classic light theme, a contrast of 4.38:1. An older rule (`leadership-accounts.css`, line 391) outranked the v4.14.4 fix. Line 984 now sets `color: var(--hc-ink)`. All four 390px dialog checks pass: classic and Coordinator layouts, light and dark.
2. **Correcting a member who has since moved cell.** Saving attendance used to require the member to be in the cell *now* (`HCO_MEMBER_OUTSIDE_CELL`). After a transfer, the old cell couldn't fix that person's earlier attendance. Migration 039 accepts a member who is still in the cell, or who was in it on the meeting date. Back-entry for members onboarded today still works. People who never belonged to the cell, or who left before the meeting, are still refused.
3. **Attendance change history.** Saving a register used to delete and rewrite every row, losing what was there before. Migration 039 first records every status that changes in `hco_attendance_changes`: old status, new status, who changed it and when. Unchanged marks add nothing. The table is server-only, like the other Home Cell tables. There's no screen for it yet; the leader history screen in the next release will show it.
4. **`npm test` passes again.** Three prototype checks were out of date, not the app:
   - the sample member had no phone number, which default-on SMS permission now requires;
   - celebrations now show saved records only, never sample people;
   - the prototype now calls this app's own `/api` routes, so "no network code" became "network calls stay on this app's `/api` routes".
5. **Generated and private files kept out of Git.** `.gitignore` now covers `preview.html` (rebuilt by `npm test`) and `docs/**/*_SOURCE.csv`.

## Checked, no change needed

Friend account creation appears only on the Follow Through coordinators' Friends view. The server refuses anyone else (`care_friend_account_manager`, 403).

## Not fixed here, waiting for a decision

These are listed in the review document:

- Contact preferences are forced ON at insert, overriding a submitted opt-out, and everyone is marked as consenting.
- Forgotten-PIN recovery method, and a time-based unlock after 20 failed PIN attempts.
- Whether a Follow Through coordinator who leads a cell may use Home Cell.
- Joining without a previous visit, and assigning a Home Cell plus CFC when someone joins.
- Remittance and expense approval rules.
- CSV or true Excel files.
- Purple-glass and Anton style versus the design approved on 4 December.

## Files

**Changed since v4.14.4:**
- `src/components/home-cell/leadership-accounts.css`
- `tests/member-care.cjs`
- `.gitignore`
- `package.json` and `package-lock.json` (0.24.5, plus the `test:home-cell:attendance-corrections` script)
- `CLAUDE.md`
- `README.md`
- `VBC_v4_14_2_CORRECTED_DIRECTORY.md`

**New:**
- `supabase/039_attendance_corrections_history.sql`
- `tests/home-cell-attendance-corrections-database.mjs`
- `VBC_v4_14_5_FIXES.md`

**Removed:**
- `docs/v4.14.2/CORRECTED_HOME_CELL_SOURCE.csv`
- `preview.html`

## Verification

Run on 7 December 2026 with local mock services and PGlite, not the live database or Netlify:

- `npm ci`, type check and production build pass.
- `npm test` passes, for the first time since v4.13.
- Browser suite: 75 of 75 checks pass (71 existing plus 4 new dialog-theme checks).
- New attendance corrections suite: 13 of 13 pass, with 039 applied twice.
- All other database and route suites pass. See the review document for the full list.
