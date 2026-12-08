-- v4.17: separate recent-convert care, new-member (IHF) profile details, team memberships and
-- Coordinator-only direct joining. Apply after 043. Safe to run more than once. Additive only.
--
-- Journey model (documented in docs/v4.17/REQUIREMENT_MATRIX.md):
--  * Visitor care and new-member (IHF) care stay on the existing care_journeys record. Before official
--    joining it is visitor care; after joining it is new-member care. Visitor history is never removed.
--  * Recent-convert care is NEW and fully separate (care_convert_journeys). It can run at the same time as
--    visitor care or new-member care. It never sets membership, CFC, baptism, or ends visitor care.
--  * One person = one care_members row. Nothing here creates a second record for the same person.
begin;

-- 1. Direct joining (approved: Follow Through Coordinator only, written reason) --------------------
alter table public.care_journeys add column if not exists direct_joining boolean not null default false;
alter table public.care_journeys add column if not exists direct_joining_reason text;

create or replace function public.care_journey_direct_join(p_data jsonb,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid();j public.care_journeys;m uuid;dt date;reason text:=btrim(coalesce(p_data->>'reason',''));
 payload jsonb:=jsonb_build_object('action','direct_join','data',p_data);old care_private.journey_requests;answer jsonb;
begin
 if actor_id is null or not care_private.journey_cap('coordinator') then raise exception 'Only the Follow Through Coordinator can record a direct joining.' using errcode='42501';end if;
 if p_request is null or jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>4000 then raise exception 'Invalid request' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(actor_id::text||p_request::text,0));
 select * into old from care_private.journey_requests where actor=actor_id and request_id=p_request;
 if found then if old.payload<>payload then raise exception 'Request identifier reused with different details.' using errcode='22023';end if;return old.result;end if;
 m:=(p_data->>'memberId')::uuid;dt:=nullif(p_data->>'date','')::date;
 select * into j from public.care_journeys where member_id=m for update;
 if not found or not care_private.journey_visible(m) then raise exception 'This person is outside your assigned journey access.' using errcode='42501';end if;
 if (p_data->>'version')::integer is distinct from j.version then raise exception 'This record changed. Refresh before saving again.' using errcode='40001';end if;
 if j.official_joined_on is not null or j.legacy_member then raise exception 'This person is already an official member.' using errcode='22023';end if;
 if dt is null or dt>(now() at time zone 'Africa/Lagos')::date then raise exception 'Enter the actual joining date (not in the future).' using errcode='22023';end if;
 if length(reason)<10 or length(reason)>1000 then raise exception 'Explain why they joined without a recorded visit (at least 10 letters).' using errcode='22023';end if;
 update public.care_journeys set official_joined_on=dt,confirmed_by=actor_id,care_until=(dt+interval '6 months')::date,direct_joining=true,direct_joining_reason=reason,version=version+1,updated_at=now() where member_id=m;
 update public.care_members set status='member' where id=m;
 insert into public.care_journey_tasks(member_id,due_at,kind,note) values(m,((dt+interval '6 months')::date+time '09:00') at time zone 'Africa/Lagos','care_review','Coordinator review required; never automatically closed.');
 insert into public.care_journey_events(member_id,actor,action,detail) values(m,actor_id,'direct_join',jsonb_build_object('date',dt,'reason',reason));
 answer:=jsonb_build_object('saved',true,'memberId',m,'direct',true,
  'homeCell',case when exists(select 1 from public.hco_member_cells where member_id=m and active) then 'existing' else 'queued' end,
  'cfc',case when exists(select 1 from public.care_journey_cfc where member_id=m) then 'enrolled' else 'waiting' end);
 insert into care_private.journey_requests values(actor_id,p_request,payload,answer);
 return answer;
end$$;

