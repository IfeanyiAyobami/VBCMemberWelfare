# VBC Member Care 4.23.0 — Switch account

No SQL, no new packages, no new settings. Includes everything in 4.22.0/4.22.1.

## What changed
- **One sign-in for everyone** (`src/components/RoleSignIn.tsx`). A "Signing in as" chip shows the current account type; tapping it (or "Sign in as someone else") opens **Who's signing in?** — a bottom sheet on phones, a card on larger screens — with Church Office, Cell or Area Leader, Follow Through Coordinator, Follow Through Friend and Church member. Choosing one swaps the form in place with a short slide; the address changes to that role's page (`/access`, `/home-cell/login`, `/coordinator-login`, `/friend-login`) so refresh and bookmarks still work. The last role used is remembered on the device (role only, nothing personal).
- **Switch account** in the Church Office, Cell/Area Leader, Coordinator and Friend phone menus. It signs out (with the usual warnings about unsent reports or updates) and opens the chooser with "Signed out of …".
- **Every sign-out**, phone or desktop, now lands on that chooser instead of a fixed login page.
- Member portal: its staff link is now "Switch account". Signing out of the portal stays in the portal.
- Animations are short and switch off when the phone's "Reduce motion" setting is on. The sheet traps keyboard focus and closes with Esc.

## Checks
TypeScript, production build, the full browser suite (141 checks), form-field audit, member portal browser test and all 45 suites pass.
