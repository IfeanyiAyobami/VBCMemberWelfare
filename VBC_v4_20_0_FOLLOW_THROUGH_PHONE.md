# VBC Member Care v4.20.0: Follow Through on phones and tablets

Date: 28 December 2026. Built on the "Church Office Overview" package (0.29.1). Package version is now 0.30.0.
Design: board page "Follow Through · phone" on the "VBC Member Care — new mobile look" design board, approved by the owner on 28 Dec 2026 ("integrate as it is on the board").

## What changed (900px wide and narrower)
The Follow Through screens use the same look as the approved Church Office phone screens: lavender background, white cards, violet main actions, a labelled bottom bar with a raised Add (+) button (orange-red in dark mode), round back buttons with uppercase titles.

**Coordinator (and Foundation Class Coordinator) — `/followups`**
- The side menu, ☰ button, breadcrumb ("Member Care / Today") and footer are hidden on phones. A **Menu** sheet replaces them, grouped into People, Milestones, Team, Reports and More. Every link the side menu had is still there, with the same role checks (Team & access and Journey policy for administrators only; Friends & accounts, CFC Leader account and Care teams for Coordinators).
- **Today:** greeting header with search and light/dark, a "People in care" card (visitors + new members in care) with Overdue / Need a Friend / Ready to join tags, a dark "Start here" card when anyone is overdue (names the oldest), four quick actions, "Where people are" (Visitors, Continuing care, Ready to join, Awaiting a Friend), then the contact queue as cards with Call, WhatsApp and Log outcome.
- **Bottom bar:** Today, People (CFC for Foundation-only), Add, Reports (Care for Foundation-only), Menu. **Add** opens Register a person, Log contact (opens Find a person), Assign a Friend (visitors awaiting a Friend), Membership Sunday, Record attendance, Import CSV — each only when the role allows it.
- **People register:** rows become cards with labelled fields; the + in the title bar registers a person.
- **Person:** navy profile card, pill actions, chip tabs.
- **Log a care outcome:** "How did you reach them?" and "What happened?" are tap choices instead of dropdowns. They post the same values as before. The form opens as a bottom sheet.
- **Reports, Foundation classes and the other views:** page bar with a short title; content unchanged.

**Friend — `/followups` for Friend-only accounts**
- Greeting header (name, "Follow Through Friend", search, light/dark).
- **Today:** a ring card ("N people to contact", overdue tag), My people and Recent converts cards, contact cards with Call, WhatsApp and Log contact, then Celebrate today.
- **Bottom bar:** Today, My people, Add, History, Menu. Add: Log contact, Register a person, Greet today. Menu: Today, My people, Recent converts, History, How to use this app, Use a different account, Sign out (still warns when updates have not been sent).
- My people, History and Help have the page bar. The person screen keeps its layout with the new styling.

**"My work today" button removed** from the Follow Through Today screen, the Friend Today screen and the Home Cell Coordinator dashboard (the owner's request). The Church Office screens keep it.

Desktop (wider than 900px) is unchanged, including the Friend app.

## Changes from the board
- Data the app does not have was left out: "Contacted in 48h", the comparison with last month on Reports, per-Friend bars, the journey-step timeline on the person card, "What to talk about", and Recent converts / In foundation class counts on the Coordinator Today (the journey summary has no such counts). Where people are uses Visitors, Continuing care, Ready to join and Awaiting a Friend instead.
- Reports keeps its existing figures and tables in the new page bar; there are no new charts.
- The Coordinator's "Log contact" quick action opens Find a person (an outcome needs a person); the queue cards and person screen log directly.
- Log contact keeps the app's real outcomes (eight choices) and contact methods (six), not the four shown on the board.
- Care teams (`/care-teams`) and Recent converts (`/converts`) are separate pages that were not on the board and are unchanged.
- The Friend menu has "Use a different account" instead of "Change my PIN"; there is no PIN change screen in the Friend app.

## Files
New: `src/components/journey/FollowPhone.tsx`, `src/components/journey/follow-phone.css`, this note, `VBC_v4_20_0_CHANGED_FILES.txt`.
Changed: `src/components/JourneyDesk.tsx`, `src/components/FriendDesk.tsx` (owner approved), `src/components/office/OfficePhone.tsx` (seven icons; `Sheet` exported), `src/components/home-cell/CoordinatorApp.tsx` (My work today button), `tests/journey-browser.mjs`, `tests/friend-mode-browser.mjs`, `tests/v41-browser.mjs`, `tests/mobile-friend-ui.mjs`, `tests/historical-ui.mjs`, `CLAUDE.md`, `package.json`, `package-lock.json`.
Not changed: `src/lib/care-runtime.js`, `src/app/care-office.css`, `src/components/friend.css`. No new dependencies, environment variables or SQL.

## Checks
`npx tsc --noEmit`, the build, `tests/home-cell-browser.mjs` (138 PASS; new phone checks: side menu hidden, Menu lists milestones, People, Add, no My work today button, tap choices in Log contact) and every `test:*` script pass.
- `tests/historical-ui.mjs` failed on the package as received (it could not load `@/components/ScreenTheme`); the test now stubs that import.
- `tests/mobile-friend-ui.mjs` covers the wide Friend layout; it now stubs the phone modules.
- One run of `tests/v41-browser.mjs` found two Upcoming cards for the same programme on the Overview for a moment (Church Office Upcoming, not changed here); the next runs passed.
Screenshots (`ft-*-390.png`, `journey-*`, `fm-*`) are saved when `HCO_SCREENSHOT_DIR` is set.