-- 2. New member / IHF profile details -------------------------------------------------------------
create table if not exists public.care_member_profiles(
 member_id uuid primary key references public.care_members(id),
 ftf_group text check(ftf_group is null or ftf_group in('A','B','C','D')),
 entered_ihf_on date,
 born_again text not null default 'not_recorded' check(born_again in('yes','no','not_recorded')),
 activity_team text check(activity_team is null or length(activity_team)<=200),
 fellowship_group text check(fellowship_group is null or length(fellowship_group)<=200),
 still_in_church text not null default 'not_recorded' check(still_in_church in('yes','no','not_recorded')),
 alt_contact text check(alt_contact is null or length(alt_contact)<=300),
 practical_notes text check(practical_notes is null or length(practical_notes)<=2000),
 version integer not null default 1,
 updated_by uuid references auth.users(id),
 updated_at timestamptz not null default now()
);
create table if not exists public.care_member_profile_changes(
 id uuid primary key default gen_random_uuid(), member_id uuid not null references public.care_members(id),
 before jsonb, after jsonb not null, actor uuid not null references auth.users(id), created_at timestamptz not null default now()
);
alter table public.care_member_profiles enable row level security;
alter table public.care_member_profile_changes enable row level security;
revoke all on public.care_member_profiles,public.care_member_profile_changes from public,anon,authenticated;
grant all on public.care_member_profiles,public.care_member_profile_changes to service_role;

