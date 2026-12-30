# VBC Member Care 4.25.0 — Foundational Class on phones, CFC sign-in, Area Leader monthly report

**Run `supabase/063_area_leader_monthly_report.sql` once** (after 062). No new packages or settings. Needs 4.24.2.

## Foundational Class (CFC) — board "Foundational Class · phone" (approved 30 Dec 2026)
Phones and tablets (900px and narrower). Desktop CFC and the CFC panel inside Follow Through are unchanged.
- **Sign-in:** "CFC leader · CFC PIN" is in *Who's signing in?* on every sign-in page; `/cfc-login` uses the shared chooser. Signing out of CFC (phone or desktop) opens the chooser like every other app (`switchAccount("cfc")`).
- **Classes:** greeting, navy *Next class* card with a 1–7 strip and **Take attendance**; *Needs you*: make-up classes, waiting list, finished 7 (send for approval), completions to approve (Coordinator), certificates to hand out; *Your groups* with progress.
- **Who came?:** counts (Came / Absent / Not marked), **Everyone came**, group and make-up people listed separately, "Add someone from another group". After saving, **WhatsApp make-up reminders** are listed for each absent person with a phone (the leader presses send in WhatsApp).
- **People:** search, group picker, chips (All, Missed a class, Finished, Certificate due), 1–7 dots per person with missed classes in red, status tags; CSV download.
- **Person:** navy header with dots, make-up card with "Add … to that class", Call / WhatsApp, *After the 7 classes* (send for approval / approve, certificate, water baptism), attendance list.
- **Plan classes:** group chips and "+ New group", the 7 classes with DONE / TODAY / PLANNED / SET DATE, **Set the next dates** (first date, then weekly; topics prefilled from earlier groups) and *Schedule one class*.
- **Waiting list**, **Baptism & certificates** (Ready / To print / Collected; baptism register), **+ quick actions** and **Menu** with Switch account and Sign out.
- Light/dark button on every screen.

## Area Leader monthly report — board "Area Leader monthly report · phone" (Deacon Awos, 30 Dec 2026)
- **At least 2 cell visits a month** (cell, date, remarks). Two visits to the same cell count once; a visit to the Area Leader's own cell doesn't count. Dates: today back to 62 days, never in the future.
- **New members sent to the area:** everyone the Coordinator placed in one of the area's cells this month (plus earlier ones not yet in a cell, from the last 120 days). For each: **Joined a cell**, or **Not yet** with a reason (couldn't reach them, travelled, wrong address, prefers another cell, not ready, other), what is being done, and a check-again date. "Came N times" is read from cell attendance.
- **Area Leader app:** a navy *December report* card on This week (visits x/2, new members reported), **This month** (visits with remarks, new members), **Record a cell visit**, **Not in a cell yet**; Menu → "This month · visits & new members"; + → "Record a cell visit".
- **Coordinator:** Menu / side menu → **Area Leader reports**: per month, who did 2+ visits, new members and how many are in a cell, red tags for under 2 visits or no report; tap for visits, remarks, reasons and actions.
- Route `GET/POST /api/home-cell/area-report` (service role, scope checked: Area Leaders write only for their own areas; Coordinators and Church Admins read all). Tables `hco_area_visits`, `hco_area_newmember_reports` (no direct client access).

## Checks
TypeScript, production build, browser suite (Area Leader visit + new-member flow, CFC phone flow, chooser), form-field audit, member portal, and all suites (`npm run test:all`, incl. new `test:area-report`) pass.
