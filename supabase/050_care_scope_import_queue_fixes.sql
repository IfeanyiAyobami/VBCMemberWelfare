-- v4.18.1 review fixes. Apply AFTER 049, as one whole file. Safe to rerun.
-- Existing migrations, signatures, grants, credentials and PINs stay unchanged.
-- Friends can register new converts and select existing people already assigned to their care.
-- A Coordinator handles people outside that scope. Duplicate matching follows the same scope.
-- IHF imports fill unknown fields; conflicting known answers reject the whole row with a clear error.
-- Backfill Home Cell placement for earlier official joinings with no active cell and no queue history.
-- No cell is selected, no joining date invented and no existing queue decision reopened.
begin;
create or replace function public.care_convert_matches(p_phone text,p_first text,p_last text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare ph text:=care_private.normalize_phone(nullif(btrim(coalesce(p_phone,'')),''));
begin
 if auth.uid() is null or not(care_private.journey_cap('coordinator') or care_private.journey_cap('friend')) then raise exception 'Not authorized' using errcode='42501';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',concat_ws(' ',m.other_names,m.surname),'status',m.status,
   'same_phone',(ph is not null and m.phone=ph),'same_name',(lower(btrim(m.surname))=lower(btrim(coalesce(p_last,''))) and lower(btrim(m.other_names))=lower(btrim(coalesce(p_first,'')))),
   'open_convert_care',exists(select 1 from public.care_convert_journeys c where c.member_id=m.id and c.status in('active','paused'))))
  from (select * from public.care_members where archived_at is null and (care_private.journey_cap('coordinator') or exists(select 1 from public.care_journeys j where j.member_id=care_members.id and j.assigned_to=auth.uid()) or exists(select 1 from public.care_convert_journeys c where c.member_id=care_members.id and c.counsellor_id=auth.uid())) and ((ph is not null and phone=ph) or (length(btrim(coalesce(p_last,'')))>=2 and lower(btrim(surname))=lower(btrim(p_last)) and lower(btrim(other_names))=lower(btrim(coalesce(p_first,''))))) limit 10) m),'[]'::jsonb);
end$$;


