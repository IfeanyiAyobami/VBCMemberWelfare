# Vine Branch Member Care • 058 • 26 December 2026

Based on the 24 December source export and optional member activation (057). Install 057 if missing, then supabase/058_care_workspace.sql. Existing migrations and sign-ins are preserved. This release does not enable automated outreach. No new npm packages are needed.

## Where to go after deployment

- Church Office: open **My work today** or /today after signing in. On a phone use the centre **Actions** button for all available views. Use **Workspaces** for links back to the original screens. The links and read permissions depend on the account.
- Care teams: Visitation / Follow Up is for visitors. Follow Through is for officially joined new members (IHFs). Recent converts have a separate check-in pathway. The same person can be in more than one pathway. A conversion alone is not membership. Totals count active journeys, not unique people. Assigned Friends see only their assigned work. Office access is not inferred from team membership.
- Today shows the next open dated step for each active case and cases needing assignment. The filter for work completed today uses logged contacts and convert check-ins, not a manual checkbox. This view does not assign tasks, send messages or change records. Open the existing permitted care form to record a check-in. Unsent Friend updates use per-account phone storage. Resolve outstanding updates before signing out or clearing browser data.
- People opens the activity timeline. The available events depend on the viewer. Administrators can compare shared addresses and identical names. These are review suggestions, never proof of family relationships.
- Administrator: **Import review** at /today?view=imports shows pending rows, matching row numbers and reasons once the December batch has been applied. It does not merge records or change decisions. This is separate from **Home Cell → Data review** for historical cell records. Use the original workbook row numbers to investigate.
- Leadership reports: 30, 90 or 365 days; review denominators before relying on rates. Older members without known official joining dates are excluded from new-joiner time windows. Use Print for a paper or PDF copy. Communications shows report reminder eligibility, attempts and existing message records. Access & recovery shows counts and a restore checklist; it is not a backup or proof of recovery.
- Home Cell: report follow-up distinguishes actual meeting reports, no meeting and missing submissions, and points to independent reviewers. CFC keeps the existing attendance, certificate and water baptism tools with additional filters.
- Personal sign-in: /member. Follow MEMBER_PORTAL.md for the optional code delivery setup. Only a person who verifies their registered contact and finishes PIN setup activates a personal account. The member can see their own progress and preferences. Profile corrections still go to the office.

## Private records

The December workbook batch is delivered separately from this source tree. Do not place the private file or release ZIP in Git, web hosting, or a public SQL snippet. It is a one-time operation, not part of build or deploy. The existing register stores a required record date separately from the official joining date. An undated existing member is not a new visitor, recent joiner or confirmed CFC graduate. Imported profiles start without communication consent. Normal joining checks remain in place for later registrations.

## Local checks

Run npm ci, npm run build, npx tsc --noEmit, node tests/workspace-058.mjs, node --experimental-strip-types tests/outbox-058.mjs and node tests/member-portal-database.mjs. Tests use disposable data. Browser integration tests use a separate fixture build (NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399 and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_fixture_0123456789). Run tests/home-cell-browser.mjs and tests/member-portal-browser.mjs sequentially with Node and Playwright Chromium. Never deploy a fixture build.
