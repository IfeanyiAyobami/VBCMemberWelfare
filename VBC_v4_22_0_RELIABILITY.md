# VBC Member Care 4.22.0 — reliability, speed and care follow-through

Released 28 Dec 2026. Needs migration **061** (after 060). No new npm packages and no new deployment settings.

## Safety net
- **Release gate.** The updater pushes to the `release` branch. GitHub runs every check (`.github/workflows/release.yml` → `checks.yml`) and only then moves `main` forward to the tested commit. Netlify deploys `main`, so a failing test can no longer reach the live site. In Netlify, check that **Branch deploys** is set to *Deploy only the production branch*, so `release` isn't published.
- **Every test suite runs in CI.** `npm run test:all` (tools/run-tests.mjs) runs every `test:*` script plus `npm test`. A new suite is included automatically. The form-field audit, member portal browser test and data-reconciliation test, which were never run before, are now wired in.
- **Flaky Follow Through browser step hardened**: it waits for the page to settle and retries the metric click once.
- **App health** (Church Office → App health, administrators only). Screen crashes and failed actions are reported to `/api/client-error`. Emails, phone numbers, record IDs and long typed text are removed in the browser and again on the server. Records are kept about 90 days, and the route is rate limited.

## Speed
- Fonts are now WOFF2 subsets, about 64 KB instead of 740 KB. The TTF files stay as a fallback.
- Home Cell photos and the church building photo are now WebP, for example fellowship 788 KB → 123 KB. Three large programme images were recompressed.
- **Code split by role.** The main page chunk went from 129 KB to 2 KB compressed. Each role's screens load on their own through `src/components/RoleScreens.tsx`. The role CSS is still imported in the page in its original order, so the approved designs don't change.
- **Installable app.** Web app manifest, icons, `/sw.js` and `/offline.html`. The service worker caches only app code, fonts, icons and photos. It never caches pages or `/api` responses, because they carry personal data. The home-screen icon opens `/open.html`, which returns each person to the part of the app they use.

## Cell Leaders
- **Reports survive a dropped connection.** *Who came?*, money and *No meeting* are kept on the phone when there's no network, then sent automatically when it's back (with a *Send now* button). Only IDs, marks, amounts and the money note are kept. Money is never recorded twice: before sending, it checks whether the same amount already arrived. Signing out warns first, then deletes unsent reports.
- **Language: English / Yorùbá / Pidgin** (Menu → Language). This covers buttons and main labels. **The Yorùbá and Pidgin wording is a draft. Have a fluent speaker check `src/lib/home-cell/leader-lang.ts` before announcing it.**

## Follow Through
- **First call late.** A Friend sees visitors they haven't contacted within the policy window (48 hours by default). The Coordinator sees them a day later, or straight away when nobody is assigned. Any recorded attempt clears the alert.
- **Morning WhatsApp for Friends (pilot, off).** Friends can opt in with their own number under My account. Nothing sends until both of these are true:
  1. Church Office runs `update care_private.friend_digest_switch set live = true;`
  2. Meta approves the template `vbc_friend_daily_care`, with one number parameter, e.g. "Good morning. {{1}} people are waiting for you in Follow Through today."

  It runs at 7am Lagos time from `netlify/functions/friend-digest.mjs`. Messages contain no names. Each message is a paid WhatsApp conversation.
- **Reports on phones** now follow the approved board design: hero with Download Excel, period selector, 48-hour and conversion cards with change from the previous period, visitor funnel, "where people are now" ring, needs-attention table, figure tiles, Friend cards and people cards. Desktop is unchanged.

## Church Office
- **Guest QR poster** (menu → Guest QR poster). Enter the church website's guest-form address and print an A4 poster. The QR code is generated in the app and checked against a reference encoder in `tests/qr.mjs`.
- **Data protection** (administrators, authenticator-verified). Erases one person on request: name, contacts, notes, messages, form answers and portal sign-in are removed. Attendance stays as "Erased person". You must type ERASE and give a reason, and every erasure is logged. A person with a linked sign-in must be unlinked first. The draft retention policy is in the project notes (`records-retention-policy-draft.md`).

## Not in this release
- **Rebuilding Overview, Celebrations and Programmes in React, and retiring `care-runtime.js`.** The runtime also draws campaigns, the email designer, newsletters, templates, automations, delivery, settings, import and the join/preferences pages. All of these share one renderer, so the three screens can't be lifted out alone without changing the protected file and risking the approved Overview. This needs its own release, checked screen by screen against the 4.21 screenshots.
- **Merging the CSS layers and splitting the 3–4k-line components.** Same reason: no visible gain this release, and real regression risk.
- **Baseline migration and docs clean-up.** The updater can copy files but can't move or delete them. This needs a one-off `git mv` script.

## Checks
- New suites: `test:reliability-privacy`, `test:leader-outbox`, `test:qr`, `test:friend-digest`, `test:reconciliation`, `test:form-fields`, `test:member-portal:browser`.
- Every screenshot was compared with 4.21. The only changes are the new Reports phone screen and the Home Cell hero photo, which now loads in time.
