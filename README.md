**Latest: v4.18.1 — review fixes.** Read [VBC_v4_18_1_REVIEW_FIXES.md](VBC_v4_18_1_REVIEW_FIXES.md). Apply migration `050` after `049`. Existing login details and approved screen designs stay unchanged.

**Latest: v4.17.0 — completion release (joining queue, convert care, teams, church services, attendance sheets, balances, leader messages, reviewed import).** Read [VBC_v4_17_0_COMPLETION.md](VBC_v4_17_0_COMPLETION.md) and run `docs/v4.17/PREFLIGHT.sql`, then migrations 043–049 in order. Requirement status: [docs/v4.17/REQUIREMENT_MATRIX.md](docs/v4.17/REQUIREMENT_MATRIX.md).

**Latest: v4.16.0 mobile integration.** See [release and installation notes](VBC_v4_16_MOBILE_INTEGRATION.md). No new SQL or environment settings.

**Latest: v4.15.0 — leader tools (past weeks, report history, self-service PIN, joining → Home Cell + CFC).** Read [VBC_v4_15_0_LEADER_TOOLS.md](VBC_v4_15_0_LEADER_TOOLS.md) before deploying; migrations 041 and 042 and Supabase email settings are required.

Latest update: [v4.14.6 — leader screen fixes](VBC_v4_14_6_LEADER_SCREEN_FIXES.md), no SQL. Previous: [v4.14.5 — fixes](VBC_v4_14_5_FIXES.md): run migration `039` (whole file, before or after deploying). Previous: [v4.14.4 — Home Cell account themes](VBC_v4_14_4_ACCOUNT_THEME_FIX.md).

# VBC Member Care v4.14.2

See [corrected directory setup](VBC_v4_14_2_CORRECTED_DIRECTORY.md). Apply migration 038 after 037. The source CSV and entries needing confirmation are in `docs/v4.14.2/`. Login details stay unchanged.

# VBC Member Care v4.14.1

See [review fixes and deployment steps](VBC_v4_14_1_REVIEW_FIXES.md). Apply migration 037 after 036 before deploying. Run `npm ci` to install the patched Next.js version.

# VBC Member Care v4.13

See [v4.13 setup and verification](VBC_v4_13_SEPARATE_LOGINS_AND_GLOBAL_COORDINATOR.md). Apply migrations 034 and 035, in order, after 033 and before deploying.

# VBC Member Care v4.12

See the [v4.12 release notes and setup](VBC_v4_12_SIMPLE_LEADER_SCREENS.md) and [mobile visual comparisons](docs/v4.12/qa/index.html). Apply `supabase/033_leader_app.sql` after migration 032 and before deploying.

Previous release: [v4.11 CFC setup and workflows](VBC_v4_11_CFC_TEAM_AND_BAPTISM.md).

## v4.10 — CFC leader dashboard

One CFC leader, created by the Follow Through coordinator. The CFC leader manages cohorts and participants. See [setup and guide](VBC_v4_10_CFC_LEADER_DASHBOARD.md). Requires migration 031 and CFC_PIN_SECRET.

## v4.9 — Home Cell leader PIN login

See [VBC_v4_9_HOME_CELL_LEADER_PINS.md](VBC_v4_9_HOME_CELL_LEADER_PINS.md). Apply migration 030 and configure HOME_CELL_PIN_SECRET before switching leaders to PIN login.

## v4.8.1 — Login and account switching

See [VBC_v4_8_1_LOGIN_AND_ACCOUNT_SWITCHING.md](VBC_v4_8_1_LOGIN_AND_ACCOUNT_SWITCHING.md).

# Current release: v4.8

See VBC_v4_8_FRIEND_DASHBOARD_ONLY.md. Friend accounts now remain in their dedicated dashboard.

# Current release: v4.7.1

See VBC_v4_7_1_VERIFIED.md for verified integrations and setup.

# Current release: v4.7

See VBC_v4_7_LEADER_AND_FRIEND.md (no SQL; copy over v4.6 and deploy).

# Current release: v4.6

See VBC_v4_6_MOBILE_DASHBOARDS.md for mobile dashboard changes and setup.