create or replace function public.care_member_profile_read(p_member uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not care_private.journey_visible(p_member) then raise exception 'This person is outside your assigned journey access.' using errcode='42501';end if;
 return coalesce((select to_jsonb(p)-'updated_by' from public.care_member_profiles p where p.member_id=p_member),
  jsonb_build_object('member_id',p_member,'born_again','not_recorded','still_in_church','not_recorded','version',0))
  ||jsonb_build_object('direct_joining',(select direct_joining from public.care_journeys where member_id=p_member),
   'direct_joining_reason',(select direct_joining_reason from public.care_journeys where member_id=p_member));
end$$;

create or replace function public.care_member_profile_write(p_member uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid();j public.care_journeys;cur public.care_member_profiles;before jsonb;after jsonb;
 t text;
begin
 if actor_id is null then raise exception 'Not authorized' using errcode='42501';end if;
 select * into j from public.care_journeys where member_id=p_member;
 if not found or not care_private.journey_visible(p_member) or not(care_private.journey_cap('coordinator') or (care_private.journey_cap('friend') and j.assigned_to=actor_id)) then raise exception 'Only the Coordinator or this person''s Friend can change these details.' using errcode='42501';end if;
 if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>6000 then raise exception 'Invalid request' using errcode='22023';end if;
 perform 1 from public.care_members where id=p_member for update;
 select * into cur from public.care_member_profiles where member_id=p_member for update;
 if coalesce(cur.version,0) is distinct from (p_data->>'version')::integer then raise exception 'These details changed. Refresh before saving again.' using errcode='40001';end if;
 foreach t in array array['born_again','still_in_church'] loop
  if coalesce(p_data->>t,'not_recorded') not in('yes','no','not_recorded') then raise exception 'Choose Yes, No or Not recorded.' using errcode='22023';end if;
 end loop;
 if nullif(p_data->>'ftf_group','') is not null and p_data->>'ftf_group' not in('A','B','C','D') then raise exception 'Group must be A, B, C or D.' using errcode='22023';end if;
 if nullif(p_data->>'entered_ihf_on','')::date>(now() at time zone 'Africa/Lagos')::date then raise exception 'The IHF date cannot be in the future.' using errcode='22023';end if;
 before:=to_jsonb(cur);
 insert into public.care_member_profiles(member_id,ftf_group,entered_ihf_on,born_again,activity_team,fellowship_group,still_in_church,alt_contact,practical_notes,version,updated_by,updated_at)
 values(p_member,nullif(p_data->>'ftf_group',''),nullif(p_data->>'entered_ihf_on','')::date,coalesce(nullif(p_data->>'born_again',''),'not_recorded'),
  nullif(btrim(p_data->>'activity_team'),''),nullif(btrim(p_data->>'fellowship_group'),''),coalesce(nullif(p_data->>'still_in_church',''),'not_recorded'),
  nullif(btrim(p_data->>'alt_contact'),''),nullif(btrim(p_data->>'practical_notes'),''),1,actor_id,now())
 on conflict(member_id) do update set ftf_group=excluded.ftf_group,entered_ihf_on=excluded.entered_ihf_on,born_again=excluded.born_again,
  activity_team=excluded.activity_team,fellowship_group=excluded.fellowship_group,still_in_church=excluded.still_in_church,alt_contact=excluded.alt_contact,
  practical_notes=excluded.practical_notes,version=public.care_member_profiles.version+1,updated_by=actor_id,updated_at=now()
 returning to_jsonb(public.care_member_profiles.*) into after;
 insert into public.care_member_profile_changes(member_id,before,after,actor) values(p_member,before,after,actor_id);
 return after-'updated_by';
end$$;

-- 3. Recent-convert care --------------------------------------------------------------------------
create table if not exists public.care_convert_steps(
 step_key text primary key check(step_key ~ '^[a-z0-9_]{2,40}$'),
 label text not null check(length(label) between 2 and 120),
 due_after_days integer not null check(due_after_days between 0 and 365),
 sort integer not null default 0,
 active boolean not null default true,
 approved boolean not null default false,
 updated_by uuid references auth.users(id),
 updated_at timestamptz not null default now()
);
-- Proposed checklist, approved by the church on 8 Dec 2026 ("Follow Through counsellors, proposed checklist").
-- The Coordinator can edit, add or switch off steps; existing ticks are kept.
insert into public.care_convert_steps(step_key,label,due_after_days,sort,approved) values
 ('first_contact','First contact (call or visit)',2,10,true),
 ('week1','Week 1 check-up',7,20,true),
 ('prayer_visit','Prayer and support visit',14,30,true),
 ('week3','Week 3 check-up',21,40,true),
 ('discovery','Invited to discovery / foundation teaching',28,50,true),
 ('week6','Week 6 check-up',42,60,true),
 ('review','Ready for Coordinator review',42,70,true)
on conflict(step_key) do nothing;

create table if not exists public.care_convert_journeys(
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.care_members(id),
 status text not null default 'active' check(status in('active','paused','completed','closed')),
 started_on date not null default (now() at time zone 'Africa/Lagos')::date,
 converted_on date,
 converted_on_exact boolean,
 event_source text check(event_source is null or length(event_source)<=200),
 counsellor_id uuid references public.care_staff(user_id),
 counsellor_name text check(counsellor_name is null or length(counsellor_name)<=120),
 group_label text check(group_label is null or group_label in('A','B','C','D')),
 age_recorded integer check(age_recorded is null or age_recorded between 0 and 120),
 age_recorded_on date,
 source text not null default 'direct' check(source in('direct','import','visitor_record')),
 source_note text check(source_note is null or length(source_note)<=500),
 next_action_on date,
 next_action text check(next_action is null or length(next_action)<=300),
 review_note text,
 completed_on date,
 completed_by uuid references auth.users(id),
 version integer not null default 1,
 created_by uuid references auth.users(id),
 created_at timestamptz not null default now()
);
create unique index if not exists care_convert_one_open on public.care_convert_journeys(member_id) where status in('active','paused');
create index if not exists care_convert_counsellor on public.care_convert_journeys(counsellor_id,status);
create table if not exists public.care_convert_events(
 id uuid primary key default gen_random_uuid(),
 journey_id uuid not null references public.care_convert_journeys(id),
 kind text not null check(kind in('start','checkup','note','step','status','assign','profile')),
 happened_at timestamptz not null default now(),
 method text check(method is null or method in('call','sms','whatsapp','visit','in_church','other')),
 outcome text check(outcome is null or outcome in('reached','no_answer','unreachable','callback','no_further_contact')),
 step_key text references public.care_convert_steps(step_key),
 note text check(note is null or length(note)<=2000),
 detail jsonb not null default '{}'::jsonb,
 actor uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create index if not exists care_convert_events_journey on public.care_convert_events(journey_id,happened_at);
create table if not exists care_private.convert_requests(actor uuid,request_id uuid,payload jsonb not null,result jsonb not null,created_at timestamptz not null default now(),primary key(actor,request_id));
alter table public.care_convert_steps enable row level security;
alter table public.care_convert_journeys enable row level security;
alter table public.care_convert_events enable row level security;
revoke all on public.care_convert_steps,public.care_convert_journeys,public.care_convert_events,care_private.convert_requests from public,anon,authenticated;
grant all on public.care_convert_steps,public.care_convert_journeys,public.care_convert_events,care_private.convert_requests to service_role;

create or replace function care_private.convert_visible(p_counsellor uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (care_private.journey_cap('coordinator') or (care_private.journey_cap('friend') and p_counsellor=auth.uid()))
$$;
revoke all on function care_private.convert_visible(uuid) from public,anon,authenticated;

create or replace function care_private.convert_row(c public.care_convert_journeys) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',c.id,'member_id',c.member_id,'status',c.status,'started_on',c.started_on,'converted_on',c.converted_on,
  'converted_on_exact',c.converted_on_exact,'event_source',c.event_source,'counsellor_id',c.counsellor_id,
  'counsellor',coalesce((select display_name from public.care_staff where user_id=c.counsellor_id),c.counsellor_name),
  'counsellor_name_recorded',c.counsellor_name,'group',c.group_label,'age_recorded',c.age_recorded,'age_recorded_on',c.age_recorded_on,
  'source',c.source,'source_note',c.source_note,'next_action_on',c.next_action_on,'next_action',c.next_action,'review_note',c.review_note,
  'completed_on',c.completed_on,'version',c.version,
  'name',concat_ws(' ',m.other_names,m.surname),'gender',m.gender,'address',m.residential_address,
  'phone',case when coalesce(p.contact_consent,false) then m.phone end,'contact_paused',not coalesce(p.contact_consent,false),
  'official_member',(j.official_joined_on is not null or coalesce(j.legacy_member,false)),'visitor_friend',(select display_name from public.care_staff where user_id=j.assigned_to),
  'last_contact',(select max(happened_at) from public.care_convert_events e where e.journey_id=c.id and e.kind='checkup'),
  'overdue',(c.status='active' and c.next_action_on is not null and c.next_action_on<(now() at time zone 'Africa/Lagos')::date))
 from public.care_members m left join public.care_preferences p on p.member_id=m.id left join public.care_journeys j on j.member_id=m.id where m.id=c.member_id
$$;
revoke all on function care_private.convert_row(public.care_convert_journeys) from public,anon,authenticated;

create or replace function public.care_convert_list(p_filter text default 'mine',p_search text default '') returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare coord boolean:=care_private.journey_cap('coordinator');today date:=(now() at time zone 'Africa/Lagos')::date;
begin
 if auth.uid() is null or not(coord or care_private.journey_cap('friend')) then raise exception 'Not authorized' using errcode='42501';end if;
 if p_filter not in('mine','unassigned','overdue','all','completed') or length(coalesce(p_search,''))>120 then raise exception 'Invalid filter' using errcode='22023';end if;
 if not coord and p_filter in('unassigned','all') then p_filter:='mine';end if;
 return jsonb_build_object('coordinator',coord,'items',coalesce((select jsonb_agg(care_private.convert_row(c) order by c.next_action_on nulls last,c.started_on desc)
  from public.care_convert_journeys c join public.care_members m on m.id=c.member_id
  where m.archived_at is null and care_private.convert_visible(c.counsellor_id)
   and concat_ws(' ',m.other_names,m.surname) ilike '%'||coalesce(p_search,'')||'%'
   and case p_filter
    when 'mine' then c.counsellor_id=auth.uid() and c.status in('active','paused')
    when 'unassigned' then c.counsellor_id is null and c.status in('active','paused')
    when 'overdue' then c.status='active' and c.next_action_on<today
    when 'completed' then c.status in('completed','closed')
    else c.status in('active','paused') end),'[]'::jsonb),
  'counts',jsonb_build_object(
   'mine',(select count(*) from public.care_convert_journeys where counsellor_id=auth.uid() and status in('active','paused')),
   'unassigned',case when coord then (select count(*) from public.care_convert_journeys where counsellor_id is null and status in('active','paused')) end,
   'overdue',(select count(*) from public.care_convert_journeys c where c.status='active' and c.next_action_on<today and care_private.convert_visible(c.counsellor_id))),
  'counsellors',case when coord then coalesce((select jsonb_agg(jsonb_build_object('id',s.user_id,'name',s.display_name) order by s.display_name)
   from public.care_staff s where s.is_active and (s.role='followup_worker' or exists(select 1 from public.care_journey_roles r where r.user_id=s.user_id and r.capability='friend'))
   and not exists(select 1 from public.care_cfc_leaders l where l.user_id=s.user_id)),'[]'::jsonb) end,
  'steps',case when coord then coalesce((select jsonb_agg(jsonb_build_object('key',step_key,'label',label,'days',due_after_days,'sort',sort,'active',active,'approved',approved) order by sort) from public.care_convert_steps),'[]'::jsonb) end);
end$$;

create or replace function public.care_convert_read(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare c public.care_convert_journeys;
begin
 select * into c from public.care_convert_journeys where id=p_id;
 if not found or not care_private.convert_visible(c.counsellor_id) then raise exception 'This person is outside your assigned care.' using errcode='42501';end if;
 return care_private.convert_row(c)||jsonb_build_object(
  'events',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'kind',e.kind,'happened_at',e.happened_at,'method',e.method,'outcome',e.outcome,'step_key',e.step_key,'note',e.note,'detail',e.detail,
    'by',(select display_name from public.care_staff where user_id=e.actor)) order by e.happened_at desc,e.created_at desc) from public.care_convert_events e where e.journey_id=c.id),'[]'::jsonb),
  'steps',coalesce((select jsonb_agg(jsonb_build_object('key',s.step_key,'label',s.label,'due_on',c.started_on+s.due_after_days,'approved',s.approved,
    'done_on',(select max(e.happened_at) from public.care_convert_events e where e.journey_id=c.id and e.kind='step' and e.step_key=s.step_key and coalesce(e.detail->>'undone','false')<>'true'
      and not exists(select 1 from public.care_convert_events u where u.journey_id=c.id and u.kind='step' and u.step_key=s.step_key and u.detail->>'undone'='true' and u.created_at>e.created_at)))
    order by s.sort) from public.care_convert_steps s where s.active),'[]'::jsonb));
