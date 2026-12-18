# Home Cell weekly reminders only — pilot
Copy the patch folders into the existing project root. No npm additions or login changes. Run supabase/052_home_cell_report_reminders.sql in Supabase SQL Editor after 050 (051 is unrelated and optional for reminders). Both the master switch and recipient list start off. Do not commit real numbers or tokens.

In WhatsApp Manager submit these two templates as Utility, English (US), body only, positional variables (examples 2026-12-13 and 1). Confirm classification and cost before activation. Replace the static link before submitting if your domain changes.

vbc_cell_reports_due

Vine Branch Church: For the week ending {{1}}, you have {{2}} outstanding Home Cell report(s). Please submit your report or record that no meeting held. Sign in: https://welfarevbc.netlify.app/home-cell/login

vbc_area_reports_due

Vine Branch Church: For the week ending {{1}}, your assigned area(s) have {{2}} outstanding Home Cell report(s). Please follow up with the relevant leaders. Sign in: https://welfarevbc.netlify.app/home-cell/login

Set existing Netlify production Functions variables WHATSAPP_ACCESS_TOKEN (Meta system user with whatsapp_business_messaging), WHATSAPP_GRAPH_VERSION (supported version including v), WHATSAPP_PHONE_NUMBER_ID, NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (legacy service role JWT). Keep WHATSAPP_API_ENABLED=false. Deploy to production. Confirm Netlify lists report-reminders as scheduled and CONTEXT is production. No public send endpoint. Run node tests/report-reminders.mjs locally.

## Pilot in SQL Editor
Find the original account, not a secondary PIN identity. Verify the number with the leader and record affirmative WhatsApp consent. Use one consenting leader first. No contact is enrolled automatically.
~~~sql
select distinct a.user_id,a.role,c.name as cell,ar.name as area,
 u.raw_user_meta_data->>'full_name' as leader,
 coalesce(nullif(u.raw_app_meta_data->>'hco_phone_username',''),u.phone) as phone
from public.hco_assignments a join auth.users u on u.id=a.user_id
left join public.hco_cells c on c.id=a.cell_id
left join public.hco_areas ar on ar.id=a.area_id
where a.active and a.role in ('cell_leader','area_leader')
and not exists(select 1 from public.hco_cell_logins l where l.leader_user_id=a.user_id);
~~~
Replace placeholders, run privately:
~~~sql
insert into care_private.report_subscribers(user_id,phone,consent_note,enabled)
values ('ACCOUNT-UUID','+234XXXXXXXXXX','Consent date and method',true);
~~~
Preview the latest Sunday without sending (false = cell; repeat with true for area):
~~~sql
with d as (select (now() at time zone 'Africa/Lagos')::date as today)
select t.recipient,right(t.destination,4),t.outstanding from d
cross join lateral care_private.report_targets(today-extract(dow from today)::int,false) t;
~~~
Check that submitted, approved, returned for correction and no-meeting cases are absent. Drafts remain outstanding. Review for church-wide cancellations before enabling. Switch on only after checking preview and both approvals:
~~~sql
update care_private.report_switch set live=true;
~~~
Sunday 19:00, Monday 10:00, Tuesday 17:00 Lagos: outstanding Cell Leaders. Wednesday 08:00: Area Leaders with outstanding cells. Reporting week Monday through Sunday. Each recipient gets one combined count per slot. Five per three minutes for one hour (up to 100 per slot); a report saved after claim may cross a reminder. No backfill outside that hour. Migration 053 separately enforces the Wednesday cutoff. No placement or campaign sends.

Check after the first scheduled hour and verify receipt on the pilot phone before adding more:
~~~sql
select * from care_private.report_dispatch order by claimed_at desc limit 100;
~~~
Accepted means Meta accepted the request, not confirmed delivery. Rejected stores the error code. Unknown means an interrupted or uncertain attempt. Check Netlify logs and Meta before any manual follow-up. No automatic retries for claimed rows; later scheduled slots remain independent. For opt-outs immediately set enabled=false for the relevant user. Emergency stop (already dispatched requests cannot be recalled):
~~~sql
update care_private.report_switch set live=false;
~~~
