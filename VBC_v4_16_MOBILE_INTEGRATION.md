# VBC Member Care v4.16.0 — mobile care integration

7 December 2026. Based on the supplied v4.15.0 FULL source.

## Install

Use FULL for a fresh source folder, or PATCH over v4.15.0. Keep your existing .env.local. Run npm ci, npm run build and your normal Git/Netlify deployment. **No new SQL, environment variables, passwords or dependencies are required.** Existing migrations, database records and API payloads stay unchanged.

This package does not deploy itself or change the church database. Earlier v4.15 setup requirements (including 041/042 if not applied) still apply; no existing migration is edited here.

## Approved design integrated

- One shared five-position floating menu with a raised purple Actions button, explicit labels and selected-state highlight.
- Friend: Today / My people / Actions / History / Help. Its action sheet includes contact recording, registration/import and account help. All existing offline outbox, retry, celebration, permission and assigned-person checks remain. History includes each assigned person's saved journey and today's local pending/sent updates. Visits and contacts returned by the existing detail API remain available on the person screen. Server response limits still apply.
- Cell and Area Leader: This week / My people or Cells / Actions / History / Help. Area overview and monthly area report stay available in Actions. Existing attendance, past-week editing, finance, visitors, photos, approvals, history/export and PIN screens remain.
- Home Cell Coordinator: Overview / Reports / Actions / Cells / People. The action sheet opens record tools or More tools & account; the existing sidebar and all management tools remain.
- Follow Through Coordinator: Today / People / Actions / Reports / More. Visitor care and new-member care have separately labelled links to the existing visitor and continuing-care screens. Advanced tools and accounts remain in More.
- CFC: Classes / People / Actions / Baptism / Help. Next-class attendance, planning, make-up classes, waiting-list enrolment, completion review, certificates and baptism remain. Embedded CFC keeps its dock within its own panel.
- Shared mobile glass cards, restrained purple accents, #000956 dark navy, clear form/select colours and visible focus. Native options have opaque light/dark surfaces. Touch targets are at least 48px in the new dock and sheets. The glass blur is limited to the small dock, with a solid fallback.

Church Office Overview files src/lib/care-runtime.js and src/app/care-office.css are unchanged. src/components/friend.css is also unchanged. The owner-approved new design authorises the bounded FriendDesk.tsx navigation/summary/history changes in this release; its data access and saving logic remain unchanged.

## Private supplied-record testing

The separate PRIVATE_TEST package contains the 14 complete entries supplied in chat: six converts, seven November IHFs and Joy Sunday. It is **not** an automatic Supabase import and creates no accounts, assignments, attendance or class credits.

1. Extract the separate test ZIP into your project, so the path is PRIVATE_TEST/care-journey.html.
2. Run npm run dev.
3. Open http://localhost:3000/design-preview.
4. Choose Supplied church records. Choose Follow Through Friend, then a named assigned Friend to test the appropriate list. Reset demo restores the original test records. Changes are in memory and reset on refresh.

The November entries retain their IHF source classification; missing official joining dates remain unconfirmed. Converts are not automatically marked as officially joined. The shared phone number stays attached to two separate people. Missing fields are unconfirmed, not fabricated. The incomplete Amadi entry is omitted. Joy's truncated remarks are explicitly flagged. The supplied converts date is preserved as supplied, not inferred from the event name.

The /design-preview handler returns 404 in production, even if a test file is accidentally present. Its development response disables outgoing connections and form submissions. PRIVATE_TEST is Git-ignored and excluded from FULL/PATCH. Never move that HTML into public/. The public/design-preview folder contains only generic styling, fonts and the church crest.

The local preview reproduces the approved design concept; real signed-in dashboards use the app's existing API/database. Test records are deliberately not silently mixed into live member lists.

## Boundaries

This is a UI integration. It does not introduce a new Visitation login/permission model, change any role's capabilities, provision counsellors, send automated WhatsApp messages, or implement the broader queued Home Cell service/finance requirements. Existing API permissions continue to govern all signed-in dashboards. The local preview's role picker is not production account switching.

## Verification

Starting source: Home Cell database 110 checks, Home Cell PIN suite, CFC suite and Friend dashboard suites passed.

After integration:
- TypeScript check and Next.js 16.4.5 production build pass using fixture Supabase configuration.
- npm test, member validation (33), greetings (11), Home Cell database (110), Home Cell PIN suite, CFC database/routes/UI, Friend dashboard/registration/shell/celebration guards pass.
- Attendance preservation: 23 database checks plus register helper checks pass.
- PIN self-service: 28 checks pass. Existing join/Home Cell/CFC suite: 18 checks pass.
- New test:mobile-leader-navigation renders Cell, Area and dual leader views, checks five menu positions, and opens the existing sent-report history, Area overview and monthly report forms.
- New test:mobile-dock covers five menu positions, active destination, history navigation, opening/closing actions, action execution, CSS parsing and production exclusion of test data.
- Existing rendered tests were adapted to import the real shared component and expect the newly approved navigation. Their assignment isolation, attendance, completion/certificate/baptism and account tests remain.

**Browser limitation:** the full Playwright suite was attempted, but /usr/bin/chromium points to /usr/lib/chromium/chromium, which is absent. No browser pass count or new mobile screenshots are claimed for this integration. Run the updated suite on a machine with Chromium before deploying: build with NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399 and the fixture publishable key, then CARE_AUTH_MOCK_PORT=54399 node tests/home-cell-browser.mjs. Hosted Supabase, Netlify and delivery providers were not exercised.
