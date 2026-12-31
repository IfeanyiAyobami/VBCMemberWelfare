# VBC Member Care 4.26.2 — Area Leaders: PIN only, no replacement password

Reported 31 Dec 2026: Area Leaders were still being given a long password.

Cause: 4.26.0 gave **new** Area Leaders a PIN, but an existing Area Leader's Leaders & access → Security tab still
showed **Generate replacement password** next to the PIN button (the hide rule only covered Cell Leaders), and
`/api/home-cell/leaders/password` still accepted Area Leaders.

- `LeadershipAccounts.tsx`: Cell and Area Leaders without a Coordinator or Church Admin role see only
  **Generate / reset 4-digit PIN**. The PIN opens the Sign-in ready sheet with their name, role and phone.
- `/api/home-cell/leaders/password`: refuses an Area Leader who holds no staff role ("Area Leaders use a 4-digit
  PIN"). People who are also a Coordinator or Church Admin keep their password.
- Existing Area Leaders who were given a password: open them → Security & access → Generate / reset 4-digit PIN →
  Send sign-in on WhatsApp. The PIN replaces the password for Home Cell sign-in.
- Tests: the browser suite checks an Area Leader's Security tab has no password button; the password hand-over
  test now uses a Coordinator; `tests/performance.mjs` checks the server rule.

No migration. Needs 4.26.1.
