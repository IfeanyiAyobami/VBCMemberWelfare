# VBC Member Care 4.24.0 — Home Cell Coordinator on phones

No SQL, no new packages, no new settings. Includes everything in 4.23.0. Desktop (wider than 900px) is unchanged.

## What changed
- **Home Cell Coordinator phone layer** (board "Home Cell Coordinator · phone", approved 29 Dec 2026). `CoordinatorApp.tsx` adds `ft-cx` on phones and uses the shared `FollowDock` / `FollowHello` / `FollowBar`; styles are in `src/components/home-cell/coordinator-phone.css`.
  - **This week:** greeting with search and light/dark, navy week card (ring, cells reported, Came / Visitors / Offering, Review N reports, Change), "Needs you today" (reports waiting, new members to place, cells over ₦20,000, cells that haven't sent, monthly area reports), "Areas this week" progress bars.
  - **Bottom bar:** This week, Reports, Add (quick actions: Review reports, Place a new member, Church services, Record a remittance, Tell the leaders, Import members), Cells, Menu (This week / Cells / Reports / Account groups, Switch account, Sign out).
  - **Reports:** Waiting / Not sent / Sent back / Approved / All chips, report cards with Came and Money; Monthly area reports link. **Report review** opens full screen with a navy header, Who came, Money (with "Cell now holds" and the over-₦20,000 note) and Send back / Approve side by side.
  - **Cells:** All / Holding money / No leader / area chips, "Held by all cells", rows with balance and REMIT/OK. **Cell page:** navy header (edit, light/dark), map card, Where and when (Directions, Share address on WhatsApp), this week's report, cell money, leaders with call and WhatsApp, members.
  - Every other screen gets the uppercase top bar with back and light/dark; lists, chips and cards use the phone colours.
  - The bottom bar hides while a sheet is open, so sheet buttons are never covered.
- **Leader app fixes from phone screenshots:** disabled main buttons readable (soft violet, violet text); one amount field for offering/dues/expenses; My people rows no longer show a card inside a card; call button readable in dark mode; Verify details is a violet pill (green when verified).
- **Switch account button** in phone menus renamed to `op-acct` — it shared a class with the member portal toggle and was squashed to 52×30px.

## Still to match the board exactly
Place new members, Attendance, Cell money, Leaders and PINs, Services, Tell the leaders, Photos, Monthly report, Activity and Edit cell keep their existing tools restyled with the phone colours and top bar; their board layouts follow in the next release.

## Checks
TypeScript, production build, the full browser suite (141 checks with screenshots), form-field audit, member portal browser test and all suites (`npm run test:all`) pass. Desktop screenshots match 4.21 apart from dates and fixture data. Optional phone screenshots: `HCC_SHOTS=<folder> node tests/home-cell-browser.mjs`.
