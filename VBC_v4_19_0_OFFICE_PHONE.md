# VBC Member Care v4.19.0: Church Office on phones and tablets

Date: 27 December 2026. Built on package 059 (0.28.1). Package version is now 0.29.1 (v4.19.1 adds the mobile review fixes below).

## What changed
At 900px wide and narrower, the Church Office (Member Care) screens use the design approved on 27 December 2026. Pages wider than 900px are unchanged.

| Screen | Phone design |
|---|---|
| Overview | Greeting header, an "Active members" card with the date, four quick tiles (Add member, Guest card, New event, Greet today), a "My work today" progress ring, four stat cards, care priorities with TODAY tags, the Mon–Sun programme strip and a timeline of upcoming programmes |
| Members | Title bar with a violet + button, round search box with "More filters", All / Members / New / Visitors chips, a "Recently added" row and a count of people |
| Member profile | Dark profile card (photo, name, contact, Status / Birthday / On record), a 2×2 information grid, "Messages they allow" switches (view only), the address, and Call / Open visitor journey |
| Guest cards | A "STEP 1 OF 3" banner, "Record a guest card", Pending / Needs relinking / All chips, and a list grouped by visit day |
| Celebrations, Programmes | Round back button with an uppercase title; Programmes has a + button that opens the existing "Add programme" form |
| My work today | Church Office staff without care work get a progress ring ("On time today"), pill chips and card rows. Staff with Follow Through work keep the existing 058 screen |
| Dock, + and Menu | Overview, Members, +, Guest cards and Menu. + opens Add member, Guest card, Programme, Greet, Follow Through and My work. Menu has the profile card, the light/dark switch, workspaces and Sign out |

## Where the numbers come from
- Active members, new members and visitors, and celebrations come from the Overview figures that the protected runtime already shows. The phone layer reads them from the page.
- My work, overdue, guest cards to check and Follow Through come from `POST /api/work {action:"home"}`.
- Recently added means the first page of the Members list with no filters (newest first).
- The ring shows open tasks that are not overdue as a share of all open tasks.

## Changes from the approved design
- Left out because the app has no data for them: the "12 more than November" trend, the avatar stack, the readiness bars on Programmes, and the Visits / Contacts counts on the profile. The profile shows Status, Birthday and On record instead.
- Celebrations keeps its month calendar so the month can still be changed.
- "Send invitation" on the profile is now "Open visitor journey", which is a real action. The "Import" quick action is now "My work".
- The My work ring counts everything waiting (see v4.19.1), not "done today", because completed counts are not part of the home summary.

## Files
New: `src/components/office/OfficePhone.tsx`, `src/components/office/OfficeCarePhone.tsx`, `src/components/office/office-phone.css`.
Changed: `src/components/CareApp.tsx`, `src/components/MemberDesk.tsx`, `src/components/GuestDesk.tsx`, `src/components/work/WorkToday.tsx`, `tests/greetings-browser.mjs`, `tests/member-browser.mjs`, `tests/guest-browser.mjs`, `package.json`, `package-lock.json`.
Untouched, as CLAUDE.md requires: `src/lib/care-runtime.js`, `src/app/care-office.css`, `src/components/FriendDesk.tsx`, `src/components/friend.css`. No new dependencies, environment variables or SQL.

The phone markup is added only at phone widths, so desktop pages contain no copies of it. The sheets are in the page only while they are open.

## v4.19.1: fixes from the Church Office mobile review (27 Dec 2026)
1. **Empty programmes.** The shared theme update below includes the empty-list fix.
2. **"All clear" while guest cards wait.** The Overview ring and My work today now count every queue in `/api/work` home: guest cards to review, the office checks (`operations`, e.g. new members to place) and care tasks. The ring is split by queue, leads with the first one ("4 guest cards to review") and says "All clear" only when every queue is empty. Overdue care tasks show as a red tag.
3. **Viewer shortcuts that led nowhere.** Viewers get Find member (opens Members with the search box focused), View guest cards and Programmes in place of Add member, Guest card and New event, both on the Overview and in the + sheet. The Programmes + shows only when `/api/programmes` says the person can edit. The server checks are unchanged.
4. **Guest card filters.** Pending, Needs relinking and All stay as chips; More filters adds Member created, Linked to member and Rejected. An active search shows "Showing results for …" with Clear, even when the search box is closed. With no matches the list says "No matching guest cards" and the pager is hidden.
5. **Navigation.** Filter chips wrap instead of scrolling sideways. The dock shows labels: Home, Members, Add, Guests, Menu (the + button is named "Add, open quick actions"). Pager buttons are 48px.
6. **Programmes.** The day number on the date badge is navy with no text shadow. "Upcoming programmes" counts every one-off programme from today plus each weekly programme, read from `/api/programmes` (the runtime shows only three cards). Dots on the week strip now mark programme days, not celebrations.

7. **Light/dark switch on the Overview.** A round sun/moon button sits next to the bell in the Overview header (it is also in the Menu). The name no longer breaks mid-word at 320px.

## Shared theme update · 28 December 2026

The first visit is light even on a dark device. Use the sun or moon in any workspace to change it. Church Office phones also include switches in the Menu and Quick actions. The preference remains in that browser on this site after reload, workspace changes and signing out. It is not an account setting: another browser or device can have a different choice. Clearing site storage restores the light default.

All areas use vbc-care-theme. A previously saved office preference wins; when absent, an explicit Home Cell preference carries over once. With browser storage blocked, the switch works for the current document.

The programme preview leaves unfilled programme fields as placeholders and omits the event card while the programme list is empty. No messages are sent. No migration or extra service is required.

## Checks
Use the production fixture from docs/v4.12/CLAUDE_CODE_BRIEF.md §5. The browser suite exercises direct visits to 21 Church Office routes, mobile theme button size and visibility, desktop access, cross-tab sync and the first-visit default. Run tests/auth-integration.mjs --browser against the same fixture port separately to check member and guest profiles, sign-out and quick actions.
