# VBC Member Care v4.14.4 — Home Cell account theme fix

7 December 2026. Based on the supplied `VBC_v4_14_3_One_Layout_New_Design (1).zip`.

## Install

Copy this source over the v4.14.3 project, preserving your real `.env.local`. Run `npm ci`, build and push through your normal Git/Netlify workflow. There is **no new SQL, dependency, environment variable or password reset** for this update. Existing migrations and API contracts are unchanged.

The smaller PATCH ZIP contains only the changed files and can be copied over the v4.14.3 project using its existing directory structure. The FULL ZIP contains the whole source project.

## What changed

- The Coordinator app now provides the existing Home Cell tokens used by embedded leadership accounts, contacts and history. Previously those tools could fall back to unrelated Church Office colours or unstyled/transparent surfaces.
- Account dialogs own their foreground, surface, muted text, controls and native colour scheme. This also applies to dialogs in the browser's top layer.
- Sticky dialog headers/footers share the dialog surface, including in the Coordinator app.
- Warning panels, status badges, success/error icons, selected steps and primary/secondary/destructive actions have explicit light/dark colour pairs.
- Inputs, selects, placeholders, focus outlines and disabled controls remain legible. Password action buttons and dialog close buttons have at least 48px targets. Password-field controls wrap on narrow layouts.
- The dark Coordinator canvas uses the requested `#000956` navy.
- Password setup at `/home-cell/activate` reads the existing `hco-reference-theme` preference and defaults to light, instead of always using the legacy dark login skin. Password requirements and activation/security logic are unchanged.
- A browser regression helper now checks password dialogs in the Coordinator and classic layouts against an opposite Church Office theme. It checks normal text contrast, 48px controls and phone overflow without changing any credentials.

## Verification

Passed in this environment:

- `npm ci`
- Production build using local fixture Supabase configuration on Next.js 16.4.5
- `npx tsc --noEmit`
- CSS parsing with the already-installed css-tree package
- Home Cell database: 110 checks
- `test:home-cell-pins`
- `test:cfc`
- `test:mobile-friend`
- `test:members`: 33 validation checks
- `test:greetings`: 11 database checks
- `test:home-cell:accounts`: 13 account checks plus 11 identity/conflict checks
- `test:home-cell:review-fixes`: 51 database checks plus route/month-loader checks
- `test:home-cell:corrected-directory`: 29 checks

Manual browser verification used the actual built app against local fake services and fictional accounts:

- Opened the classic leadership management, Security & access, and password replacement dialogs in dark and light modes.
- Opened Coordinator → Leaders & access → Security & access → password replacement in light and dark modes.
- Confirmed the embedded Coordinator dialog receives Home Cell tokens and has matching header/dialog backgrounds and the correct native colour scheme.
- In the classic dark replacement dialog, sampled normal text contrast ranged from 8.14:1 to 16.52:1. The checked buttons were 48px tall.
- No actual passwords were generated, reset or changed during this manual theme check.

### Verification limits

The **full automated browser suite did not run**. The system Chromium wrapper points to a missing binary; `playwright install chromium` failed because the browser download was unavailable. Consequently the newly added automated 390px account-theme checks are included but **not claimed as passing**. Manual browser checking was desktop-sized; phone behaviour remains for the automated suite or the deployment smoke test.

The production Supabase database, live Netlify deployment, real leader accounts and live password setup/recovery links were not exercised. No deployment or hosted database changes were performed.

## Before pushing

On a machine with working Chromium, run:

```sh
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_fixture_0123456789 NEXT_TELEMETRY_DISABLED=1 npm run build
CARE_AUTH_MOCK_PORT=54399 node tests/home-cell-browser.mjs
```

Use `HCO_CHROMIUM_PATH` only if pointing at a working installed browser. On Windows, set these environment variables using PowerShell syntax before running the commands.

Then check Manage → Security & access, PIN/password dialogs and password setup in both themes at 390px. Check that changing the Home Cell theme does not affect the Church Office Overview or Friend dashboard.

## Scope

This release fixes appearance only. It does **not** implement the newly discussed multi-service attendance, balance alerts, remittance, self-service PIN changes or automated assignment WhatsApp messages. Those requirements are retained in `docs/v4.14.4/HOME_CELL_NEXT_ITERATION.md`.

Protected Overview/Friend source files and every SQL migration remain byte-for-byte identical to the uploaded v4.14.3 source. Role permissions, CFC capabilities and authentication contracts remain unchanged.
