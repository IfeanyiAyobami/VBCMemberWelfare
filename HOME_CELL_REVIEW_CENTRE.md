# Home Cell · Data review sidebar update

**Data review** now has its own screen directly below **People** in the Home Cell sidebar. On smaller screens tap **Actions (+) → Data review**. The People page keeps its existing member, visitor, transfer and coordinator verification tools.

This is the complete Data Review patch for the Home Cell app with 054 verification. It includes the existing 055 and 056 files, so the earlier Data Review ZIPs are not needed. No new SQL, passwords, dependencies or environment variables are required for the navigation change.

## Installation

1. If you already ran SQL 056 in VBCMemberWelfare, skip SQL entirely. If you stopped at 055, run only supabase/056_home_cell_admin_review.sql in that same Supabase project for Church Admin access. Do not rerun any imports or previously applied migrations.
2. Copy the contents of the extracted vbc-member-care folder into the Git checkout you use to push to GitHub (the folder containing package.json). If you switched to VBCMemberWelfare-Fresh, use that folder. Keep .env.local and .git. Merge any newer local edits to the listed files first.
3. Test, commit and push from the same checkout using the PowerShell commands below. Wait for Netlify to publish the commit.
4. Open https://welfarevbc.netlify.app/home-cell/login and choose **Church Admin / Coordinator**. Use your existing admin or coordinator password. Choose **Data review** from the sidebar or the phone's Actions menu. The direct link after sign-in remains https://welfarevbc.netlify.app/home-cell#data-review. Use the current dashboard, not the classic ?full=1 layout.
5. Check **Review history** and the outstanding counts without making a test decision on production data.

An active Church Administrator (Member Care administrator or Home Cell church_admin) can now perform the same December import review actions as a Home Cell Coordinator without adding a Coordinator role. Users still need an active, authorised Home Cell session. Separate leader PINs and ordinary leader-only accounts cannot use this feature. The distinct 054 Verification progress tab stays Coordinator-only. This change does not grant unrestricted member editing, login management or financial posting through Data Review.

Optional read-only queue check in Supabase:

```sql
select section, count(*) as review_items,
       count(*) filter (where state <> 'done') as remaining
from care_private.hco_review_items
group by section order by section;
```

Expected **before** any decisions, using the supplied archive:

| Section | Items | Meaning |
| --- | ---: | --- |
| cells | 17 | 11 blank directory entries and six unmatched historical cells |
| duplicates | 8 | Seven archived secondary records plus #30 / #45 |
| people | 20 | Held source profiles, including the historical non-member |
| attendance | 99 | One decision per conflicting pair, not 198 decisions |
| visits | 4 | Held guest visits |
| finance | 15 | Historic cell balances summarising 356 financial rows |

Missing details is calculated live from imported people, so it is not in this query. At import, 38 people had no usable phone and #51 needed birthday verification. Review history starts empty. Counts overlap: do not add them to the 5,455 source rows. Installation creates a review queue only. It does not import another copy of the 162 profiles, 4,310 attendance marks or four visits.

## Working through the queue

Each decision needs a reason (6–400 characters). Use a document reference or describe what was checked; avoid entering private contact details in the reason. Select **Check decision**, review the result, then **Confirm and save**. **Change decision** goes back before saving. **Keep on hold** records a note and leaves the task open. After a network interruption, refresh and check history before retrying. Completed decisions have no one-click undo.

1. **Home cells.** Match an old cell only to its verified current location. For blank entries confirm the cell is functional, verify the address and leader and choose Restore cell. A hold excludes the destination from this import workflow; it does not globally disable an existing cell. Restoration requires the correct area and an existing matching directory entry. A conflicting current address or leader needs checking in Home cells / Leader contacts first. Restoration does not create or reassign sign-in accounts.
2. **Duplicate profiles.** Use the first profile for identity only. If #30 and #45 are one person, keeping #30 closes the secondary profile. If different, keep them separate. An already archived secondary that appears distinct should remain on hold for administrator review. A matching phone alone does not prove identity.
3. **Member placement.** Confirm the name, verify the displayed destination and check the existing roster. Link only the verified person already in that cell, or create a new record after checking for duplicates. Shared numbers are omitted. Placement does not confer messaging consent. #124 is historical only; it cannot be placed as a member here.
4. **Attendance.** Compare the two marks against the original register. Do not infer a mark from which profile was retained. Unverified marks stay on hold. The 232 marks awaiting cell resolution appear as separate release tasks after eligible placements. Review all dates before release. The 20 non-member marks remain historical. A release is atomic: if a register is protected or a live mark conflicts, no part is applied. Eligible missing historical drafts or service sessions can be created, including a missing monthly door-to-door date. No report is submitted or approved.
5. **Guest visits.** Verify names and a usable contact directly with the guest or guardian. Do not reuse the inviter’s phone. Keep incomplete records on hold or historical only. No messages are sent.
6. **Missing details.** Cell Leaders use My people to update details under the existing 054 permissions. Refresh the list after corrections. Coordinators can also open Verification progress.
7. **Financial review.** Check the figures against the treasurer's records, especially Arola (−₦9,300) and Kongi (+₦18,500). Record the verified retained amount and reference or leave on hold. Recording reconciliation does not post money or change live balances.
8. **Review history.** Check the reviewer, decision, time (WAT) and reason. Decisions, including holds, write private audit records. Refresh a stale form instead of overwriting another reviewer’s decision.

## VS Code terminal (PowerShell)

Run in your chosen repository root with existing dependencies installed. The test uses an isolated database. If you just cloned a fresh copy with no node_modules, first run npm ci there. Keep any local configuration private. Run the browser suite separately with the project’s fixture build configuration in docs/v4.12/CLAUDE_CODE_BRIEF.md §5, never against a live database.

```powershell
node tests/home-cell-review-database.mjs
if ($LASTEXITCODE -ne 0) { throw "Review test failed." }
npm run build
if ($LASTEXITCODE -ne 0) { throw "Build failed." }
```

To stage only this change:

```powershell
if ((git branch --show-current) -ne 'main') { throw "Check the current branch." }
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { throw "Review already staged files first." }
$reviewFiles = @(
  'HOME_CELL_REVIEW_CENTRE.md'
  'src/app/api/home-cell/import-review/route.ts'
  'src/components/home-cell/CoordinatorApp.tsx'
  'src/components/home-cell/ImportReview.tsx'
  'src/components/home-cell/import-review.css'
  'supabase/055_home_cell_review_centre.sql'
  'supabase/056_home_cell_admin_review.sql'
  'tests/home-cell-browser.mjs'
  'tests/home-cell-review-database.mjs'
)
git add -- $reviewFiles
if ($LASTEXITCODE -ne 0) { throw "Staging failed." }
git --no-pager diff --cached --stat
```

Check the staged paths. Files already identical to the installed version will not appear. Then run:

```powershell
git commit -m "Move Data review to the Home Cell sidebar and mobile Actions menu"
if ($LASTEXITCODE -ne 0) { throw "Commit failed." }
git push origin main
if ($LASTEXITCODE -ne 0) { throw "Push failed." }
git status --short
git log -1 --oneline
```

To withdraw the UI, redeploy the previous app build. This does not undo database decisions. Preserve the private archive, review history and audit events for any follow-up corrections.