end$$;

-- Possible matches before creating a new person (several signals; never merges automatically).
create or replace function public.care_convert_matches(p_phone text,p_first text,p_last text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare ph text:=care_private.normalize_phone(nullif(btrim(coalesce(p_phone,'')),''));
begin
 if auth.uid() is null or not(care_private.journey_cap('coordinator') or care_private.journey_cap('friend')) then raise exception 'Not authorized' using errcode='42501';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',concat_ws(' ',m.other_names,m.surname),'status',m.status,
   'same_phone',(ph is not null and m.phone=ph),'same_name',(lower(btrim(m.surname))=lower(btrim(coalesce(p_last,''))) and lower(btrim(m.other_names))=lower(btrim(coalesce(p_first,'')))),
   'open_convert_care',exists(select 1 from public.care_convert_journeys c where c.member_id=m.id and c.status in('active','paused'))))
  from (select * from public.care_members where archived_at is null and ((ph is not null and phone=ph) or (length(btrim(coalesce(p_last,'')))>=2 and lower(btrim(surname))=lower(btrim(p_last)) and lower(btrim(other_names))=lower(btrim(coalesce(p_first,''))))) limit 10) m),'[]'::jsonb);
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

-- 4. Teams -------------------------------------------------------------------------------------
create table if not exists public.care_team_members(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.care_staff(user_id),
 team text not null check(team in('visitation','follow_through')),
 active boolean not null default true,
 available boolean not null default true,
 note text check(note is null or length(note)<=300),
 added_by uuid references auth.users(id), added_at timestamptz not null default now(),
 ended_by uuid references auth.users(id), ended_at timestamptz
);
create unique index if not exists care_team_one_active on public.care_team_members(user_id,team) where active;
alter table public.care_team_members enable row level security;
revoke all on public.care_team_members from public,anon,authenticated;
grant all on public.care_team_members to service_role;
-- Existing Friends are on the Follow Through team. Nobody gains or loses access from this table:
-- access is still decided by care_staff + care_journey_roles + assignment.
insert into public.care_team_members(user_id,team)
select s.user_id,'follow_through' from public.care_staff s
where s.is_active and (s.role='followup_worker' or exists(select 1 from public.care_journey_roles r where r.user_id=s.user_id and r.capability='friend'))
 and not exists(select 1 from public.care_cfc_leaders l where l.user_id=s.user_id)
 and not exists(select 1 from public.care_team_members t where t.user_id=s.user_id and t.team='follow_through' and t.active)
