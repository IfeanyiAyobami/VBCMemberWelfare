# VBC Member Care v4.21.0: Cell Leader and Area Leader on phones and tablets

Date: 28 December 2026. Built on 4.20.1 (4.20 Reconciliation + phone fixes). Package version 0.31.0.
Design: board page "Cell Leader · phone" (VBC Member Care — new mobile look). The owner asked for the Area Leader screens to be upgraded the same way and for both to be built.

## Why
Cell Leaders were reaching the old full Home Cell office (side menu, Finances, Visitors, Attendance pages). "Add someone to my cell" on My people opened `/home-cell/members`, the old office page, and its side menu led everywhere else.

## What changed (900px wide and narrower)
- **Same look as the Church Office and Follow Through phone screens.** Greeting header with search (opens My people / Cells) and light/dark; navy report card; white hairline cards; status tags (TO DO, DONE, OPTIONAL); green WhatsApp buttons; page headers without the repeated church logo.
- **Bottom bar with labels:** This week, My people (Cells for Area Leaders), Add, History (badge = reports waiting for an Area Leader), Menu.
- **Add (+):** for a Cell Leader with one cell: Who came?, Add a visitor, Record money, Add photos, Check & send, No meeting this week, Add someone. Leaders of several cells get "Record a week". Area Leaders: Review reports (when one is waiting), Area overview, Monthly report.
- **Menu** (replaces the Help tab and the old action list): My cell / My area (This week, My people, My sent reports or Reports by week, Cell money), Area (Cells, Reports waiting for you, Area overview, Monthly area report, People to check on), Church (Service attendance, Call my Coordinator), Help & account (How to use this app, Change my PIN for PIN accounts), Sign out.
- **Add someone** now opens inside the Leader app (find an existing member, add a new one, or import CSV — the same Home Cell onboarding the office uses, limited to the leader's own cells).
- **Leaders stay in their own app:** `/home-cell/<section>` addresses send Cell and Area Leader accounts to `/home-cell`. The "Open the full office" link in Help is hidden for leader-only accounts. An explicit `?full=1` still opens the old office (kept for support and the existing tests).
- No "My work today" button.

Desktop (wider than 900px) is unchanged.

## Not changed from today's app
Every screen and step is the same as before (attendance, visitors, offering/dues/expenses, photos, no meeting, check and send, review/approve/send back, area overview, monthly report, cells, history, help, PIN). The quick-add amounts (+₦500…) drawn on the board were not built; amounts are typed as before.

## Files
Changed: `src/components/home-cell/LeaderApp.tsx`, `src/components/journey/FollowPhone.tsx` (optional name class on the greeting), `src/components/journey/follow-phone.css` (Leader styles), `src/components/office/OfficePhone.tsx` (phone check is safe where media queries are missing), `src/app/home-cell/[section]/page.tsx`, `tests/home-cell-browser.mjs`, `CLAUDE.md`, `package.json`, `package-lock.json`. New: this note.
No SQL, no environment variables, no new dependencies.

## Checks
`npx tsc --noEmit`, the build, `tests/home-cell-browser.mjs` (140 PASS, including: Add someone stays in the Leader app; Help and Change my PIN through Menu; Area overview and Monthly report through Add) and every `test:*` script pass.