# Current release: v4.5.2

See VBC_v4_5_2_SETUP.md for the Home Cell Friend account correction.

# Current release: v4.5.1

Read **VBC_v4_5_1_SETUP.md** first for the new assignment migration and dual-role login details.

# Current release: v4.5

See **VBC_v4_5_SETUP.md** for migrations 027–028, Friend PIN configuration, restricted Coordinator access and shared guest/celebration records. Older release notes below describe their respective versions.

# VBC Member Care v4.4

Start with [VBC_v4_4_MEMBER_CARE.md](VBC_v4_4_MEMBER_CARE.md): run `supabase/026_celebration_greetings.sql`, then deploy. Friend mode (v4.3) is described in [VBC_v4_3_FRIEND_MODE.md](VBC_v4_3_FRIEND_MODE.md).

---

# VBC Member Care v4.1

Start with [VBC_v4_1_SETUP.md](VBC_v4_1_SETUP.md). This release adds Follow Through registers, Friend registration and CSV import, persistent programmes, flyer uploads and recurring weekly services. Run migrations 022–024 before deploying. The illustrated staff manual is in `docs/`.

The notes below describe earlier releases. The v4.1 guide takes precedence for the changed features.

# Current release: v4.4 Member Care refresh + celebration greetings

Read [VBC_v4_4_MEMBER_CARE.md](VBC_v4_4_MEMBER_CARE.md). Run supabase/026_celebration_greetings.sql, then deploy.

# Earlier release notes below

Start with [VBC_v4.0.1_FIXES.md](VBC_v4.0.1_FIXES.md). Your v4.0 design is preserved. Apply **021 after 020** before deploying this source. Fixes stale command-search results, paused outreach shortcuts, dashboard queue filters and the pinned phone action bar. No new environment variables or production dependencies.

# Current release: v4.4 Member Care refresh + celebration greetings

Read [VBC_v4_4_MEMBER_CARE.md](VBC_v4_4_MEMBER_CARE.md). Run supabase/026_celebration_greetings.sql, then deploy.

# Earlier release notes below

Read [VBC_v4.0_UI_REFRESH.md](VBC_v4.0_UI_REFRESH.md). No SQL. Deploy this source over v3.9.

# Previous release: v3.9 WhatsApp invitations

Read [VBC_v3.9_WHATSAPP_SETUP.md](VBC_v3.9_WHATSAPP_SETUP.md). Apply **020 after 019**, then deploy this source. Open a person's Follow-ups profile → **WhatsApp invitations**. Staff-assisted sending works without Meta credentials. Official API sending requires production Meta configuration, explicit WhatsApp permission and an approved image template; it is disabled by default. Your supplied Sunday flyer appears first. Existing Member Care/Home Cell/WordPress flows are preserved.

# Current release: v4.4 Member Care refresh + celebration greetings

Read [VBC_v4_4_MEMBER_CARE.md](VBC_v4_4_MEMBER_CARE.md). Run supabase/026_celebration_greetings.sql, then deploy.

# Earlier release notes below

Start with [VBC_v3.8_SETUP.md](VBC_v3.8_SETUP.md). Apply **018 then 019** after your existing 017, then deploy this source. One previous VBC visit permits explicit joining; registration alone does not. Includes direct staff registration, visitor purpose/state, ministry history, existing Home Cell links and Excel/CSV reporting. Validation is in [VBC_v3.8_VALIDATION.md](VBC_v3.8_VALIDATION.md).

Earlier release notes below are historical; the v3.8 guide supersedes their eligibility rules.

# Latest correction: v3.7.1 Custom dark palette

Dark canvas/sidebar: **#000956**; cards: **#0f0f59**; text: **#f5f5ff**; muted text: **#b9b9db**; borders: **#303077**. Reuses migration 017; no additional SQL is required for this colour correction.

# Latest update: v3.7 Visitor Journey + leadership dialog fix

Start with [VBC_Visitor_Journey_v3.7_SETUP.md](VBC_Visitor_Journey_v3.7_SETUP.md). Apply the additive migration **017** and deploy this version together. Follow-ups now opens the connected visitor-to-membership journey, including CFC, continuing care, retained guest history and light/dark mode. The Home Cell reassignment dialog contrast and scrolling are corrected in both independent themes.

