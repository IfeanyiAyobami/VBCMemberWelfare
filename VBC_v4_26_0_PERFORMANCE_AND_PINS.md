# VBC Member Care 4.26.0 — Home Cell performance, end-of-month awards, Area Leader PINs, the last 9 Coordinator phone screens

Approved 31 Dec 2026 (design board pages "Home Cell performance · phone", with the desktop boards on the same
page, and "Area Leader PIN · phone"). From Deacon Segun Awos: rank the cells that attend church services most,
go out for door-to-door evangelism most and invite the most people, so the church can announce winners and
give gifts at the end of each month.

No migration. No new dependencies or environment variables.

## Cell performance (Coordinator, phone and PC)
- Opens from the Coordinator sidebar (Daily → **Cell performance**) and the phone Menu (Reports → Cell performance).
  From the 25th to the 3rd, This week also shows "This month's awards are ready". From the 1st to the 3rd the
  screen opens on the month that has just ended.
- Month / Quarter / Year (year to date), a month picker and an area filter.
- Four tiles: church services (Sun, Tue, Thu), door-to-door (includes the 5th-Sunday cell evangelism), Home Cell
  meetings and people invited (+ new members placed), each compared with the period before.
- Ranking by Church services, Door-to-door, Cell meetings, Invited, New members, Reports on time. Phones show the
  top 5 with **Full ranking**; PCs show the whole table. Download Excel uses the existing attendance sheets export.
- Cell scorecard: ranks, ring with the Sunday / Tuesday / Thursday split, strongest and weakest category,
  6-month church-services trend, who came over the last 8 Sundays (marks people who were coming and have missed
  the last 3) with a ready WhatsApp to the Cell Leader.
- Awards: top 3 in each of four categories, Most faithful members, and the WhatsApp announcement with Share on
  WhatsApp, Print or save as PDF and Copy the text. Dark mode winner tiles are orange-red (#F04A2A).

### How it is counted (`src/lib/home-cell/performance.ts`, also shown on screen)
- Attendance % = times members came ÷ times they could have come (held sessions while they belonged to the cell).
  **Unmarked attendance counts as not came**, so cells must record attendance to be ranked fairly.
- Ranked by %, not totals, so a small cell can win. Equal results: the bigger cell ranks higher.
- To be ranked a cell needs at least 5 members and at least 2 held sessions (1 for door-to-door, which is monthly).
- Invited = visitors registered in weekly reports (`hco_visits`). New members = people the Coordinator placed in the
  cell (`hco_assignment_queue`, status assigned). Reports on time = weekly reports sent by the Monday after the meeting.
- Most faithful members came to every cell meeting and service they could have attended, at least 4.

### Access
`GET /api/home-cell/performance` is read-only. Coordinators and Church Admins see every cell; Area Leaders only
their own area. Attendance numbers come from `hco_attendance_report`, which applies the same scope in the database.

## Area Leader PINs
- The database already allowed Area Leader PINs (migration 035 `hco_pin_eligible`). The only gap was **creating** an
  Area Leader, which returned a long temporary password.
- Now `/api/home-cell/leaders` gives every **new** Cell Leader and Area Leader a 4-digit PIN straight away
  (`hco_leader_pin_save`). Coordinators and Church Admins still receive a temporary password.
- Leaders & access shows **Sign-in ready**: the PIN once, a WhatsApp message with the sign-in link, phone and PIN,
  **Send sign-in on WhatsApp**, Copy PIN, Done. The same sheet appears after Generate / reset 4-digit PIN.
- Existing Area Leaders: open them in Leaders & access → Generate / reset 4-digit PIN.
- If `HOME_CELL_PIN_SECRET` is missing the leader is still saved and the message says to generate the PIN.

## The last 9 Coordinator phone screens (board "Home Cell Coordinator · phone")
Phones only (≤900px); desktop keeps its layout. Each component takes a `phone` prop from `CoordinatorApp` (no
`usePhone` inside them). Styles in `hcc-screens.css` (`hs-` classes, light and dark).
- **New members** (`AssignmentQueue`): chips To place · Tell the leaders · Done, person card with Lives at / Phone,
  cell choices (cells whose name, area or landmark appear in the address first, plus "Another Home Cell" with every
  cell), Place in …; address-needed people open to an address box. + in the top bar opens Find, add or import.
- **Cell money** (`CellMoney`): all cells with REMIT / OK, then "The cell is holding", the ₦20,000 warning, the
  lines, expense Decline / Approve, Record a remittance (opens the form), History and corrections behind a button.
- **Attendance** (`AttendanceReports`): filter chips (dates, area, cell, services), Average / Meetings / People,
  everyone lowest first with Sort, Download Excel in the top bar, full sheet and totals under a fold.
- **Leaders & PINs** (`LeadershipAccounts`): chips All · Never signed in · Area Leaders · Cell Leaders (+ directory
  and activity log), one card per person with status, **New PIN** and **Send sign-in** (WhatsApp with the sign-in
  link and phone, never the PIN). + in the top bar adds a leader. Tap a name to manage.
- **Church services** (`CoordinatorServices` + `ServiceAttendance`): opens on Take attendance; service chips, date and
  cell pickers, counts with Everyone came, Came / Absent per person, Save attendance. Set dates is the second tab.
- **Tell the leaders**: chips Announcement · New member placed · Report reminder; the latest message, then every
  Cell and Area Leader it goes to with Send (WhatsApp). "SENT" is remembered on this phone only.
- **Photos**: This week · Last week · All and area chips; one card per meeting with 3-across photos. The tag shows
  the report's status (there is no photo-consent record, so the board's "With consent" tag is not shown).
- **Monthly report**: month chips, average attendance, visitors, offerings and cells with no report, each against
  the month before; area reports with their status.
- **Edit cell**: cell name, area chips, street address, how to find it, **Use where I am now** (fills the Maps link
  from the phone's location), Maps link, meeting day chips, starts / ends, Save cell.

## Tests
- `tests/performance.mjs` (`npm run test:performance`): counting, ranking, ties, periods, announcement, route access,
  PIN on creation.
- `tests/home-cell-browser.mjs`: Cell performance on phone (320–390) and PC with a mocked route; the 9 Coordinator
  phone screens with mocked routes (placing sends the chosen cell, Everyone came, Send sign-in has no PIN, New PIN
  opens Sign-in ready, edit cell day chips); the password-path account tests now use the Coordinator role.
