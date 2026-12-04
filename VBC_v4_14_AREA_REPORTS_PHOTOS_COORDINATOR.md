# VBC Member Care v4.14

Built from v4.13. Covers the review points from Pastor Abimbola (22 November 2026):

1. Descriptive home cell addresses.
2. An overview for Area Leaders of everything happening in their cells.
3. Pictures.
4. Area Leaders report to the Coordinator, the way Cell Leaders report to Area Leaders.

It also adds the redesigned Coordinator office and WhatsApp sharing for announcements and reminders.

## Leadership chain (unchanged, now enforced end to end)

Coordinator → Area Leaders → Cell Leaders.

- Cell Leaders send a weekly report. Their Area Leader approves it or sends it back. The Coordinator can open any cell report and send it back.
- Area Leaders send one report a month to the Coordinator. Its numbers fill in from the cell reports; the Area Leader adds good news, concerns, prayer points and people who need a pastor's visit.
- The Coordinator (or a Church Admin) approves the monthly report or sends it back with a note.
- Nobody approves their own work: a Coordinator who also leads an area cannot approve that area's report (a Church Admin does), and the existing rule that nobody approves their own cell report stays.

## Apply before deployment

1. Back up the database.
2. Run `supabase/036_area_reports_photos_directions.sql` after 035. It is safe to run twice.
   - Adds `landmark` and `map_url` to home cells.
   - Adds `hco_meeting_photos` and creates the **private** storage bucket `hco-meeting-photos` (2 MB per file, JPG/PNG/WebP).
   - Adds `hco_area_reports` and three server-only functions: `hco_area_report_write`, `hco_cell_directions_write`, `hco_meeting_photo_write`. Every change is written to the activity history (`hco_audit`).
3. In Supabase → Storage, confirm the `hco-meeting-photos` bucket exists and is **not public**. If your project manages buckets separately, create it with those settings.
4. Deploy this source. **No new environment variables or npm packages.** Keep `HOME_CELL_PIN_SECRET` unchanged.

Until 036 is applied, the app keeps working; the new parts (photos, directions, monthly reports) simply stay hidden.

## What each person sees

**Cell Leader (phone):**

- The latest announcement from the Coordinator at the top of This week.
- A new optional **Photos** item: up to 3 per meeting. The phone shrinks each photo (about 1280 px, JPEG) before sending, to save data. Photos lock once the report is sent, like the rest of the report.
- A **Where we meet** card: the street address, plain directions, and a Directions button that opens Google Maps.

**Area Leader (phone):** new tabs.

- **Overview:** this month so far (meetings held, people each meeting, visitors, offering), each cell's attendance compared with last month, cells needing attention with a WhatsApp Message button, people to check on, and photos from their cells.
- **Report:** the monthly report for last month. Save for later or Send. It shows Sent, Approved, or Sent back with the Coordinator's note. Earlier and Later move between months.
- **This week:** a "Remind cells that haven't sent" card (WhatsApp, message pre-written), and the latest announcement with "Share with my Cell Leaders".
- **Cells:** each cell has an edit button for street address, directions and a Google Maps link. Only Google Maps links are accepted.

**Coordinator and Church Admin (computer or phone):** `/home-cell` now opens the redesigned office.

- **Overview:** headline numbers, people at home cells for the last 8 weeks, the latest announcement with Share on WhatsApp, last month's area reports, leaders to watch ("Ask [Area Leader]" on WhatsApp for cells that haven't sent), this week's reports gauge, a countdown to the area report deadline with WhatsApp reminders to Area Leaders, area cards, and the latest photos.
- **Reports:**
  - Weekly cell reports: by week and area, open any report (attendance, money, visitors, notes, photos, revision history). Send back, or approve where the existing rules allow. Export CSV.
  - Monthly area reports: approve or send back.
- **Home cells:** search by street or landmark, filter by area, add or edit cells including meeting day and time and directions, and the existing Cell Leader contacts panel.
- **People:**
  - Members: search, "missed 2 meetings", add, assign or import from CSV. This uses the existing onboarding tool.
  - Visitors and Follow Through: Church Admins can change the status; Coordinators see it read-only, as before.
  - Moves between cells: the existing transfer inbox.
- **Money:** this week, this month or last month; filter by area; totals, transactions (cancelled entries shown crossed out) and income by area. Recording and cancelling stay with Cell Leaders and Church Admins, as before.
- **Leaders & access:** the existing Leadership Accounts screen, unchanged.
- **Announcements:** post to all leaders or one area, then share on WhatsApp in one tap.
- **Photos, Activity history, Settings.** Settings links to **Open the classic office**.
- Search box for cells, leaders and members; a "+ New" menu; light and dark mode; bottom tabs on phones.

The classic office remains available at `/home-cell?full=1` and on every `/home-cell/<section>` page. Leader-only accounts still get the simple leader app.

## WhatsApp sharing

Buttons open WhatsApp with the message already written (`wa.me` links). This is free and needs no setup. The person picks the group or presses Send. The app cannot confirm that a message was actually sent. Automatic reminders (SMS or the official WhatsApp API) are not part of this release.

## Motion

Only CSS motion is used: cards fading up, chart bars growing, the gauge filling, numbers counting up. It is switched off for people who choose reduced motion on their phone. No animation libraries were added, so slower Android phones aren't affected.

## Verification (local, 22 November 2026)

- New database suite `tests/home-cell-area-reports-database.mjs`: 38 checks passed, covering:
  - migration reruns;
  - who may write, send, approve and send back;
  - stale versions;
  - future months;
  - note validation;
  - suspended accounts;
  - the Coordinator-leads-the-area rule;
  - directions permissions and Google-Maps-only links;
  - the photo limit, path ownership and locking;
  - server-only access.
- Home Cell database: 110 passed. Separate logins database: 34 passed. PIN, separate-login route, accounts, onboarding, members, greetings, mobile Friend, Friend dashboard and reliability suites passed.
- Browser suite: 68 passed (65 existing plus 3 new). The new checks cover:
  - Cell Leader: announcement, directions and photo upload.
  - Area Leader: WhatsApp share and reminders, Overview, sending the monthly report, editing directions.
  - Coordinator: dashboard, approving a monthly report, announcement plus WhatsApp share, directions, every section, phone layout, and that the classic office is still reachable.
  - Older tests that expect the classic layout now open `/home-cell?full=1`.
- The QA screenshots also checked tap targets: every button is at least 48 px and no text is below 12 px. Screens are in `docs/v4.14/`.
- TypeScript passed. The production build passed on retry; the Next.js security advisory reported in v4.13 is still outstanding.
- `npm test` stops at `tests/member-care.cjs` "Member saved". This fails the same way on the untouched v4.13 source; it is not caused by this release.
- Protected files (`care-runtime.js`, `care-office.css`, `FriendDesk.tsx`, `friend.css`), `HomeCellWorkspace.tsx` and every existing migration are byte-identical to v4.13. The only dependency-file change is the version number.

This archive is a source update. It does not mean your hosted database has been migrated or the site deployed.
