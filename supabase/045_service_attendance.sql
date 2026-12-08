-- v4.17: Home Cell leaders record their members' attendance at church services and outreach,
-- separately from the weekly Home Cell meeting. Apply after 044. Safe to run more than once. Additive.
--
-- Kinds and their dates (Africa/Lagos calendar dates):
--   sunday               every Sunday
--   tuesday              every Tuesday   (separate from Thursday)
--   thursday             every Thursday  (separate from Tuesday)
--   leadership_training  third Saturday of the month (day 15-21)
--   cell_evangelism      fifth Sunday, only in months that have one (day 29-31)
--   door_to_door         monthly; the Home Cell Coordinator sets the actual date
-- The Coordinator can add a one-off date (for example a rescheduled training) or cancel a date.
-- Rules agreed 8 Dec 2026: Cell Leaders record every kind for their own members; "Late" is not used;
-- a cancelled session is kept but never counted; no mark = "Not recorded", never "Absent".
begin;

create table if not exists public.hco_service_dates(
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in('sunday','tuesday','thursday','leadership_training','cell_evangelism','door_to_door')),
 service_date date not null,
 cancelled boolean not null default false,
 replaces_date date,
 note text check(note is null or length(note)<=300),
 set_by uuid references auth.users(id),
 updated_at timestamptz not null default now(),
 unique(kind,service_date)
);
create table if not exists public.hco_service_sessions(
 id uuid primary key default gen_random_uuid(),
 cell_id uuid not null references public.hco_cells(id),
 kind text not null check(kind in('sunday','tuesday','thursday','leadership_training','cell_evangelism','door_to_door')),
 session_date date not null,
 status text not null default 'held' check(status in('held','cancelled')),
 note text check(note is null or length(note)<=1000),
 version integer not null default 1,
 created_by uuid references auth.users(id), created_at timestamptz not null default now(),
 updated_by uuid references auth.users(id), updated_at timestamptz not null default now(),
 unique(cell_id,kind,session_date)
);
create table if not exists public.hco_service_attendance(
 session_id uuid not null references public.hco_service_sessions(id),
 member_id uuid not null references public.care_members(id),
 status text not null check(status in('present','absent')),
 recorded_by uuid references auth.users(id),
 updated_at timestamptz not null default now(),
 primary key(session_id,member_id)
);
create table if not exists public.hco_service_changes(
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null references public.hco_service_sessions(id),
 member_id uuid references public.care_members(id),
 field text not null check(field in('mark','status','note')),
 before text, after text,
 reason text check(reason is null or length(reason)<=500),
 actor uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create index if not exists hco_service_sessions_date on public.hco_service_sessions(session_date,kind);
create index if not exists hco_service_attendance_member on public.hco_service_attendance(member_id);
alter table public.hco_service_dates enable row level security;
alter table public.hco_service_sessions enable row level security;
alter table public.hco_service_attendance enable row level security;
alter table public.hco_service_changes enable row level security;
revoke all on public.hco_service_dates,public.hco_service_sessions,public.hco_service_attendance,public.hco_service_changes from public,anon,authenticated;
grant all on public.hco_service_dates,public.hco_service_sessions,public.hco_service_attendance,public.hco_service_changes to service_role;

-- Calendar rule. Overrides: a cancelled row removes a regular date; a non-cancelled row adds a date.
create or replace function care_private.hco_service_regular(p_kind text,p_date date) returns boolean
language sql immutable set search_path='' as $$
 select case p_kind
  when 'sunday' then extract(dow from p_date)=0
  when 'tuesday' then extract(dow from p_date)=2
  when 'thursday' then extract(dow from p_date)=4
  when 'leadership_training' then extract(dow from p_date)=6 and extract(day from p_date) between 15 and 21
  when 'cell_evangelism' then extract(dow from p_date)=0 and extract(day from p_date)>=29
  else false end
$$;
create or replace function care_private.hco_service_date_ok(p_kind text,p_date date) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select not cancelled from public.hco_service_dates where kind=p_kind and service_date=p_date),care_private.hco_service_regular(p_kind,p_date))
$$;
create or replace function care_private.hco_service_access(p_actor uuid,p_cell uuid) returns text
language plpgsql stable security definer set search_path='' as $$
declare a uuid;
begin
 if not exists(select 1 from auth.users where id=p_actor) or exists(select 1 from public.hco_access where user_id=p_actor and suspended_at is not null) then return null;end if;
 if exists(select 1 from public.hco_cell_logins where leader_user_id=p_actor) and not public.hco_cell_login_sync(p_actor) then return null;end if;
 if exists(select 1 from public.care_staff where user_id=p_actor and role='administrator' and is_active) or exists(select 1 from public.hco_assignments where user_id=p_actor and active and role='church_admin') then return 'admin';end if;
 if exists(select 1 from public.hco_assignments where user_id=p_actor and active and role='coordinator') then return 'coordinator';end if;
 select area_id into a from public.hco_cells where id=p_cell;
 if exists(select 1 from public.hco_assignments where user_id=p_actor and active and role='area_leader' and area_id=a) then return 'area';end if;
 if exists(select 1 from public.hco_assignments where user_id=p_actor and active and role='cell_leader' and cell_id=p_cell) then return 'cell';end if;
 return null;