# Latest update: v3.6 Leadership accounts

Read HOME_CELL_V3_6_LEADERSHIP_ACCOUNTS.md. Apply the new additive SQL 016 for replacement passwords. Keep your working Netlify variables and local environment.

# Latest fix: v3.5.1 Netlify public origin

Read HOME_CELL_V3_5_1_NETLIFY_ORIGIN.md before deploying this fix.

# Latest update: Home Cell v3.5 hardening

Read [HOME_CELL_V3_5_HARDENING.md](HOME_CELL_V3_5_HARDENING.md). Apply additive SQL 015 before using Home Cell login/recovery in this version. Next.js is pinned to 16.4.1. Keep your existing server environment values.

Latest update: [Home Cell v3.4 member onboarding and transfers](HOME_CELL_V3_4_MEMBER_ONBOARDING.md). Apply migration 014.

Latest update: [Home Cell v3.3 phone login](HOME_CELL_V3_3_PHONE_LOGIN.md). Apply migration 013; SMS-provider setup is no longer needed.

Latest update: see [Home Cell v3.2 setup](HOME_CELL_V3_2_SETUP.md) for email/phone login, temporary passwords and migration 012.

> Latest fixes: read **HOME_CELL_ACCOUNT_FORM_FIX.md** for existing-account leader creation, full date filters, retained form details, and starting a fellowship from Visitors. No additional SQL is required.

> Latest visual update: see **HOME_CELL_STYLE_UPDATE.md** for the #000956 navy palette and uploaded photo placements. No additional SQL is required after your successful migration 011.

> Home Cell dashboard/workflow release: start with **HOME_CELL_STAGE3.md**. Run only migration **011** after your already-applied 009/010. Validation is recorded in **HOME_CELL_VALIDATION.md**.

# Vine Branch Member Care — Gateway v1.1.3 integration, v0.6.1

A runnable Next.js frontend of the reviewed Vine Branch Church visitor and member care experience. It uses the church’s navy/red palette, locally bundled Anton/Poppins typography, and the original email artwork from the prototype.

**Staff sign-in, Members and Guest submissions use Supabase.** Members and UUID profiles save details, permissions with history/evidence, notes and reversible archive/restore changes. Guest cards have a saved queue, original form fields, independent choices and staff decisions to create a visitor, link a matching profile or reject with a reason. Other modules retain fictional review data. No care email or SMS is sent.

Start with **[GATEWAY_SETUP.md](GATEWAY_SETUP.md)**. This update accepts the working First-Timer Gateway v1.1.3's exact 24-field payload, Bearer token and Idempotency-Key at **POST `/api/integrations/wordpress/first-timers`**. It saves to the existing guest queue and acknowledges safe retries. It does not replace Elementor, change Sheets/Gmail, or rebuild completed dashboard features.

Extract the uniquely named **VBCMemberWelfare_Gateway_Integration_v0.6.1** folder, copy your working `.env.local`, check the existing database, and run additive SQL 005 if missing, then SQL 006. The guide covers server environment variables, Netlify preparation, an operator test and safe backfill. The optional admin-only requeue helper uses your installed Gateway's Member Care hook. No credentials, hosted deployment or church records are included.

The old v0.6.0 HMAC bridge files are retained as legacy reference, disabled by default. Do not install that plugin or replace the working form for this integration. Staff APIs and permissions remain protected.

Development and builds use **Webpack**, retaining the workaround introduced in v0.3.1 for the reported Turbopack internal task error. Authentication and staff checks remain enabled.

## Dark and light modes — v0.2.0

The entire dashboard now starts in dark mode, using the supplied VBC Sermons screenshot as its colour reference. Use the sun/moon button in the top bar to switch themes. It shows “Light mode” or “Dark mode” on desktop and an icon on mobile, with an accessible label in both layouts.

