# Home Cell · Data review and reconciliation (055)

For the Home Cell Coordinator using the password sign-in. This patch targets the 054 verification release (14240e7) with the December 2026 R3 archive already applied through 07. The app files were assembled from the supplied full mobile source, mobile form fixes and 054 patch. If you have since edited CoordinatorApp.tsx or tests/home-cell-browser.mjs, merge those two files instead of replacing your edits.

## Install once

1. In the correct Supabase project's SQL Editor, open a new query as postgres and run all of supabase/055_home_cell_review_centre.sql, including the final commit. No UUID or other substitution. Do not run 01, 06, 07 or 054 again. The private vbc_hc_dec22 archive must remain in this database.
2. Check the queue with the read-only query below. A database without the archive gets the functions but no review items. An incomplete archive stops installation. If the queue is empty or unexpected, check your project and the original 07 result before proceeding. Running 055 again preserves existing decisions.
3. Copy the contents of vbc-member-care into the repository root (the folder containing package.json). Keep .env.local and your existing project settings. No dependency, login, key or Netlify configuration changes.
4. Build and test, then push just the patch files. Wait for Netlify to publish the commit. Sign in at https://welfarevbc.netlify.app/home-cell/login using the Home Cell Coordinator password. Open People → Data review. A separate Cell Leader PIN, an Area Leader role or an administrator role alone does not grant this access.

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
6. **Missing details.** Cell Leaders use My people to update details under the existing 054 permissions. Refresh the list or open Verification progress to follow up by cell.
7. **Financial review.** Check the figures against the treasurer's records, especially Arola (−₦9,300) and Kongi (+₦18,500). Record the verified retained amount and reference or leave on hold. Recording reconciliation does not post money or change live balances.
8. **Review history.** Check the coordinator, decision, time (WAT) and reason. Decisions, including holds, write private audit records. Refresh a stale form instead of overwriting another coordinator’s decision.

## VS Code terminal (PowerShell)

Run from your repository root with your existing dependencies installed. The database test uses an isolated, temporary fixture. The browser test needs the project's Chromium setup.

```powershell
node tests/home-cell-review-database.mjs
if ($LASTEXITCODE -ne 0) { throw "Review test failed." }
npm run build
if ($LASTEXITCODE -ne 0) { throw "Build failed." }
npm run test:home-cell:browser
if ($LASTEXITCODE -ne 0) { throw "Browser test failed." }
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
  'tests/home-cell-browser.mjs'
  'tests/home-cell-review-database.mjs'
)
git add -- $reviewFiles
if ($LASTEXITCODE -ne 0) { throw "Staging failed." }
git --no-pager diff --cached --stat
```

Check the eight paths, then run:

```powershell
git commit -m "Add audited Home Cell coordinator review for the December import"
if ($LASTEXITCODE -ne 0) { throw "Commit failed." }
git push origin main
if ($LASTEXITCODE -ne 0) { throw "Push failed." }
git status --short
git log -1 --oneline
```

To withdraw the UI, redeploy the previous app build. This does not undo database decisions. Preserve the private archive, review history and audit events for any follow-up corrections.
