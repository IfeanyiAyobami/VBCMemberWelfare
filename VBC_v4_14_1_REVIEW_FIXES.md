# VBC Member Care v4.14.1

23 November 2026. Based on the uploaded v4.14 archive.

## Install

1. Back up the database using your normal process.
2. Apply migrations through 036 if not already applied, then run `supabase/037_home_cell_review_fixes.sql`.
3. Copy the updated source into your project and run `npm ci` (Next.js changes from 16.4.1 to 16.4.5).
4. Build and deploy through your normal Git/Netlify process.

No new environment variables, provider accounts or credential resets are required. Existing SQL files are unchanged. Migration 037 is repeatable. No live database or hosted site was changed while preparing this archive.

## Fixes

- Private monthly report notes are never queried or returned for Cell-Leader-only identities, including linked PIN identities. Area Leaders receive reports only for their assigned areas; Coordinators and Church Admins retain their authorized scope. Report date bounds and overflow guards prevent silent incomplete responses.
- Selecting a report month fetches that complete calendar month, independently of the weekly dashboard range. Loading failures show Retry rather than a blank writable report or invented zeros. In-flight requests are cancelled when the selected month changes. The Area Leader form and Coordinator monthly list/detail use the same loader. Historical report notes and status are retained.
- The Coordinator's Add home cell form uses one new atomic endpoint/RPC. Directions validation, creation and audit records commit together. A stable request key survives failed retries in the open form: a retry returns the same cell. If an earlier attempt succeeded and the payload is subsequently changed, the server asks the user to refresh instead of creating a duplicate. Opening an entirely new form creates a new request key; this is not general name-based deduplication.
- Returned-report photo additions and removals require the same submitting person and active Cell Leader assignment as other returned-report edits. Linked PIN identities resolve to the same person. A Church Admin cannot bypass this existing returned-report rule; submitted and approved reports stay locked.
- Next.js is pinned to 16.4.5, the patched release identified in the official November security release: https://nextjs.org/blog/november-2026-security-release. The production build no longer emitted the security interruption. The production dependency audit reported zero known vulnerabilities at verification time; this is not a guarantee against all vulnerabilities.

The original migration 036, approved Friend files, main Church Office files, and classic HomeCellWorkspace are byte-identical to the uploaded v4.14 source. No CFC capability was removed and no new direct package was added. Only the existing Next.js dependency was patched, with its lockfile changes.

## Verification

- Browser suite: 70 checks passed (68 previous plus historical-month navigation/error retry and cell creation retry-key regressions).
- Review fixes database suite: 51 checks passed, including applying 037 twice, returned-photo permission guards, canonical identity, source suspension, creation rollback, retry reuse, changed-payload rejection, audit deduplication and service-only access.
- Review fixes route/loader suite passed: private note scope, database failures, exact monthly date boundaries, leap-year handling, unavailable-month errors, create-route origin/auth/role/input guards and failed persistence.
- Existing database suites: Home Cell 110, area reports 38, separate logins 34 checks passed.
- Existing Home Cell PIN, CFC, separate-login route, mobile Friend, member validation, greetings and reliability suites passed.
- TypeScript and patched production build passed.
- `npm audit --omit=dev` reported zero known vulnerabilities.

The new regression suite runs in CI through `npm run test:home-cell:review-fixes`.

Verification used local mock services and PGlite, not the church's production Supabase or Netlify deployment. Existing `npm test` Church Office sample-screen failure documented in v4.14 is outside this update; the targeted suites above were used.

## Quick manual check after deployment

- Sign in as a Cell Leader and confirm weekly work/photos still open; private area reports must not appear in the extras response.
- Sign in as an Area Leader, open Report, choose Earlier, and confirm the month, figures, notes and status. Test a disconnected network: Retry should appear rather than a blank report.
- Sign in as Coordinator, check monthly reports for an earlier month, and add a test cell with directions. Repeat a failed request in the same form: there should be one saved cell.
- For a returned report, check that a different Cell Leader cannot change photos; the original submitting leader can.