on conflict do nothing;

create or replace function public.care_team_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Africa/Lagos')::date;
begin
 if auth.uid() is null or not care_private.journey_cap('coordinator') then raise exception 'Follow Through Coordinator access required.' using errcode='42501';end if;
 return jsonb_build_object('workers',coalesce((select jsonb_agg(w order by w->>'name') from (
  select jsonb_build_object('id',s.user_id,'name',s.display_name,'role',s.role,
   'teams',coalesce((select jsonb_agg(jsonb_build_object('team',t.team,'available',t.available,'since',t.added_at)) from public.care_team_members t where t.user_id=s.user_id and t.active),'[]'::jsonb),
   'visitors',(select count(*) from public.care_journeys j join public.care_members m on m.id=j.member_id and m.archived_at is null where j.assigned_to=s.user_id and j.official_joined_on is null and not j.legacy_member),
   'new_members',(select count(*) from public.care_journeys j join public.care_members m on m.id=j.member_id and m.archived_at is null where j.assigned_to=s.user_id and j.official_joined_on is not null and j.care_status='ongoing'),
   'converts',(select count(*) from public.care_convert_journeys c where c.counsellor_id=s.user_id and c.status in('active','paused')),
   'overdue',(select count(*) from public.care_journey_tasks k join public.care_journeys j on j.member_id=k.member_id where j.assigned_to=s.user_id and k.status='open' and k.due_at<now())
     +(select count(*) from public.care_convert_journeys c where c.counsellor_id=s.user_id and c.status='active' and c.next_action_on<today)) w
  from public.care_staff s where s.is_active and not exists(select 1 from public.care_cfc_leaders l where l.user_id=s.user_id)
   and (s.role='followup_worker' or exists(select 1 from public.care_journey_roles r where r.user_id=s.user_id) or exists(select 1 from public.care_team_members t where t.user_id=s.user_id and t.active))) x),'[]'::jsonb),
  'unassigned',jsonb_build_object(
   'visitors',(select count(*) from public.care_journeys j join public.care_members m on m.id=j.member_id and m.archived_at is null where j.assigned_to is null and j.official_joined_on is null and not j.legacy_member and j.followup_state='active'),
   'new_members',(select count(*) from public.care_journeys j join public.care_members m on m.id=j.member_id and m.archived_at is null where j.assigned_to is null and j.official_joined_on is not null and j.care_status='ongoing'),
   'converts',(select count(*) from public.care_convert_journeys where counsellor_id is null and status in('active','paused'))),
  'history',coalesce((select jsonb_agg(jsonb_build_object('name',s.display_name,'team',t.team,'added_at',t.added_at,'ended_at',t.ended_at,'available',t.available,
    'by',(select display_name from public.care_staff where user_id=coalesce(t.ended_by,t.added_by))) order by coalesce(t.ended_at,t.added_at) desc)
   from (select * from public.care_team_members order by coalesce(ended_at,added_at) desc limit 100) t join public.care_staff s on s.user_id=t.user_id),'[]'::jsonb));
