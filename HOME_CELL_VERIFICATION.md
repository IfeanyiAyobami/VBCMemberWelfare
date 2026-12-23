# Home Cell member verification · 054

For the Home Cell mobile/reporting release through 053 with the December mobile form fixes (including MonthDayPicker). This is a patch, not a full project. The historical R3 import is separate. You can deploy this feature before importing any records. It works with current member placements, including those subsequently added by R3.

## Rollout

1. Keep a backup of the current database and your project. Confirm that the existing app includes 053 and src/components/MonthDayPicker.tsx. If you have changed the existing leader, coordinator or browser-test file since the mobile form fixes, merge those changes rather than overwriting them.
2. In Supabase → your Member Care project → SQL Editor → New query, paste **the whole contents of supabase/054_home_cell_member_verification.sql**. Run it once as postgres. It is safe to rerun. It creates a private roster view, a protected checks table and one server-only function. It does not apply the import, edit existing profiles, or change login details. Optional read-only check:

```sql
select to_regclass('public.hco_member_checks') is not null as checks_ready,
       to_regprocedure('public.hco_member_verification(uuid,text,uuid,jsonb)') is not null as function_ready;
```
Both should read true.

3. Copy the **contents** of vbc-member-care into your existing project root, merging the src, tests and supabase folders. Do not delete existing files or replace your environment settings. No new packages, keys or passwords are needed.
4. In VS Code's PowerShell terminal run the following from your current project. Stop any running local Next server with Ctrl+C first. If dependencies are missing, run npm ci. The commands deliberately stage only this patch and stop if other files were already staged.

```powershell
Set-Location 'C:\Projects\VBCMemberWelfare-clean'
if ((git branch --show-current) -ne 'main') { throw "Switch to main first." }
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { throw "Review already staged files first." }
node tests/home-cell-verification-database.mjs
if ($LASTEXITCODE -ne 0) { throw "Database test failed." }
npm run build
if ($LASTEXITCODE -ne 0) { throw "Build failed." }
$verifyFiles = @(
  'HOME_CELL_VERIFICATION.md'
  'src/app/api/home-cell/member-verification/route.ts'
  'src/components/home-cell/LeaderApp.tsx'
  'src/components/home-cell/CoordinatorApp.tsx'
  'src/components/home-cell/MemberVerification.tsx'
  'src/components/home-cell/member-verification.css'
  'supabase/054_home_cell_member_verification.sql'
  'tests/home-cell-verification-database.mjs'
  'tests/home-cell-browser.mjs'
)
git add -- $verifyFiles
if ($LASTEXITCODE -ne 0) { throw "Staging failed." }
git --no-pager diff --cached --stat
```

Check that only the nine files above are staged. Keep database dumps, the R3 private import and private checklists out of Git. To publish:

```powershell
git commit -m "Add scoped Home Cell member verification and coordinator progress"
if ($LASTEXITCODE -ne 0) { throw "Commit failed." }
git push origin main
if ($LASTEXITCODE -ne 0) { throw "Push failed." }
git log -1 --oneline
git status --short
```

5. Wait for Netlify to publish the new commit. Use a test cell in a staging project for the first check. Open /home-cell/login and sign in with a Cell Leader PIN. Select My people → Verify details. Save a correction and check the counters as Coordinator under People → Verification → Refresh. Try a member with no personal phone. A leader must still be able to verify their details. A different cell's leader must not see that member in their verification list.
6. If the release needs to be rolled back, restore the previous app deployment. Leave 054 in place to preserve checks. To disable the new server function immediately, the database owner can run `revoke execute on function public.hco_member_verification(uuid,text,uuid,jsonb) from service_role;`. Reapplying 054 restores execution. Rolling back the app does not undo already saved corrections.

## Using the feature

- Cell Leader → My people → Verify details. Use **To verify** or **No phone** to focus the list. Check the correct person, especially where names repeat. Confirm the surname, other names, personal phone, home address, birthday month and day, and occupation. The member's profile is shared with Member Care. Correct only information you have confirmed.
- Choose **Yes** or **No** for current Home Cell attendance and tap **Save and verify**. No flags someone as no longer attending; it does not remove or transfer them. Choose **Not sure → Save as pending** to save confirmed corrections now and finish later. Use **Verified · Edit** to add details later. The attendance question is not a weekly register.
- A member can be verified without a phone. Leave shared or unknown numbers blank. If a number already belongs to a profile, do not create another person or assign a different family member's number. Refer uncertain identities to the Coordinator privately.
- Coordinator → People → Verification: read-only counts by active cell and area. Search, filter and refresh. The missing-phone count includes both verified and pending members. “No longer attending” counts verified No answers. A later profile edit outside verification or a new placement needs a fresh check.
- Area oversight alone, report assistance, Church Admin rights and Coordinator access do not grant editing here. If a Coordinator also leads a cell, use the separate Cell Leader login for corrections. A leader with an area role can only verify members of cells they personally lead.
- No changes to sign-in, other roles, contact preferences, email, WhatsApp contact field, joining status, transfers, past attendance or finances. No messages are sent by the feature. Checks record the actor, placement, time and attendance response. Incorrect edits can be corrected by reopening the same record.
- Failed saves retain the draft on screen. If someone else changed the record, discard the old draft and reload, then recheck before saving. A pending save writes the corrections even though the check stays incomplete.

## Message for Cell Leaders — send only after deployment

Please sign in at https://welfarevbc.netlify.app/home-cell/login with your Cell Leader PIN. Open My people → To verify. Tap Verify details under each member and confirm the details with them. If they share a phone or you don't know the number, leave it blank. Choose Yes or No for whether they still attend this Home Cell, then tap Save and verify. If unsure, select Not sure and Save as pending. You can add a phone later under No phone. Please report missing names, duplicates or wrong placements privately to your Coordinator. Thank you!

## Local verification

TypeScript and the production build passed with fixture Supabase settings. The browser suite logged 92 PASS lines. The new screens were also checked separately after final contrast adjustments at 320, 369, 390, 834 and 1440px in both themes. Home Cell database (110), PINs, separate logins, CFC, Friend PIN and mobile navigation, member validation, greetings and the isolated 595-field browser audit passed. The new database test runs the real schema in memory, including migration reruns, a stale draft, role and transfer boundaries, optional and duplicate numbers and preserved preferences. The local R3 dry run with a later phone correction reduced its missing-contact list by one with no changed or missing attendance marks. No hosted database or Netlify changes were made.