| Area | Dark theme colour |
| --- | --- |
| Page background | `#000956` |
| Cards | `#0F0F59` |
| Sidebar | `#000956` |
| Headings | `#F5F5FF` |
| Secondary text | `#B9B9DB` |
| Main controls | `#E51B25` red, adjusted for readable white labels |

The display preference is saved under `vbc-care-theme` in this browser. It survives reloads and synchronises across tabs of the same app. If browser storage is unavailable, the switch still works for the current page. Only the theme setting is stored; fictional member records are not saved. Theme changes preserve the current screen, visitor step, draft messages and unsaved form inputs.

The dark styling covers navigation, forms, tables, calendars, dialogs, import screens, automations, delivery reports, settings, email editing tools and the visitor welcome journey. The email messages inside their previews retain the original designed colours so the editor continues to show the intended message layout.

## Run locally

Use Node.js 22.14 or newer and npm.

```sh
npm ci
npm run dev
```

Open `http://localhost:3000`. To review a production build:

```sh
npm run build
npm start
```

The Next.js app requires `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `.env.local`. Missing or invalid configuration shows setup guidance and never opens the dashboard. Use the separate offline HTML below for review without an account.

## Single HTML review

Open **`preview.html`** directly in a browser. CSS, JavaScript, typography and graphics are embedded in that file. It works without installing Node.js. Navigation uses hash URLs when opened as a local file.

After editing source files, regenerate it with `npm run preview:html`. The HTML file is an offline review artifact, not an Elementor integration or a production data collection form. Its sign-in and member records remain clearly labelled simulations; real Supabase authentication and member storage run only in the Next.js app.

## What is included

| Screen | URL | Review interactions |
| --- | --- | --- |
| Care overview | `/overview` or `/` | Milestones, visitors, invitations, delivery queue |
| Saved members | `/members` | Database list/search/status/archive filters, pagination, add/edit, empty/error states |
| Saved member profile | `/profile/<uuid>` | Saved contact/milestones, preferences with evidence/history, care notes, archive/restore |
| Sample member profile | `/profile/m1` | Fictional contact details, consent, notes and history review |
| CSV import | `/import` | Upload/sample, mapping, invalid rows, duplicate review |
| Celebrations | `/celebrations` | Birthday/anniversary calendar and greeting previews |
| Programmes | `/programmes` | Create/edit a programme and start an invitation |
| Campaigns | `/campaigns`, `/compose` | Four-step composer, audience, channel, cost, schedule |
| Monthly newsletters | `/newsletters` | Illustrated stories, event schedule, independent issues, quota review |
| Templates | `/templates` | Birthday, anniversary and programme email/SMS editors |
| Automations | `/automations` | Pause/resume, channel, timing, leap-day settings |
| Delivery reports | `/delivery` | Filter, detail, failure, simulated retry |
| Settings | `/settings` | Sender identity, timezone, SMS planning limit |
| Provider setup | `/settings/providers` | Connection placeholders and production requirements |
| Team roles | `/settings/team` | Role descriptions and invitation preview |
| Staff access | `/access`, `/access/recover` | Real email/password login, staff check and recovery help |
| First-time visitor | `/join` | Four steps, field validation, preferences, welcome confirmation |
| Member preferences | `/preferences/m1` | Channels, topics and unsubscribe confirmation |
| Cost planner | `/budget` | Illustrative service/SMS scenarios |
| Review guide | `/guide` | Complete review sequence and design references |

Email previews include desktop/mobile modes, image upload or HTTPS image URLs, alt text, images-off review, editable headlines, personalisation and full-screen preview. Graphics apply to email; SMS remains text only. Cost and quota examples are planning snapshots, not billing or live provider limits.

## Start the review here

1. Open `/join`, select “Try fictional visitor”, and complete all four steps. Try submitting an empty step to review validation. Check the welcome screen and open the new record.
2. In `/members`, add a separate fictional test member and follow MEMBER_SETUP.md to verify persistence. The visitor preview above remains separate until guest intake is connected. Its linked sample profile still allows preview notes/preferences.
3. Open `/templates`. Edit the birthday message and artwork. Switch to mobile and images-off views, then inspect the anniversary and programme templates.
4. Create a programme and a campaign. Check audience eligibility, personalisation, SMS segments and the schedule confirmation.
5. Edit a monthly newsletter. Change a story and event selection, then review the simulated batch schedule.
6. Pause an automation, inspect a failed delivery and try an unsubscribe. Refresh to restore all sample data.

## Code structure

```text
src/app/                     Next.js App Router, layout, CSS, 404 and robots
src/components/CareApp.tsx   React mount and cleanup boundary
src/components/MemberDesk.tsx Native React saved directory and member editor
src/components/MemberCarePanels.tsx Preferences/history, notes and archive dialogs
src/lib/members/              Shared validation, mapping and guarded data access
src/app/api/members/          Guarded member details, consent/history, notes and archive endpoints
src/lib/routes.ts           Allowed deep-link routes
src/lib/care-runtime.js      Reviewed UI rendering and interaction handlers
src/lib/demo-state.js        Fictional records and initial settings
src/lib/shell-markup.js      Navigation and shared page shell
src/lib/theme.js             Pre-paint preference, theme toggle and cleanup
src/app/themes.css           Complete light/dark theme styling
public/assets/              Local church fonts, logo and review artwork
tests/                      Workflow, validation and email editor checks
tools/build-preview.mjs     Self-contained HTML export
supabase/004_care_controls.sql Additive guarded consent/note functions
supabase/005_guest_review.sql Guest intake/review transactions
wordpress/vbc-care-bridge.zip Legacy HMAC bridge (do not install for Gateway v1.1.3)
wordpress/vbc-care-bridge/elementor-guest-form.html Complete Elementor HTML/CSS/JS
GATEWAY_SETUP.md            Working Gateway integration and safe backfill
supabase/006_wordpress_gateway.sql Transactional Gateway receipt
wordpress/vbc-member-care-requeue.zip Optional admin-only Member Care retry helper
tools/test-gateway.mjs      Explicit deployed receiver check with fictional data
GUEST_SETUP.md              Existing guest review workflow
CARE_SETUP.md               Installation and complete care-controls review
netlify.toml                Future Netlify build configuration
preview.html                Single-file review option
```

The App Router and React lifecycle host the existing reviewed UI renderer. Most screens currently use HTML render functions and delegated events in `care-runtime.js`, rather than individual React components. This preserves the working interactions for this first frontend phase. Event listeners are removed on unmount, including development Strict Mode remounts. Demo state is created fresh on each mount.

Normal browser history and direct page URLs work in the Next.js app. Saved member changes persist in Supabase and UUID profiles work across refreshes and signed-in tabs. The other preview workflows still keep records in memory; reloading resets those samples. The browser display preference is saved separately.

## Check the build

```sh
npm run test
npm run typecheck
npm run build
```

The automated workflow checks cover all principal routes, required-field errors, duplicate contacts, channel/topic permissions, guest progression and welcome, imports, invitation scheduling, newsletter batches, unsafe image/link inputs and email preview modes. See `docs/VALIDATION.md` for the delivered build’s browser checks.

## Deployment and privacy

No deployment or live church website edit is part of this package. All Next.js dashboard pages now require verified Supabase Auth and active staff membership. Review URLs such as `/join` and `/preferences/m1` are staff-only in this phase. Static artwork and JavaScript are ordinary app assets. `netlify.toml` prepares the build for later approved deployment; it does not configure platform-level private access. Robots/noindex metadata does not provide access control.

Before any hosted review, configure and verify actual deployment access protection. Agree the hosting destination and access with the owner before publishing. No public deployment is authorised by this handover.

## Later backend phase

Staff authentication, member details, preferences/history, care notes, archive/restore, guest review and the secure WordPress receiver are implemented in this package. Follow GATEWAY_SETUP.md to connect the already-working WordPress Gateway. Elementor needs no replacement. Next implement saved content editors, protected preference links and provider workers with delivery callbacks and account-wide quotas. Permanent deletion/erasure needs its own implementation.

Provider keys stay on the server. Scheduled sends in preview screens do not create real jobs. Production emails will require public hosted assets and testing in actual email clients; dashboard previews alone do not establish inbox compatibility.
