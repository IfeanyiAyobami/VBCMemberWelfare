# VBC Member Care v4.14.7 — Attendance register preservation

7 December 2026. Based on v4.14.3 plus the cumulative v4.14.6 patch.

## Scope
Fixes the four findings from the v4.14.6 review. The new service attendance, finance/remittance, WhatsApp automation, self-service PIN and leader history features remain queued in docs/v4.14.4/HOME_CELL_NEXT_ITERATION.md. This is not a claim that those features are finished.

## Changes
- Both the simple leader app and classic office keep members already recorded for a meeting after they transfer. The register includes their existing marks and lets an authorised editor correct them. Saving another member no longer silently drops those marks.
- The helper uses known names where available. The unchanged workspace API exposes current memberships only; otherwise a former member is labelled “Previously recorded member” plus a short identifier. No person or membership is invented or added to the directory.
- Existing register members remain correctable when their joining date was imported late. A former member who joined after the meeting cannot receive a new historical mark. Former members with a membership period covering the meeting may receive a mark. Current members retain the existing back-entry behaviour; joined_at is an onboarding timestamp, not a reliable historical effective date.
- Monthly totals explicitly count attendance records rather than implying unique people.
- Inline leader controls meet the 48px minimum target.
- API contracts, role capabilities, dependencies, environment settings and all existing migrations are unchanged. The four protected files remain unchanged.

## Deploy
1. Back up the database. Keep your local environment files.
2. Apply the cumulative PATCH over v4.14.3, v4.14.4, v4.14.5 or v4.14.6, or use the FULL package.
3. If not already applied, run supabase/039_attendance_corrections_history.sql first.
4. Run supabase/040_attendance_register_preservation.sql as one whole file. It is repeatable and keeps existing attendance and audit history.
5. Deploy the application, then verify one authorised register correction and one denied cross-cell edit with fictional test data.

Run 040 before relying on the new historical correction behaviour. No new secrets are required.

## Repository cleanup
Copying a ZIP does not delete files. Follow the v4.14.5 cleanup instructions for any tracked private source CSVs or generated files. The FULL package excludes private import folders, source CSVs and local build artifacts. Older migrations remain intact and may contain directory information; verify repository access and history separately. No repository settings or production data were changed by this release.

## Validation
Verified locally: TypeScript, production build, npm test, Home Cell database (110 checks), Home Cell PINs, separate logins, CFC, mobile Friend, greetings, review fixes and corrected directory suites all passed. The new attendance preservation suite passed 23 database checks plus the shared register helper checks. New automated coverage includes the shared editor roster, full save to PGlite, preservation of transferred members, historical date rejection, current-member back-entry, correction of existing marks, cross-cell denial, stale versions, repeated migrations and unchanged-save history noise.

Browser suite execution and mobile screenshots depend on an available Chromium runtime; do not treat earlier release notes’ 75/75 count as verification of this release. Live Supabase and Netlify are not exercised here.
