# VBC Member Care 4.26.3 — search members when adding a leader (run migration 064)

Reported 31 Dec 2026 (phone screenshot): Leaders & access → Add a leader → **Select from Church Members** →
Search directory answered "This action needs an authorised account. Ask Church Office to review this link."

Cause: the app treats an active Church Office administrator as a Church Admin in Home Cell Office, but the database
search (`vbc_reconcile`, migration 060) only accepted people with a Home Cell Coordinator or Church Admin role row.

- **Run `supabase/064_admin_home_member_search.sql`** in Supabase (safe to re-run). The Home Cell lane of
  `vbc_reconcile` also accepts an active Church Office administrator. Nothing else changes: Home Cell can still only
  find, view and link eligible leaders; the full roster, holds and replacing links stay in Church Office with MFA.
- The same search box now also looks in the **Home Cell directory** (`/api/home-cell/people`: every member record,
  including Home Cell members who are not official members yet, and guests). Picking one of those only fills the
  name, phone and email; it does not link the account to a member profile. If the Church Members search is refused,
  the Home Cell directory results still show.
- Tests: `tests/admin-home-search-064.mjs` (real database: refused before 064, allowed after, MFA roster and
  non-Home Cell staff unchanged); the browser suite searches "akarah" with Church Members refused and fills the form
  from the Home Cell directory.

Needs 4.26.2.