end$$;
revoke all on function care_private.hco_service_regular(text,date),care_private.hco_service_date_ok(text,date),care_private.hco_service_access(uuid,uuid) from public,anon,authenticated;

-- Valid dates in a window, for pickers and reports.
create or replace function care_private.hco_service_calendar(p_from date,p_to date) returns table(kind text,service_date date)
language sql stable security definer set search_path='' as $$
 select k.kind,d::date from unnest(array['sunday','tuesday','thursday','leadership_training','cell_evangelism','door_to_door']) k(kind)
 cross join generate_series(p_from,p_to,interval '1 day') d
 where care_private.hco_service_date_ok(k.kind,d::date)
$$;
revoke all on function care_private.hco_service_calendar(date,date) from public,anon,authenticated;

create or replace function public.hco_service_read(p_actor uuid,p_cell uuid,p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare acc text:=care_private.hco_service_access(p_actor,p_cell);today date:=(now() at time zone 'Africa/Lagos')::date;
begin
 if acc is null then raise exception 'HCO_ACCESS_DENIED' using errcode='42501';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>400 then raise exception 'HCO_INVALID_RANGE' using errcode='22023';end if;
 return jsonb_build_object('access',acc,'today',today,
  'dates',coalesce((select jsonb_agg(jsonb_build_object('kind',c.kind,'date',c.service_date) order by c.service_date desc,c.kind) from care_private.hco_service_calendar(p_from,least(p_to,today)) c),'[]'::jsonb),
  'sessions',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'kind',s.kind,'date',s.session_date,'status',s.status,'note',s.note,'version',s.version,'updated_at',s.updated_at,
    'marks',coalesce((select jsonb_object_agg(a.member_id,a.status) from public.hco_service_attendance a where a.session_id=s.id),'{}'::jsonb)) order by s.session_date desc)
   from public.hco_service_sessions s where s.cell_id=p_cell and s.session_date between p_from and p_to),'[]'::jsonb),
  -- Current members plus anyone already marked in this window (kept after a transfer).
  'members',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',concat_ws(' ',m.other_names,m.surname),'current',x.current,'joined_at',x.joined_at,'left_at',x.left_at) order by m.other_names,m.surname)
   from (select mc.member_id,bool_or(mc.active) current,min(mc.joined_at) joined_at,max(mc.left_at) left_at from public.hco_member_cells mc where mc.cell_id=p_cell group by mc.member_id) x
   join public.care_members m on m.id=x.member_id and m.archived_at is null
   where x.current or exists(select 1 from public.hco_service_attendance a join public.hco_service_sessions s on s.id=a.session_id where s.cell_id=p_cell and a.member_id=x.member_id and s.session_date between p_from and p_to)),'[]'::jsonb));
end$$;