create or replace function public.care_convert_write(p_action text,p_data jsonb,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid();coord boolean:=care_private.journey_cap('coordinator');friend boolean:=care_private.journey_cap('friend');
 payload jsonb:=jsonb_build_object('action',p_action,'data',p_data);old care_private.convert_requests;c public.care_convert_journeys;
 m uuid;ph text;answer jsonb;today date:=(now() at time zone 'Africa/Lagos')::date;at_time timestamptz;pref public.care_preferences;k text;note text:=nullif(btrim(coalesce(p_data->>'note','')),'');
 counsellor uuid;
begin
 if actor_id is null or not(coord or friend) then raise exception 'Not authorized' using errcode='42501';end if;
 if p_request is null or p_action is null or jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>8000 or length(coalesce(note,''))>2000 then raise exception 'Invalid request' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(actor_id::text||p_request::text,7));
 select * into old from care_private.convert_requests where actor=actor_id and request_id=p_request;
 if found then if old.payload<>payload then raise exception 'Request identifier reused with different details.' using errcode='22023';end if;return old.result;end if;

 if p_action='start' then
  m:=nullif(p_data->>'memberId','')::uuid;
  if m is null then
   -- New person. Explicit contact choice is required: consent is never assumed.
   if length(btrim(coalesce(p_data->>'first','')))<1 or length(btrim(coalesce(p_data->>'last','')))<1 then raise exception 'Enter their first name and surname.' using errcode='22023';end if;
   if jsonb_typeof(p_data->'contactConsent') is distinct from 'boolean' then raise exception 'Choose whether they agreed to be contacted.' using errcode='22023';end if;
   ph:=care_private.normalize_phone(nullif(btrim(coalesce(p_data->>'phone','')),''));
   perform pg_advisory_xact_lock(hashtextextended(coalesce(ph,''),18018));
   if ph is not null and exists(select 1 from public.care_members where phone=ph) then
    if coalesce((p_data->>'sharedPhone')::boolean,false) is not true then raise exception 'Someone already uses this phone number. Choose that person if it is them, or save as a different person who shares the phone.' using errcode='23505';end if;
    ph:=null; -- shared phone kept in the profile's other contact, never on two records
   end if;
   insert into public.care_members(other_names,surname,phone,status,gender,residential_address,joined_on,created_by)
   values(btrim(p_data->>'first'),btrim(p_data->>'last'),ph,'visitor',nullif(p_data->>'gender',''),nullif(btrim(coalesce(p_data->>'address','')),''),today,actor_id) returning id into m;
   update public.care_preferences set contact_consent=(p_data->>'contactConsent')::boolean,source='admin',evidence_note='Recent-convert registration',updated_at=now() where member_id=m;
   if coalesce((p_data->>'sharedPhone')::boolean,false) and nullif(btrim(coalesce(p_data->>'phone','')),'') is not null then
    insert into public.care_member_profiles(member_id,alt_contact,updated_by) values(m,'Shares phone '||btrim(p_data->>'phone'),actor_id)
    on conflict(member_id) do update set alt_contact=coalesce(public.care_member_profiles.alt_contact||'; ','')||'Shares phone '||btrim(p_data->>'phone');
   end if;
  elsif not coord and not (
   exists(select 1 from public.care_journeys j where j.member_id=m and j.assigned_to=actor_id)
   or exists(select 1 from public.care_convert_journeys assigned_convert where assigned_convert.member_id=m and assigned_convert.counsellor_id=actor_id)
  ) then raise exception 'This person is outside your assigned care. Ask the Coordinator to register or assign them.' using errcode='42501';
  elsif not exists(select 1 from public.care_members where id=m and archived_at is null) then raise exception 'Select a current person record.' using errcode='22023';
  end if;
  if exists(select 1 from public.care_convert_journeys where member_id=m and status in('active','paused')) then raise exception 'This person already has open convert care.' using errcode='23505';end if;
  if nullif(p_data->>'convertedOn','')::date>today then raise exception 'The conversion date cannot be in the future.' using errcode='22023';end if;
  counsellor:=case when coord then nullif(p_data->>'counsellorId','')::uuid else actor_id end;
  if counsellor is not null and not exists(select 1 from public.care_staff s where s.user_id=counsellor and s.is_active and (s.role in('administrator','followup_worker') or exists(select 1 from public.care_journey_roles r where r.user_id=counsellor and r.capability in('friend','coordinator')))) then raise exception 'Choose an active Follow Through counsellor.' using errcode='22023';end if;
  insert into public.care_convert_journeys(member_id,converted_on,converted_on_exact,event_source,counsellor_id,counsellor_name,group_label,age_recorded,age_recorded_on,source,source_note,next_action_on,next_action,created_by)
  values(m,nullif(p_data->>'convertedOn','')::date,case when jsonb_typeof(p_data->'convertedOnExact')='boolean' then (p_data->>'convertedOnExact')::boolean end,
   nullif(btrim(coalesce(p_data->>'eventSource','')),''),counsellor,nullif(btrim(coalesce(p_data->>'counsellorName','')),''),nullif(p_data->>'group',''),
   nullif(p_data->>'age','')::integer,case when nullif(p_data->>'age','') is not null then today end,
   case when p_data->>'source' in('import','visitor_record') then p_data->>'source' else 'direct' end,nullif(btrim(coalesce(p_data->>'sourceNote','')),''),
   today+(select coalesce(min(due_after_days),2) from public.care_convert_steps where active),
   (select label from public.care_convert_steps where active order by sort limit 1),actor_id) returning * into c;
  insert into public.care_convert_events(journey_id,kind,note,detail,actor) values(c.id,'start',note,jsonb_build_object('source',c.source),actor_id);
  answer:=jsonb_build_object('saved',true,'id',c.id,'memberId',m);
  insert into care_private.convert_requests(actor,request_id,payload,result) values(actor_id,p_request,payload,answer);
  return answer;
 end if;

 if p_action='steps_config' then
  if not coord then raise exception 'Only the Follow Through Coordinator can change the checklist.' using errcode='42501';end if;
  if jsonb_typeof(p_data->'steps') is distinct from 'array' or jsonb_array_length(p_data->'steps') not between 1 and 30 then raise exception 'Give between 1 and 30 steps.' using errcode='22023';end if;
  insert into public.care_convert_steps(step_key,label,due_after_days,sort,active,approved,updated_by,updated_at)
  select s->>'key',btrim(s->>'label'),(s->>'days')::integer,(s->>'sort')::integer,coalesce((s->>'active')::boolean,true),true,actor_id,now() from jsonb_array_elements(p_data->'steps') s
  on conflict(step_key) do update set label=excluded.label,due_after_days=excluded.due_after_days,sort=excluded.sort,active=excluded.active,approved=true,updated_by=actor_id,updated_at=now();
  answer:=jsonb_build_object('saved',true);
  insert into care_private.convert_requests(actor,request_id,payload,result) values(actor_id,p_request,payload,answer);
  return answer;
 end if;

 select * into c from public.care_convert_journeys where id=(p_data->>'id')::uuid for update;
 if not found or not care_private.convert_visible(c.counsellor_id) then raise exception 'This person is outside your assigned care.' using errcode='42501';end if;
 if (p_data->>'version')::integer is distinct from c.version then raise exception 'This record changed. Refresh before saving again.' using errcode='40001';end if;
 m:=c.member_id;
 if p_action='assign' then
  if not coord then raise exception 'Only the Coordinator assigns counsellors.' using errcode='42501';end if;
  counsellor:=nullif(p_data->>'counsellorId','')::uuid;
  if counsellor is not null and not exists(select 1 from public.care_staff s where s.user_id=counsellor and s.is_active and (s.role in('administrator','followup_worker') or exists(select 1 from public.care_journey_roles r where r.user_id=counsellor and r.capability in('friend','coordinator')))) then raise exception 'Choose an active Follow Through counsellor.' using errcode='22023';end if;
  insert into public.care_convert_events(journey_id,kind,note,detail,actor) values(c.id,'assign',note,jsonb_build_object('from',c.counsellor_id,'to',counsellor),actor_id);
  update public.care_convert_journeys set counsellor_id=counsellor,version=version+1 where id=c.id;
 elsif p_action='checkup' then
  if c.status<>'active' then raise exception 'Resume this care before recording a check-up.' using errcode='22023';end if;
  at_time:=(p_data->>'happenedAt')::timestamptz;
  if at_time is null or at_time>now()+interval '1 minute' then raise exception 'Enter when it actually happened, not a future time.' using errcode='22023';end if;
  if coalesce(p_data->>'method','') not in('call','sms','whatsapp','visit','in_church','other') or coalesce(p_data->>'outcome','') not in('reached','no_answer','unreachable','callback','no_further_contact') then raise exception 'Choose how you contacted them and what happened.' using errcode='22023';end if;
  select * into pref from public.care_preferences where member_id=m for update;
  if not coalesce(pref.contact_consent,false) and p_data->>'outcome' not in('no_further_contact') and p_data->>'method' not in('in_church') then raise exception 'Contact is paused for this person. You can still record seeing them in church.' using errcode='22023';end if;
  if nullif(p_data->>'nextOn','')::date<=today then raise exception 'The next check-up must be after today.' using errcode='22023';end if;
  if p_data->>'outcome'='no_further_contact' then
   if note is null then raise exception 'Write down their request to stop contact.' using errcode='22023';end if;
   foreach k in array array['contact_consent','email_opt_in','sms_opt_in','celebrations_opt_in','programmes_opt_in','newsletters_opt_in'] loop
    insert into public.care_consent_events(member_id,preference,previous_value,new_value,source,policy_version,evidence_note,recorded_by) values(m,k,(to_jsonb(pref)->>k)::boolean,false,'admin',coalesce(pref.policy_version,'v1'),note,actor_id);
   end loop;
   update public.care_preferences set contact_consent=false,email_opt_in=false,sms_opt_in=false,celebrations_opt_in=false,programmes_opt_in=false,newsletters_opt_in=false,source='admin',evidence_note=note,updated_at=now() where member_id=m;
  end if;
  insert into public.care_convert_events(journey_id,kind,happened_at,method,outcome,note,actor) values(c.id,'checkup',at_time,p_data->>'method',p_data->>'outcome',note,actor_id);
  update public.care_convert_journeys set next_action_on=case when p_data->>'outcome'='no_further_contact' then null else coalesce(nullif(p_data->>'nextOn','')::date,next_action_on) end,
   next_action=coalesce(nullif(btrim(coalesce(p_data->>'nextAction','')),''),next_action),version=version+1 where id=c.id;
 elsif p_action='step' then
  if not exists(select 1 from public.care_convert_steps where step_key=p_data->>'step' and active) then raise exception 'Unknown checklist step.' using errcode='22023';end if;
  insert into public.care_convert_events(journey_id,kind,step_key,happened_at,note,detail,actor) values(c.id,'step',p_data->>'step',coalesce(nullif(p_data->>'date','')::date,today)::timestamp at time zone 'Africa/Lagos',note,jsonb_build_object('undone',coalesce((p_data->>'undo')::boolean,false)),actor_id);
  update public.care_convert_journeys set version=version+1 where id=c.id;
 elsif p_action='note' then
  if note is null then raise exception 'Write the note first.' using errcode='22023';end if;
  insert into public.care_convert_events(journey_id,kind,note,actor) values(c.id,'note',note,actor_id);
  update public.care_convert_journeys set version=version+1 where id=c.id;
 elsif p_action='profile' then
  if nullif(p_data->>'convertedOn','')::date>today then raise exception 'The conversion date cannot be in the future.' using errcode='22023';end if;
  if nullif(p_data->>'group','') is not null and p_data->>'group' not in('A','B','C','D') then raise exception 'Group must be A, B, C or D.' using errcode='22023';end if;
  insert into public.care_convert_events(journey_id,kind,detail,actor) values(c.id,'profile',jsonb_build_object('before',jsonb_build_object('converted_on',c.converted_on,'exact',c.converted_on_exact,'event',c.event_source,'group',c.group_label,'age',c.age_recorded)),actor_id);
  update public.care_convert_journeys set converted_on=nullif(p_data->>'convertedOn','')::date,
   converted_on_exact=case when jsonb_typeof(p_data->'convertedOnExact')='boolean' then (p_data->>'convertedOnExact')::boolean end,
   event_source=nullif(btrim(coalesce(p_data->>'eventSource','')),''),group_label=nullif(p_data->>'group',''),
   age_recorded=nullif(p_data->>'age','')::integer,age_recorded_on=case when nullif(p_data->>'age','') is distinct from age_recorded::text then case when nullif(p_data->>'age','') is null then null else today end else age_recorded_on end,
   next_action_on=case when p_data ? 'nextOn' then nullif(p_data->>'nextOn','')::date else next_action_on end,
   next_action=case when p_data ? 'nextAction' then nullif(btrim(coalesce(p_data->>'nextAction','')),'') else next_action end,
   version=version+1 where id=c.id;
 elsif p_action='status' then
  if coalesce(p_data->>'status','') not in('active','paused','completed','closed') then raise exception 'Choose a status.' using errcode='22023';end if;
  if p_data->>'status' in('completed','closed') and not coord then raise exception 'Only the Coordinator completes or closes convert care.' using errcode='42501';end if;
  if p_data->>'status' in('completed','closed','paused') and coalesce(length(note),0)<5 then raise exception 'Write a short reason or review note.' using errcode='22023';end if;
  if p_data->>'status'='active' and c.status in('completed','closed') and exists(select 1 from public.care_convert_journeys where member_id=m and status in('active','paused') and id<>c.id) then raise exception 'This person already has open convert care.' using errcode='23505';end if;
  insert into public.care_convert_events(journey_id,kind,note,detail,actor) values(c.id,'status',note,jsonb_build_object('from',c.status,'to',p_data->>'status'),actor_id);
  update public.care_convert_journeys set status=p_data->>'status',review_note=case when p_data->>'status' in('completed','closed') then note else review_note end,
   completed_on=case when p_data->>'status' in('completed','closed') then today else null end,completed_by=case when p_data->>'status' in('completed','closed') then actor_id else null end,version=version+1 where id=c.id;
 else raise exception 'Unknown action.' using errcode='22023';
 end if;
 answer:=jsonb_build_object('saved',true,'id',c.id,'memberId',m);
 insert into care_private.convert_requests(actor,request_id,payload,result) values(actor_id,p_request,payload,answer);
 return answer;
