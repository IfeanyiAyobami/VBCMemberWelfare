# VBC Member Care 4.24.1 — "See all" members and the church record

No SQL, no new packages, no new settings. Needs 4.24.0.

## Fixed
- **Cell page → Members → See all** showed "No members match". It typed the cell name into the people search, which only matched names, phones and emails. It now opens People filtered to that cell (shown as "Cell: … · N" with **Show every cell** to clear). Searching by cell name also works now.

## Added
- **Church record in a member's details** (People → tap a member, or from a cell page): address, occupation, birthday, wedding anniversary, date joined the church, whether they agreed to be contacted, and any other cell they belong to — read from the Church members desk record. Plus a WhatsApp button next to Call.
- New read-only route `GET /api/home-cell/member-details?membership=<id>`: only Coordinators, Area Leaders and Church Admins (`workspaceScope().manager`), only for active memberships in cells the caller can see. Cell Leaders get 403. No consent evidence, notes or preference history is returned. Editing stays on the Church Office members desk.

## Checks
TypeScript, production build, the browser suite (including the new See all and access checks) and all 45 suites (`npm run test:all`) pass.