-- p_data: {cell_id, kind, date, status, note, version (0 = new), marks: {member_id: 'present'|'absent'|null}, reason}
create or replace function public.hco_service_write(p_actor uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare cell uuid:=(p_data->>'cell_id')::uuid;k text:=p_data->>'kind';d date:=(p_data->>'date')::date;acc text;
 s public.hco_service_sessions;today date:=(now() at time zone 'Africa/Lagos')::date;mid uuid;val text;old text;
 reason text:=nullif(btrim(coalesce(p_data->>'reason','')),'');late_edit boolean;changed integer:=0;
begin
 acc:=care_private.hco_service_access(p_actor,cell);
 if acc is null then raise exception 'HCO_ACCESS_DENIED' using errcode='42501';end if;
 if not exists(select 1 from public.hco_cells where id=cell and is_active) then raise exception 'HCO_CELL_NOT_FOUND';end if;
 if k not in('sunday','tuesday','thursday','leadership_training','cell_evangelism','door_to_door') then raise exception 'HCO_SERVICE_KIND_INVALID' using errcode='22023';end if;
 if d is null or d>today then raise exception 'HCO_SERVICE_FUTURE_DATE' using errcode='22023';end if;
 if not care_private.hco_service_date_ok(k,d) then raise exception 'HCO_SERVICE_DATE_NOT_SCHEDULED' using errcode='22023';end if;
 if coalesce(p_data->>'status','held') not in('held','cancelled') then raise exception 'HCO_SERVICE_STATUS_INVALID' using errcode='22023';end if;
 if p_data->'marks' is not null and jsonb_typeof(p_data->'marks')<>'object' then raise exception 'HCO_SERVICE_MARKS_INVALID' using errcode='22023';end if;
 -- Cell Leaders edit their own cell for 8 weeks; later changes need an Area Leader / Coordinator and a reason.
 late_edit:=today-d>56;
 if late_edit and acc='cell' then raise exception 'HCO_SERVICE_TOO_OLD_ASK_AREA_LEADER' using errcode='42501';end if;
 if late_edit and length(coalesce(reason,''))<5 then raise exception 'HCO_SERVICE_REASON_REQUIRED' using errcode='22023';end if;
 perform 1 from public.hco_cells where id=cell for update;
 select * into s from public.hco_service_sessions where cell_id=cell and kind=k and session_date=d for update;
 if found then
  if s.version<>coalesce((p_data->>'version')::integer,-1) then raise exception 'HCO_SERVICE_STALE_REFRESH_FIRST';end if;
  if s.status is distinct from coalesce(p_data->>'status','held') then
   insert into public.hco_service_changes(session_id,field,before,after,reason,actor) values(s.id,'status',s.status,coalesce(p_data->>'status','held'),reason,p_actor);
  end if;
  update public.hco_service_sessions set status=coalesce(p_data->>'status','held'),note=nullif(btrim(coalesce(p_data->>'note','')),''),version=version+1,updated_by=p_actor,updated_at=now() where id=s.id returning * into s;
 else
  if coalesce((p_data->>'version')::integer,0)<>0 then raise exception 'HCO_SERVICE_STALE_REFRESH_FIRST';end if;
  insert into public.hco_service_sessions(cell_id,kind,session_date,status,note,created_by,updated_by)
  values(cell,k,d,coalesce(p_data->>'status','held'),nullif(btrim(coalesce(p_data->>'note','')),''),p_actor,p_actor) returning * into s;
 end if;
 for mid,val in select key::uuid,case when jsonb_typeof(value)='null' then null else value#>>'{}' end from jsonb_each(coalesce(p_data->'marks','{}'::jsonb)) loop
  if val is not null and val not in('present','absent') then raise exception 'HCO_SERVICE_MARK_INVALID' using errcode='22023';end if;
  select status into old from public.hco_service_attendance where session_id=s.id and member_id=mid;
  if old is not distinct from val then continue;end if;
  -- New marks only for people in this cell on that date (current members keep back-entry, like meetings).
  if old is null and not exists(select 1 from public.hco_member_cells mc where mc.member_id=mid and mc.cell_id=cell and
     (mc.active or (mc.joined_at::date<=d and coalesce(mc.left_at::date,d)>=d))) then raise exception 'HCO_SERVICE_NOT_A_MEMBER_THEN';end if;
  if val is null then delete from public.hco_service_attendance where session_id=s.id and member_id=mid;
  else insert into public.hco_service_attendance(session_id,member_id,status,recorded_by,updated_at) values(s.id,mid,val,p_actor,now())
   on conflict(session_id,member_id) do update set status=excluded.status,recorded_by=p_actor,updated_at=now();
  end if;
  insert into public.hco_service_changes(session_id,member_id,field,before,after,reason,actor) values(s.id,mid,'mark',old,val,reason,p_actor);
  changed:=changed+1;
 end loop;
 insert into public.hco_audit(actor_id,action,details) values(p_actor,'service_attendance_saved',jsonb_build_object('cell_id',cell,'kind',k,'date',d,'session_id',s.id,'changes',changed,'reason',reason));
 return to_jsonb(s)||jsonb_build_object('changes',changed);
end$$;

-- Coordinator sets door-to-door dates and one-off changes (rescheduled or cancelled dates).
create or replace function public.hco_service_dates_write(p_actor uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare k text:=p_data->>'kind';d date:=(p_data->>'date')::date;r public.hco_service_dates;
begin
 if not care_private.hco_queue_actor(p_actor) then raise exception 'HCO_COORDINATOR_OR_ADMIN_REQUIRED' using errcode='42501';end if;
 if k not in('sunday','tuesday','thursday','leadership_training','cell_evangelism','door_to_door') or d is null then raise exception 'HCO_SERVICE_KIND_INVALID' using errcode='22023';end if;
 if p_data->>'action'='remove' then
  if exists(select 1 from public.hco_service_sessions where kind=k and session_date=d) and not care_private.hco_service_regular(k,d) then raise exception 'HCO_SERVICE_DATE_HAS_RECORDS';end if;
  delete from public.hco_service_dates where kind=k and service_date=d returning * into r;
 else
  if p_data->>'action' not in('add','cancel') then raise exception 'HCO_INVALID_DECISION' using errcode='22023';end if;
  if p_data->>'action'='cancel' and exists(select 1 from public.hco_service_attendance a join public.hco_service_sessions s on s.id=a.session_id where s.kind=k and s.session_date=d) then
   raise exception 'HCO_SERVICE_DATE_HAS_RECORDS';
  end if;
  insert into public.hco_service_dates(kind,service_date,cancelled,replaces_date,note,set_by,updated_at)
  values(k,d,p_data->>'action'='cancel',nullif(p_data->>'replaces','')::date,nullif(btrim(coalesce(p_data->>'note','')),''),p_actor,now())
  on conflict(kind,service_date) do update set cancelled=excluded.cancelled,replaces_date=excluded.replaces_date,note=excluded.note,set_by=p_actor,updated_at=now() returning * into r;
 end if;
 insert into public.hco_audit(actor_id,action,details) values(p_actor,'service_date_'||coalesce(p_data->>'action','add'),jsonb_build_object('kind',k,'date',d,'note',p_data->>'note'));
 return coalesce(to_jsonb(r),'{}'::jsonb);
end$$;

create or replace function public.hco_service_dates_read(p_actor uuid,p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.hco_assignments where user_id=p_actor and active) and not exists(select 1 from public.care_staff where user_id=p_actor and role='administrator' and is_active) then raise exception 'HCO_ACCESS_DENIED' using errcode='42501';end if;
 return jsonb_build_object('overrides',coalesce((select jsonb_agg(to_jsonb(d)-'set_by' order by service_date) from public.hco_service_dates d where service_date between p_from and p_to),'[]'::jsonb),
  'calendar',coalesce((select jsonb_agg(jsonb_build_object('kind',kind,'date',service_date) order by service_date) from care_private.hco_service_calendar(p_from,p_to)),'[]'::jsonb));
end$$;

-- Follow Through view: one person's service attendance (Sunday / Tuesday / Thursday shown separately).
create or replace function public.care_member_service_summary(p_member uuid,p_days integer default 90) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare since date:=(now() at time zone 'Africa/Lagos')::date-least(greatest(coalesce(p_days,90),7),400);
begin
 if auth.uid() is null or not care_private.journey_visible(p_member) then raise exception 'This person is outside your assigned journey access.' using errcode='42501';end if;
 return jsonb_build_object('since',since,'kinds',coalesce((select jsonb_object_agg(kind,jsonb_build_object('came',came,'absent',absent,'last',last)) from (
  select s.kind,count(*) filter(where a.status='present') came,count(*) filter(where a.status='absent') absent,max(s.session_date) filter(where a.status='present') last
  from public.hco_service_attendance a join public.hco_service_sessions s on s.id=a.session_id
  where a.member_id=p_member and s.status='held' and s.session_date>=since group by s.kind) x),'{}'::jsonb));
end$$;

revoke all on function public.hco_service_read(uuid,uuid,date,date),public.hco_service_write(uuid,jsonb),public.hco_service_dates_write(uuid,jsonb),public.hco_service_dates_read(uuid,date,date) from public,anon,authenticated;
grant execute on function public.hco_service_read(uuid,uuid,date,date),public.hco_service_write(uuid,jsonb),public.hco_service_dates_write(uuid,jsonb),public.hco_service_dates_read(uuid,date,date) to service_role;
revoke all on function public.care_member_service_summary(uuid,integer) from public,anon;
grant execute on function public.care_member_service_summary(uuid,integer) to authenticated,service_role;
notify pgrst,'reload schema';
commit;
