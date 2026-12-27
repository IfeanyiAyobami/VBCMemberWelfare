# Vine Branch Church | Optional member sign-in

Release 057 • 26 December 2026 • Based on VBC-Member-Care-Full-2026-12-24.zip

## For members

Open /member or follow “Church member?” from /access. Tap **Activate my account**, enter your own registered phone number or email and request the six-digit code. Enter the code in the same browser within 10 minutes. Choose a new four-digit PIN within five minutes. Sign in with that same contact and PIN. On a shared phone leave “Keep me signed in” off and sign out when finished.

No account is created unless the PIN is saved. A member can leave their profile on file without using the portal. Use **Forgot your PIN?** with the original verified contact to recover access. Church staff should never ask for a PIN or code.

## Who qualifies

* Active, non-archived care_members rows with status **member**, a unique personal email or phone, no membership review and no portal hold. Use the existing official joining procedure for anyone still marked visitor or new_member. A Home Cell attendance record alone is not official joining. Do not change statuses in bulk just to grant access.
* One activation per person. Verification confirms possession of the registered contact, not a person's legal identity. Check imported, recycled, family and shared numbers before launch. Where another profile lists the same number in alt_contact, SMS is conservatively blocked. A number shared in real life but recorded only once cannot always be detected. Place uncertain records on hold before enabling delivery. Use an individual email instead where possible.
* The portal displays the member's own name, current Home Cell and verified channel. Update 058 adds read-only progress, CFC and baptism dates, recent approved Home Cell attendance and communication choices. No edits to the directory, campaign consent, staff roles, Supabase Auth identities, cell assignments or any other sign-in.

## Rollout

1. Back up the database. Confirm the VBC Member Care project, not a different Supabase project. After 056 run **supabase/057_member_portal.sql** once as a whole in SQL Editor. It is rerunnable. No existing migration is replaced. Do not expose care_private or vault via the Data API.
2. Run this check as the database owner. No output includes any key or contact. The member count is an upper bound before shared numbers and holds.

```sql
select
  to_regprocedure('public.vbc_portal(text,jsonb)') is not null as portal_installed,
  to_regclass('vault.decrypted_secrets') is not null as vault_available,
  (select count(*) from public.care_members where status='member' and archived_at is null
    and (email is not null or phone is not null)) as records_with_contact,
  (select count(*) from care_private.portal_accounts) as activated;
```

3. Set up Brevo transactional delivery. In the **Supabase Vault** dashboard for this project, add these names exactly, as separate secrets. Do not put the actual key in SQL history, Git or chat.

| Vault name | Value |
|---|---|
| vbc_member_brevo_key | Brevo API key for transactional messages, not an SMTP password |
| vbc_member_email_sender | Verified sender email address, without a display name |
| vbc_member_sms_sender | Approved sender ID for SMS, with SMS enabled and credits available |

You can launch email first by leaving out the SMS sender. A channel missing its settings is unavailable. Check the provider dashboard for actual delivery and charges. The app attempts at most 30 SMS and 100 emails per fixed hour for this feature; these limits are not a monthly budget. No WhatsApp or campaign messages are triggered.

4. Extract the ZIP into a temporary location. Open the correct checkout in VS Code (the one with 056 and the current Netlify remote). Copy the **contents** of the extracted vbc-member-care folder over the project root; preserve .env.local. Only StaffAccess.tsx replaces an existing source file. Merge its new link if that file has newer edits. No npm changes. Keep the existing server-only SUPABASE_SERVICE_ROLE_KEY (at least 32 characters), APP_ORIGIN and Supabase public configuration. The key derives a member-specific PIN secret; rotating it requires PIN recovery for these member accounts. Do not rotate existing PIN secrets for this feature.
5. Test locally and deploy via the existing GitHub → Netlify pipeline. Run the build without mock variables for your normal project. Use a fresh VS Code PowerShell terminal:

```powershell
git remote -v
git status --short
if ((git branch --show-current) -ne 'main') { throw "Use the correct main checkout first." }
if (-not (Test-Path supabase/056_home_cell_admin_review.sql)) { throw "Check the project folder." }
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { throw "Review previously staged files first." }
node tests/member-portal-database.mjs
if ($LASTEXITCODE -ne 0) { throw "Database test failed." }
npm run build
if ($LASTEXITCODE -ne 0) { throw "Build failed." }
$files = @(
  'MEMBER_PORTAL.md'
  'public/assets/vine-branch-building.jpg'
  'src/app/api/member/route.ts'
  'src/app/member/page.tsx'
  'src/app/member/member.css'
  'src/lib/member-delivery.ts'
  'src/components/StaffAccess.tsx'
  'supabase/057_member_portal.sql'
  'tests/member-portal-fixture.mjs'
  'tests/member-portal-database.mjs'
  'tests/member-portal-browser.mjs'
)
git add -- $files
if ($LASTEXITCODE -ne 0) { throw "Staging failed." }
git --no-pager diff --cached --stat
```

After checking only these 11 files are staged:

```powershell
git commit -m "Add optional member activation, PIN sign-in and account recovery"
if ($LASTEXITCODE -ne 0) { throw "Review commit output first." }
git push origin main
if ($LASTEXITCODE -ne 0) { throw "Push failed." }
git log -1 --oneline
```

6. Check the Netlify deploy is green. Test /member with one consenting official member per channel before circulating the link. Verify the provider accepts the sender, the code arrives, sign-in works, reset invalidates the previous PIN and staff access is unchanged. The response deliberately does not say whether a contact exists. For no message check eligibility, availability, spam, sender approval, rate limits and Netlify logs (member_delivery_failed or member_delivery_limit). An acknowledgement is not proof of delivery.

## Support

For a known conflict put only the matching member on hold using the confirmed UUID, never just a name. This also revokes pending codes and active member sessions.

```sql
insert into care_private.portal_holds(member_id)
values ('REPLACE_WITH_CONFIRMED_MEMBER_UUID'::uuid) on conflict do nothing;
```

If the verified contact changes or the profile is archived, the account is suspended. After the office verifies the person independently and corrects the directory, the database owner can retire only that suspended portal credential and clear a hold, so the person can activate again. This does not delete membership or staff data.

```sql
begin;
do $$
declare person uuid := 'REPLACE_WITH_CONFIRMED_MEMBER_UUID'::uuid;
begin
  delete from care_private.portal_codes where member_id=person;
  delete from care_private.portal_accounts where member_id=person and suspended_at is not null;
  delete from care_private.portal_holds where member_id=person;
end $$;
commit;
```

One active member session at a time. The session ends after 12 hours or, when remembered, 30 days. Five wrong PINs lock sign-in for 15 minutes; 15 consecutive failures lock it for a day. Recovery is separate. No member cookie grants staff access. To roll back, redeploy the previous application and remove the dedicated delivery credentials. The additive tables can remain.

## Developer checks

Run node tests/member-portal-database.mjs. For browser integration use a disposable checkout and the fixture build described in docs/v4.12/CLAUDE_CODE_BRIEF.md §5, port 54399. Run node tests/member-portal-browser.mjs separately from the Home Cell suite (same port). Uses local PGlite and intercepted provider requests with fictional values only. Never deploy the fixture build.

Provider references: [Supabase Vault](https://supabase.com/docs/guides/database/vault), [Brevo email](https://developers.brevo.com/docs/send-a-transactional-email), [Brevo SMS](https://developers.brevo.com/docs/transactional-sms-endpoints).
