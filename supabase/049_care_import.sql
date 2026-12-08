-- v4.17: reviewed import of recent converts and IHF (new member) lists. Apply after 048. Additive.
-- The app shows a preview (validation, possible duplicates, field mapping, counts) before anything is saved.
-- This function saves ONE reviewed row and is safe to retry (same request id = same result).
-- Rules:
--  * Follow Through Coordinator only. Never creates staff accounts: an FTF/counsellor name that matches
--    one active account is linked; any other name is kept as written ("as recorded").
--  * Consent is never assumed: contact permission is only on when the sheet says so.
--  * A phone already used by someone else is never merged: the row must say "use existing" or
--    "new person sharing the phone" (the phone is then kept as other contact).
--  * Unknown stays unknown: no joining date, CFC, attendance or baptism is created from a sheet.
--    IHF rows are saved as people with IHF details and a note that official joining is not confirmed.
--  * Every saved row keeps where it came from (file name and row number).
begin;
create table if not exists care_private.import_requests(actor uuid,request_id uuid,payload jsonb not null,result jsonb not null,created_at timestamptz not null default now(),primary key(actor,request_id));
revoke all on care_private.import_requests from public,anon,authenticated;
grant all on care_private.import_requests to service_role;

create or replace function public.care_import_row(p_kind text,p_data jsonb,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid();payload jsonb:=jsonb_build_object('kind',p_kind,'data',p_data);old care_private.import_requests;
 m uuid;ph text;staff uuid;answer jsonb;today date:=(now() at time zone 'Africa/Lagos')::date;decision text:=coalesce(p_data->>'decision','new');
 source_note text;cj jsonb;
begin
 if actor_id is null or not care_private.journey_cap('coordinator') then raise exception 'Only the Follow Through Coordinator can import.' using errcode='42501';end if;
 if p_kind not in('convert','ihf') or p_request is null or jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>8000 then raise exception 'Invalid import row.' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(actor_id::text||p_request::text,11));
 select * into old from care_private.import_requests where actor=actor_id and request_id=p_request;
 if found then if old.payload<>payload then raise exception 'This row was already imported with different details.' using errcode='22023';end if;return old.result;end if;
 if decision not in('new','existing','shared_phone','skip') then raise exception 'Choose what to do with this row.' using errcode='22023';end if;
 source_note:=left('Imported from '||coalesce(nullif(btrim(p_data->>'file'),''),'spreadsheet')||' row '||coalesce(p_data->>'row','?'),300);
 if decision='skip' then
  answer:=jsonb_build_object('status','skipped');
  insert into care_private.import_requests values(actor_id,p_request,payload,answer);return answer;
 end if;
 -- Link the FTF / counsellor only when exactly one active account has that name.
 select min(s.user_id::text)::uuid into staff from public.care_staff s where s.is_active and lower(btrim(s.display_name))=lower(btrim(coalesce(p_data->>'ftf','')))
  and (s.role in('followup_worker','administrator') or exists(select 1 from public.care_journey_roles r where r.user_id=s.user_id and r.capability in('friend','coordinator')))
  having count(*)=1;
 if decision='existing' then
  m:=(p_data->>'memberId')::uuid;
  if m is null or not exists(select 1 from public.care_members where id=m and archived_at is null) then raise exception 'Choose the existing person.' using errcode='22023';end if;
 else
  if length(btrim(coalesce(p_data->>'first','')))<1 or length(btrim(coalesce(p_data->>'last','')))<1 then raise exception 'First name and surname are needed.' using errcode='22023';end if;
  ph:=care_private.normalize_phone(nullif(btrim(coalesce(p_data->>'phone','')),''));
  perform pg_advisory_xact_lock(hashtextextended(coalesce(ph,''),18018));
  if ph is not null and exists(select 1 from public.care_members where phone=ph) then
   if decision<>'shared_phone' then raise exception 'Someone already uses this phone. Choose "use existing person" or "new person sharing the phone".' using errcode='23505';end if;
   ph:=null;
  end if;
  insert into public.care_members(other_names,surname,phone,status,gender,residential_address,joined_on,created_by)
  values(btrim(p_data->>'first'),btrim(p_data->>'last'),ph,'visitor',case when lower(coalesce(p_data->>'gender','')) in('female','f') then 'Female' when lower(coalesce(p_data->>'gender','')) in('male','m') then 'Male' end,
   nullif(btrim(coalesce(p_data->>'address','')),''),today,actor_id) returning id into m;
  update public.care_preferences set contact_consent=coalesce((p_data->>'contactConsent')::boolean,false),source='admin',evidence_note=source_note,updated_at=now() where member_id=m;
  if decision='shared_phone' and nullif(btrim(coalesce(p_data->>'phone','')),'') is not null then
   insert into public.care_member_profiles(member_id,alt_contact,updated_by) values(m,'Shares phone '||btrim(p_data->>'phone'),actor_id)
   on conflict(member_id) do update set alt_contact=coalesce(public.care_member_profiles.alt_contact||'; ','')||'Shares phone '||btrim(p_data->>'phone');
  end if;
 end if;
 if p_kind='convert' then
  if exists(select 1 from public.care_convert_journeys where member_id=m and status in('active','paused')) then
   answer:=jsonb_build_object('status','matched','memberId',m,'note','already in convert care');
  else
   insert into public.care_convert_journeys(member_id,converted_on,converted_on_exact,event_source,counsellor_id,counsellor_name,group_label,age_recorded,age_recorded_on,source,source_note,next_action_on,next_action,created_by)
   values(m,nullif(p_data->>'convertedOn','')::date,case when jsonb_typeof(p_data->'convertedOnExact')='boolean' then (p_data->>'convertedOnExact')::boolean end,
    nullif(btrim(coalesce(p_data->>'eventSource','')),''),staff,nullif(btrim(coalesce(p_data->>'ftf','')),''),
    case when upper(coalesce(p_data->>'group','')) in('A','B','C','D') then upper(p_data->>'group') end,
    case when coalesce(p_data->>'age','') ~ '^\d{1,3}$' and (p_data->>'age')::integer<=120 then (p_data->>'age')::integer end,
    case when coalesce(p_data->>'age','') ~ '^\d{1,3}$' then today end,'import',source_note,
    today+(select coalesce(min(due_after_days),2) from public.care_convert_steps where active),(select label from public.care_convert_steps where active order by sort limit 1),actor_id) returning to_jsonb(care_convert_journeys.*) into cj;
   insert into public.care_convert_events(journey_id,kind,note,detail,actor) values((cj->>'id')::uuid,'start',nullif(btrim(coalesce(p_data->>'remarks','')),''),jsonb_build_object('source','import','file',p_data->>'file','row',p_data->>'row'),actor_id);
   answer:=jsonb_build_object('status',case when decision='existing' then 'matched' else 'created' end,'memberId',m,'convertId',cj->>'id');
  end if;
 else
  insert into public.care_member_profiles(member_id,ftf_group,entered_ihf_on,born_again,activity_team,fellowship_group,still_in_church,practical_notes,updated_by)
  values(m,case when upper(coalesce(p_data->>'group','')) in('A','B','C','D') then upper(p_data->>'group') end,nullif(p_data->>'enteredIhfOn','')::date,
   coalesce(nullif(p_data->>'bornAgain',''),'not_recorded'),nullif(btrim(coalesce(p_data->>'activityTeam','')),''),nullif(btrim(coalesce(p_data->>'fellowship','')),''),
   coalesce(nullif(p_data->>'stillInChurch',''),'not_recorded'),
   left(concat_ws(E'\n',nullif(btrim(coalesce(p_data->>'remarks','')),''),case when staff is null and nullif(btrim(coalesce(p_data->>'ftf','')),'') is not null then 'FTF as recorded: '||btrim(p_data->>'ftf') end,
    'On the IHF list; official joining date not confirmed yet.',source_note),2000),actor_id)
  on conflict(member_id) do update set ftf_group=coalesce(public.care_member_profiles.ftf_group,excluded.ftf_group),entered_ihf_on=coalesce(public.care_member_profiles.entered_ihf_on,excluded.entered_ihf_on),
   practical_notes=left(concat_ws(E'\n',public.care_member_profiles.practical_notes,excluded.practical_notes),2000),version=public.care_member_profiles.version+1,updated_by=actor_id,updated_at=now();
  if staff is not null then
   update public.care_journeys set assigned_to=staff where member_id=m and assigned_to is null;
  end if;
  answer:=jsonb_build_object('status',case when decision='existing' then 'matched' else 'created' end,'memberId',m,'ftfLinked',staff is not null);
 end if;
 insert into public.care_journey_events(member_id,actor,action,detail) values(m,actor_id,'imported',jsonb_build_object('kind',p_kind,'file',p_data->>'file','row',p_data->>'row','decision',decision));
 insert into care_private.import_requests values(actor_id,p_request,payload,answer);
 return answer;
end$$;
revoke all on function public.care_import_row(text,jsonb,uuid) from public,anon;
grant execute on function public.care_import_row(text,jsonb,uuid) to authenticated,service_role;
notify pgrst,'reload schema';
commit;