end$$;

create or replace function public.care_team_write(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid();u uuid:=(p_data->>'userId')::uuid;t text:=p_data->>'team';
begin
 if actor_id is null or not care_private.journey_cap('coordinator') then raise exception 'Follow Through Coordinator access required.' using errcode='42501';end if;
 if t not in('visitation','follow_through') then raise exception 'Choose Visitation or Follow Through.' using errcode='22023';end if;
 if not exists(select 1 from public.care_staff where user_id=u and is_active) then raise exception 'Choose an active account.' using errcode='22023';end if;
 if exists(select 1 from public.care_cfc_leaders where user_id=u) then raise exception 'CFC-only accounts cannot join care teams.' using errcode='22023';end if;
 if p_action='add' then
  insert into public.care_team_members(user_id,team,added_by,note) values(u,t,actor_id,nullif(btrim(coalesce(p_data->>'note','')),'')) on conflict do nothing;
 elsif p_action='end' then
  update public.care_team_members set active=false,ended_by=actor_id,ended_at=now() where user_id=u and team=t and active;
 elsif p_action='availability' then
  if jsonb_typeof(p_data->'available') is distinct from 'boolean' then raise exception 'Choose available or away.' using errcode='22023';end if;
  update public.care_team_members set available=(p_data->>'available')::boolean,note=nullif(btrim(coalesce(p_data->>'note','')),'') where user_id=u and team=t and active;
  if not found then raise exception 'They are not on that team.' using errcode='22023';end if;
 else raise exception 'Unknown action.' using errcode='22023';
 end if;
 return jsonb_build_object('saved',true);
end$$;

revoke all on function public.care_journey_direct_join(jsonb,uuid),public.care_member_profile_read(uuid),public.care_member_profile_write(uuid,jsonb),
 public.care_convert_list(text,text),public.care_convert_read(uuid),public.care_convert_matches(text,text,text),public.care_convert_write(text,jsonb,uuid),
 public.care_team_read(),public.care_team_write(text,jsonb) from public,anon;
grant execute on function public.care_journey_direct_join(jsonb,uuid),public.care_member_profile_read(uuid),public.care_member_profile_write(uuid,jsonb),
 public.care_convert_list(text,text),public.care_convert_read(uuid),public.care_convert_matches(text,text,text),public.care_convert_write(text,jsonb,uuid),
 public.care_team_read(),public.care_team_write(text,jsonb) to authenticated,service_role;
notify pgrst,'reload schema';
commit;
