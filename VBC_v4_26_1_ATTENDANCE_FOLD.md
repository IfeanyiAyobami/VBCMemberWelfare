# VBC Member Care 4.26.1 — Attendance fold on phones

Reported 31 Dec 2026 (phone screenshot): in Coordinator → Attendance on a phone, the "Full sheet, session totals
and how it is counted" fold showed Top attendants in the desktop three-column layout, so the count ("28 came ·
90% · 31/31 recorded") was drawn on top of the name and service lines.

- `hcc-screens.css`: inside the phone fold, Top attendants is two rows (position | name, cell, service lines; then
  the count under them). The sheet, totals and by-service tables scroll sideways inside the card instead of
  widening the page, and lose the double card border.
- `tests/home-cell-browser.mjs`: opens every tab of the fold at 390px and checks nothing widens the page and the
  count sits under the name.

No migration. Needs 4.26.0.
