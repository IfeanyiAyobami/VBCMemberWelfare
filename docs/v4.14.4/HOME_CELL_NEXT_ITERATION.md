# Agreed Home Cell / member journey requirements — pending implementation

Recorded 7 December 2026. This is a requirements record, NOT implemented functionality in v4.14.4.

## People journey

- Follow-up / Visitation Team cares for visitors.
- Follow Through Team cares for people who officially join as new members.
- Immediately after joining, assign the new member to a Home Cell and register them for CFC. The CFC leader assigns the cohort.
- Preserve the same person record and visitor history. Registration must not award CFC class credits.
- Follow-up / Visitation and Follow Through require distinct names and responsibilities.

## Attendance

- Record Home Cell meetings and other services separately, including sessions on the same date.
- Sunday service: every Sunday.
- Tuesday midweek service and Thursday midweek service: separate weekly categories.
- Leadership Training: third Saturday each month.
- Door-to-door evangelism: monthly; coordinator selects the actual date.
- Home Cell evangelism: fifth Sunday in months containing one; separate from the regular Home Cell meeting.
- Home Cell meeting schedules must continue to read each cell's configured day/time.
- Leaders can record previous weeks' meetings, attendance and offerings.
- Attendance can be corrected later, with edit history and approved-report changes returning for review.
- Add a dedicated history of leaders' submissions and statuses.

## Coordinator reports

- View/download attendance sheets for all categories with date-range, area, Home Cell, service-type and individual-member filters.
- Excel/CSV and print-friendly output.
- Preserve Not recorded separately from Absent.
- Top Attendees: sessions attended and attendance percentage, with per-service breakdowns and filters.
- Do not count sessions before joining or unrecorded attendance as absence. Define eligible-session coverage consistently so selective missing records cannot manufacture a high ranking.

## Finance

- Threshold is the cell's RUNNING ACCOUNT BALANCE, NOT a single meeting's offering.
- Allow offerings above ₦20,000. Notify the coordinator on the dashboard when the running balance exceeds ₦20,000.
- Running balance = funds received minus recorded remittances minus approved expenses.
- Record remittance amount, date, payment method, reference and receiving officer; display received, remitted and outstanding amounts.
- Clear the current balance alert once the balance is ₦20,000 or lower; retain transaction/audit history.
- Do not double-deduct a remittance that is already represented as a finance transaction. Define pending-versus-confirmed receipt handling during implementation.

## Accounts and assignment notifications

- Leaders can create/change their own four-digit PIN, verifying the current PIN; provide secure forgotten-PIN recovery.
- Preserve distinct Home Cell, Church Admin, Follow Through and CFC credentials.
- Area Leaders can access only their assigned Home Cells, enforced server-side as well as in navigation.
- Overall coordinator oversees all areas and can revoke a Cell Leader's Home Cell access immediately, including active sessions, while keeping historical submissions.
- Automatically notify the Cell Leader AND relevant Area Leader through WhatsApp when a member is assigned to their cell. Retry failures without cancelling assignment or sending duplicates. Provider setup and delivery are not implemented by the existing manual wa.me sharing buttons.

## Paused work

Website membership form delivery to Google Sheets and Member Care remains paused; do not resume it as part of this Home Cell theme patch.
