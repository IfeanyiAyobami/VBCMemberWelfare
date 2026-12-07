# VBC Member Care v4.14.2 — Corrected Home Cell directory

Based on v4.14.1, using the supplied CORRECTED HOME CELL (1).docx.

## Apply the update

1. Keep your normal database backup.
2. Copy this source into your project. Keep your existing .env.local file.
3. In Supabase SQL Editor, run `supabase/038_corrected_home_cell_directory.sql` after migration 037. The original 012 directory must already exist. Run this once; later reruns are harmless and preserve subsequent edits.
4. Read the resulting `summary`. Any `warnings` identify local edits retained for review.
5. Run `npm ci`, build, and deploy through your usual Git/Netlify workflow.

Deploying JavaScript alone does not import these records; the SQL step changes the saved directory. No live database or deployment was touched while preparing the update.

## Changes

The document contains 66 cells in 11 existing groups. Ososami is added under the document's Alakia Zone grouping, with its supplied address and contact details. Ibadan Central Hospital Homecell is retained because omission does not confirm closure or a rename. The original seeded database therefore contains 67 retained cells after import.

Felele uses the explicitly revised address after the document's Edit marker. The full original wording remains in the source CSV. Area Leader details are carried through each document table group, filling the previously empty Awotan and Ajibose entries.

Existing cell IDs, memberships, financial records, meeting reports, leadership assignments, login identifiers, passwords and PINs are preserved. Directory contacts are editable through the existing app; the existing global Coordinator editing guard now agrees with the church-wide scope established in migration 034. Area Leaders remain restricted to their own area and Cell Leaders cannot edit the directory.

Blank document values do not erase saved information. Conflicting local edits remain in place and are listed in the import summary. No cell is deleted, moved, reactivated or renamed by guessing. Missing or ambiguous expected matches abort and roll back the import. Subsequent edits are preserved when 038 is rerun.

Read `docs/v4.14.2/DIRECTORY_REVIEW.md` for incomplete phone numbers, the Ososami grouping and other items needing church confirmation. See `PRIVATE_IMPORT/CORRECTED_HOME_CELL_SOURCE.csv` (moved out of the repository in v4.14.5 because it holds leaders' phone numbers and addresses) for the extracted document data. No missing phone digits were invented.

## Verification

- Corrected-directory database suite: 29 checks passed, covering matches, new cell, omitted-cell retention, explicit address edit, preserved IDs/history/credentials, blank-field safety, local-edit conflicts, repeat application, audit history, global Coordinator editing, Area Leader scope, suspension, permissions and all-or-nothing rollback on missing/ambiguous matches.
- Browser suite: 70 checks passed.
- Existing Home Cell database: 110 checks passed.
- Existing Home Cell PIN, CFC, mobile Friend, member validation and greetings suites passed.
- TypeScript and production build passed on Next.js 16.4.5.
- Existing SQL migrations and approved source files were left unchanged; only migration 038, the new regression test, documentation, release metadata and CI registration were added/updated.

Tests use local fixtures and PGlite; production Supabase was not queried. The retained cell history and credentials are validated structurally with fixtures, not asserted against a live database export.
