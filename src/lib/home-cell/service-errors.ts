// v4.17 service attendance and finance messages (plain English). Unknown codes fall back to a safe message.
export const HCO_V417_MESSAGES: Record<string, [string, number]> = {
  HCO_ACCESS_DENIED: ["You can only record for your own Home Cell.", 403],
  HCO_COORDINATOR_OR_ADMIN_REQUIRED: ["Only the Home Cell Coordinator or a Church Admin can do this.", 403],
  HCO_INVALID_RANGE: ["Choose a shorter date range (up to about a year).", 400],
  HCO_CELL_NOT_FOUND: ["That Home Cell is closed or missing.", 400],
  HCO_SERVICE_KIND_INVALID: ["Choose which service.", 400],
  HCO_SERVICE_FUTURE_DATE: ["You can't record a service that hasn't happened yet.", 400],
  HCO_SERVICE_DATE_NOT_SCHEDULED: ["That service doesn't happen on this date. Pick a date from the list.", 400],
  HCO_SERVICE_STATUS_INVALID: ["Choose held or cancelled.", 400],
  HCO_SERVICE_MARKS_INVALID: ["Attendance couldn't be read. Refresh and try again.", 400],
  HCO_SERVICE_MARK_INVALID: ["Mark each person Came or Absent.", 400],
  HCO_SERVICE_TOO_OLD_ASK_AREA_LEADER: ["This is more than 8 weeks ago. Ask your Area Leader to correct it.", 403],
  HCO_SERVICE_REASON_REQUIRED: ["Say why you are changing an old record (at least 5 letters).", 400],
  HCO_SERVICE_STALE_REFRESH_FIRST: ["Someone else saved this service a moment ago. Refresh, check, then save again.", 409],
  HCO_SERVICE_NOT_A_MEMBER_THEN: ["One person was not in this Home Cell on that date.", 400],
  HCO_SERVICE_DATE_HAS_RECORDS: ["Attendance is already recorded for that date, so it can't be cancelled or removed.", 409],
  HCO_INVALID_DECISION: ["Choose what to do.", 400],
  HCO_LEDGER_NOT_FOUND: ["That entry no longer exists. Refresh.", 404],
  HCO_LEDGER_INVALID: ["Check the form and try again.", 400],
  HCO_LEDGER_REQUEST_REUSED: ["This form was already sent with different details. Refresh and start again.", 409],
  HCO_LEDGER_AMOUNT_INVALID: ["Enter an amount in naira, for example 15000 or 15000.50.", 400],
  HCO_LEDGER_DATE_INVALID: ["Enter the date the money was handed over (not in the future).", 400],
  HCO_LEDGER_METHOD_REQUIRED: ["Choose how the money was handed over.", 400],
  HCO_LEDGER_OFFICER_REQUIRED: ["Write the name of the person who received the money.", 400],
  HCO_LEDGER_ALREADY_DECIDED: ["Someone has already decided this. Refresh to see it.", 409],
  HCO_LEDGER_REASON_REQUIRED: ["Write a short reason (at least 5 letters).", 400],
  HCO_AREA_LEADER_APPROVES_EXPENSES: ["The Area Leader approves this cell's expenses.", 403],
  HCO_OPENING_EXISTS_REVERSE_FIRST: ["This cell already has an opening balance. Reverse it first if it was wrong.", 409],
  HCO_LEDGER_CANNOT_REVERSE: ["Only confirmed remittances, opening balances and adjustments can be reversed.", 409],
  HCO_LEDGER_ALREADY_REVERSED: ["This entry has already been reversed.", 409],
  HCO_LEDGER_APPEND_ONLY: ["Money records can't be edited. Use a reversal instead.", 409],
};
export function mapV417(message: string | undefined) {
  const key = Object.keys(HCO_V417_MESSAGES).find((k) => (message || "").includes(k));
  return key ? HCO_V417_MESSAGES[key] : null;
}
