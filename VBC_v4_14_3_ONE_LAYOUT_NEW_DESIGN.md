# VBC Member Care v4.14.3 — One Coordinator layout, new dashboard design

4 December 2026. Based on the uploaded v4.14.2 archive.

## Apply the update

1. Copy this source into your project. Keep your existing `.env.local`.
2. Run `npm ci`, build, and deploy through your usual Git/Netlify workflow.

There is **no database step**: no new migration, environment variable or package. Migrations 036–038 from earlier releases must already be applied.

## What changed

### One layout for Coordinators and Church Admins

The Home Cell section used to show two designs. "Add new → Take attendance / Record money / Register a visitor" opened the old office pages, and the old sidebar's "Dashboard" link went back to the new design.

- Take attendance, Record money and Register a visitor now open inside the Coordinator app, under a new **Record** group in the sidebar (Church Admins only, because only they can save these forms). They reuse the existing classic forms unchanged (same saving rules, drafts, consent boxes and existing-person search), shown without the old sidebar, top bar and photo banner (`HomeCellWorkspace` `embedded` mode).
- The old page addresses (`/home-cell/finances`, `/home-cell/visitors`, `/home-cell/members` and the rest) open the matching screen in the Coordinator app for Coordinators and Church Admins. Cell Leaders and Area Leaders keep exactly what they had.
- `?full=1` still opens the classic layout. Its links now keep `?full=1`, so it no longer jumps between designs.

### New dashboard design

The layout follows the two design references; the colours stay the church's navy and red.

- **Light theme:** soft blue-grey frame, white cards, one red highlight card, navy pill buttons, and stacked navy/red-striped bars for members and visitors.
- **Dark theme:** deep navy cards, red highlight card and buttons, red/blue ring chart.
- **Both themes share one layout:** a greeting, then the report ring with four count tiles, four number tiles, the weekly members/visitors chart, the monthly area-report progress with countdown, a weekly cell-report table with All / Waiting / Not sent filters, area cards and photos.
- **Right-hand column, beside the cards on screens 1480px and wider and below them on smaller ones:**
  - Needs you
  - Latest announcement, with WhatsApp sharing
  - Area Leader contacts with WhatsApp and Call buttons
- A breadcrumb in the top bar, and a "Member Care" link at the bottom of the sidebar.

### Dashboard fixes

- "Leaders to watch" no longer repeats "No Area Leader yet" once per area. One line says how many areas have no Area Leader and opens Leaders & access.
- The area report list shows the five that need attention most, with "See all".
- When more than three cells haven't met for two weeks, Needs you groups them into one line. The bell sheet still lists every cell.
- The empty chart says no attendance has been recorded yet, and an empty announcement card says what to do.
- On short screens the sidebar hides the "Use it like an app" card, so every menu item stays visible.

## Files

- `src/components/home-cell/CoordinatorApp.tsx`: new Overview and right-hand column, Record views, shared "Needs you" list, breadcrumb, `initialView` prop.
- `src/components/home-cell/coordinator.css`: rewritten for both themes, plus styles that fit the classic forms into the new layout.
- `src/components/home-cell/HomeCellWorkspace.tsx`: optional `embedded` and `dark` props; classic links keep `?full=1`. With no props it renders exactly as before.
- `src/app/home-cell/[section]/page.tsx`: classic addresses open the Coordinator app for non-leader accounts.
- `src/lib/home-cell/stats.ts`: `weeklySplit` (members and visitors present each week).
- `tests/home-cell-browser.mjs`:
  - New one-layout check.
  - Classic-layout checks now open `?full=1`.
  - Dashboard heading check matches the greeting.
  - The screenshot size check now also covers the Coordinator app.

Protected files (`care-runtime.js`, `care-office.css`, `FriendDesk.tsx`, `friend.css`), all migrations and the Cell Leader / Area Leader app are unchanged.

## Verification

- TypeScript and the production build pass on Next.js 16.4.5. The build no longer shows the security interruption.
- Browser suite: 71 checks passed (70 previous plus the one-layout check).
- Screenshots at 1440px and 390px in both themes, plus 1680px for the right-hand column:
  - no sideways overflow;
  - no text under 12px in the Coordinator app;
  - every Coordinator button is at least 48px tall, except two inline text links inside the classic forms.
- Database and route suites passed:
  - Home Cell: 110 checks
  - area reports: 38
  - review fixes: 51 + route suite
  - corrected directory: 29
  - separate logins: 34
- PIN, accounts, onboarding, members and reliability suites passed.

These used local mock services and PGlite, not the church's production Supabase or Netlify.

## Quick manual check after deployment

- Sign in as Church Admin. Open Add new → Record money; it should open inside the same layout. Open `/home-cell/finances` directly; same result.
- Switch light/dark from the top bar and check both themes.
- Sign in as a Cell Leader and as an Area Leader; their screens should be unchanged.