end$$;

create or replace function public.care_import_row(p_kind text,p_data jsonb,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid();payload jsonb:=jsonb_build_object('kind',p_kind,'data',p_data);old care_private.import_requests;
 m uuid;ph text;staff uuid;answer jsonb;today date:=(now() at time zone 'Africa/Lagos')::date;decision text:=coalesce(p_data->>'decision','new');
 source_note text;cj jsonb;existing_profile public.care_member_profiles;field record;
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
  -- Serialize matched imports for one person. Never overwrite a known answer or silently drop a conflicting one.
  perform pg_advisory_xact_lock(hashtextextended(m::text,18050));
  select * into existing_profile from public.care_member_profiles where member_id=m for update;
  if found then
   for field in select * from (values
    ('FTF group',existing_profile.ftf_group,case when upper(coalesce(p_data->>'group','')) in('A','B','C','D') then upper(p_data->>'group') end),
    ('IHF entry date',existing_profile.entered_ihf_on::text,nullif(p_data->>'enteredIhfOn','')),
    ('born-again status',nullif(existing_profile.born_again,'not_recorded'),nullif(nullif(p_data->>'bornAgain',''),'not_recorded')),
    ('activity team',nullif(btrim(existing_profile.activity_team),''),nullif(btrim(p_data->>'activityTeam'),'')),
    ('fellowship group',nullif(btrim(existing_profile.fellowship_group),''),nullif(btrim(p_data->>'fellowship'),'')),
    ('still in church',nullif(existing_profile.still_in_church,'not_recorded'),nullif(nullif(p_data->>'stillInChurch',''),'not_recorded'))
   ) as fields(label,previous,incoming) loop
    if field.previous is not null and field.incoming is not null and field.previous<>field.incoming then
     raise exception 'Existing % differs from this import. Review the person and correct the row before retrying.',field.label using errcode='22023';
    end if;
   end loop;
  end if;
  insert into public.care_member_profiles(member_id,ftf_group,entered_ihf_on,born_again,activity_team,fellowship_group,still_in_church,practical_notes,updated_by)
  values(m,case when upper(coalesce(p_data->>'group','')) in('A','B','C','D') then upper(p_data->>'group') end,nullif(p_data->>'enteredIhfOn','')::date,
   coalesce(nullif(p_data->>'bornAgain',''),'not_recorded'),nullif(btrim(coalesce(p_data->>'activityTeam','')),''),nullif(btrim(coalesce(p_data->>'fellowship','')),''),
   coalesce(nullif(p_data->>'stillInChurch',''),'not_recorded'),
   left(concat_ws(E'\n',nullif(btrim(coalesce(p_data->>'remarks','')),''),case when staff is null and nullif(btrim(coalesce(p_data->>'ftf','')),'') is not null then 'FTF as recorded: '||btrim(p_data->>'ftf') end,
    'On the IHF list; official joining date not confirmed yet.',source_note),2000),actor_id)
  on conflict(member_id) do update set ftf_group=coalesce(public.care_member_profiles.ftf_group,excluded.ftf_group),entered_ihf_on=coalesce(public.care_member_profiles.entered_ihf_on,excluded.entered_ihf_on),
   born_again=case when public.care_member_profiles.born_again='not_recorded' then excluded.born_again else public.care_member_profiles.born_again end,
   activity_team=coalesce(nullif(btrim(public.care_member_profiles.activity_team),''),excluded.activity_team),
   fellowship_group=coalesce(nullif(btrim(public.care_member_profiles.fellowship_group),''),excluded.fellowship_group),
   still_in_church=case when public.care_member_profiles.still_in_church='not_recorded' then excluded.still_in_church else public.care_member_profiles.still_in_church end,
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

-- Queue only genuinely missing placements. Keep all existing decisions and active memberships.
insert into public.hco_assignment_queue(member_id,source,joined_on,note)
select j.member_id,'official_joining',j.official_joined_on,'Earlier official joining: awaiting Home Cell placement.'
from public.care_journeys j join public.care_members m on m.id=j.member_id
where j.official_joined_on is not null and m.archived_at is null
 and not exists(select 1 from public.hco_member_cells mc where mc.member_id=j.member_id and mc.active)
 and not exists(select 1 from public.hco_assignment_queue q where q.member_id=j.member_id)
on conflict do nothing;

-- Reaffirm existing grants. No new role or dashboard access is introduced.
revoke all on function public.care_convert_matches(text,text,text),public.care_convert_write(text,jsonb,uuid),public.care_import_row(text,jsonb,uuid) from public,anon;
grant execute on function public.care_convert_matches(text,text,text),public.care_convert_write(text,jsonb,uuid),public.care_import_row(text,jsonb,uuid) to authenticated,service_role;
notify pgrst,'reload schema';
commit;
