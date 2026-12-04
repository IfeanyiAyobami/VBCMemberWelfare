-- v4.14: descriptive home cell directions, meeting photos, and monthly Area Leader reports.
-- Apply after 035. Safe to run more than once.
-- Hierarchy: Cell Leaders report weekly to their Area Leader; Area Leaders report monthly to the Coordinator.
begin;

-- 1. Directions: a landmark people know and an optional Google Maps link.
alter table public.hco_cells add column if not exists landmark text;
alter table public.hco_cells add column if not exists map_url text;
do $$ begin
 if not exists(select 1 from pg_constraint where conname='hco_cells_directions_v414') then
  alter table public.hco_cells add constraint hco_cells_directions_v414 check (
   (address is null or length(address)<=600) and (landmark is null or length(landmark)<=600) and
   (map_url is null or (length(map_url)<=500 and map_url ~ '^https://')));
 end if;
end $$;

-- 2. Meeting photos (files live in the private storage bucket hco-meeting-photos).
create table if not exists public.hco_meeting_photos (
 id uuid primary key default gen_random_uuid(),
 meeting_id uuid not null references public.hco_meetings(id) on delete cascade,
 storage_path text not null unique check (length(storage_path)<=300),
 caption text check (caption is null or length(caption)<=300),
 uploaded_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create index if not exists hco_meeting_photos_meeting on public.hco_meeting_photos(meeting_id);
alter table public.hco_meeting_photos enable row level security;
revoke all on public.hco_meeting_photos from public,anon,authenticated;
grant all on public.hco_meeting_photos to service_role;

do $$ begin
 if to_regclass('storage.buckets') is not null then
  insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('hco-meeting-photos','hco-meeting-photos',false,2097152,array['image/jpeg','image/png','image/webp'])
  on conflict(id) do update set public=false,file_size_limit=2097152,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
 end if;
end $$;

-- 3. Monthly area reports.
create table if not exists public.hco_area_reports (
 id uuid primary key default gen_random_uuid(),
 area_id uuid not null references public.hco_areas(id),
 report_month date not null check (extract(day from report_month)=1),
 status text not null default 'draft' check (status in ('draft','submitted','approved','correction_requested')),
 notes jsonb not null default '{}'::jsonb check (jsonb_typeof(notes)='object'),
 submitted_by uuid references auth.users(id),
 submitted_at timestamptz,
 reviewed_by uuid references auth.users(id),
 reviewed_at timestamptz,
 review_reason text check (review_reason is null or length(review_reason)<=2000),
 version integer not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(area_id,report_month)
);
alter table public.hco_area_reports enable row level security;
revoke all on public.hco_area_reports from public,anon,authenticated;
grant all on public.hco_area_reports to service_role;

-- Shared access check: the account exists, is not suspended, and returns the real person behind a linked PIN login.
create or replace function care_private.hco_active_person(p_actor uuid) returns uuid
language plpgsql stable security definer set search_path=public,pg_temp as $$
begin
 if p_actor is null or not exists(select 1 from auth.users where id=p_actor)
  or exists(select 1 from hco_access where user_id=p_actor and suspended_at is not null) then
  raise exception 'HCO_ACCESS_DENIED' using errcode='42501';
 end if;
 return care_private.hco_person(p_actor);
end $$;

create or replace function care_private.hco_is_admin(p_actor uuid) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
 select exists(select 1 from care_staff where user_id=p_actor and role='administrator' and is_active)
     or exists(select 1 from hco_assignments where user_id=p_actor and role='church_admin' and active)
$$;

create or replace function public.hco_area_report_write(p_actor uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 v_person uuid; v_area uuid; v_month date; v_row hco_area_reports%rowtype; v_notes jsonb; v_key text;
 v_result jsonb; v_old jsonb; v_admin boolean; v_reason text; v_this_month date;
begin
 v_person:=care_private.hco_active_person(p_actor);
 v_admin:=care_private.hco_is_admin(p_actor);
 if p_action not in ('save','submit','approve','correction') then raise exception 'HCO_UNSUPPORTED_ACTION'; end if;
 v_area:=nullif(p_data->>'area_id','')::uuid;
 v_month:=nullif(p_data->>'report_month','')::date;
 v_this_month:=date_trunc('month',(now() at time zone 'Africa/Lagos'))::date;
 if v_area is null or v_month is null or extract(day from v_month)<>1 or v_month>v_this_month or v_month<v_this_month-interval '24 months'
  then raise exception 'HCO_INVALID_REPORT_MONTH'; end if;
 if not exists(select 1 from hco_areas where id=v_area) then raise exception 'HCO_AREA_NOT_FOUND'; end if;
 select * into v_row from hco_area_reports where area_id=v_area and report_month=v_month for update;
 v_old:=case when found then to_jsonb(v_row) end;

 if p_action in ('save','submit') then
  -- Only this area's Area Leader writes the report (never the PIN-only identity, which holds no area role).
  if not exists(select 1 from hco_assignments where user_id=p_actor and active and role='area_leader' and area_id=v_area)
   then raise exception 'HCO_AREA_LEADER_ACCESS_REQUIRED' using errcode='42501'; end if;
  if v_old is not null and v_row.status not in ('draft','correction_requested') then raise exception 'HCO_SUBMITTED_REPORT_IS_LOCKED'; end if;
  if v_old is not null and (p_data->>'version')::integer is distinct from v_row.version then raise exception 'HCO_STALE_REPORT_REFRESH_FIRST'; end if;
  v_notes:=coalesce(p_data->'notes','{}'::jsonb);
  if jsonb_typeof(v_notes)<>'object' then raise exception 'HCO_INVALID_NOTES'; end if;
  for v_key in select jsonb_object_keys(v_notes) loop
   if v_key not in ('high','concern','prayer','care') or jsonb_typeof(v_notes->v_key)<>'string' or length(v_notes->>v_key)>3000
    then raise exception 'HCO_INVALID_NOTES'; end if;
  end loop;
  if v_old is null then
   insert into hco_area_reports(area_id,report_month,notes) values(v_area,v_month,v_notes) returning * into v_row;
  else
   update hco_area_reports set notes=v_notes,version=version+1,updated_at=now() where id=v_row.id returning * into v_row;
  end if;
  if p_action='submit' then
   update hco_area_reports set status='submitted',submitted_by=p_actor,submitted_at=now(),reviewed_by=null,reviewed_at=null,version=version+1,updated_at=now()
   where id=v_row.id returning * into v_row;
  end if;
 else
  -- Coordinators (or a Church Admin) review. Nobody reviews a report they sent or one from an area they lead.
  if not (v_admin or exists(select 1 from hco_assignments where user_id=p_actor and active and role='coordinator'))
   then raise exception 'HCO_REVIEW_ACCESS_REQUIRED' using errcode='42501'; end if;
  if v_old is null or v_row.status<>'submitted' then raise exception 'HCO_REPORT_NOT_SUBMITTED'; end if;
  if (p_data->>'version')::integer is distinct from v_row.version then raise exception 'HCO_STALE_REPORT_REFRESH_FIRST'; end if;
  if care_private.hco_person(v_row.submitted_by)=v_person
   or exists(select 1 from hco_assignments where care_private.hco_person(user_id)=v_person and active and role='area_leader' and area_id=v_area)
   then raise exception 'HCO_CANNOT_REVIEW_OWN_AREA_REPORT' using errcode='42501'; end if;
  v_reason:=nullif(trim(coalesce(p_data->>'reason','')),'');
  if p_action='correction' and (v_reason is null or length(v_reason)<5 or length(v_reason)>2000) then raise exception 'HCO_CORRECTION_REASON_REQUIRED'; end if;
  update hco_area_reports set status=case when p_action='approve' then 'approved' else 'correction_requested' end,
   reviewed_by=p_actor,reviewed_at=now(),review_reason=case when p_action='correction' then v_reason end,version=version+1,updated_at=now()
  where id=v_row.id returning * into v_row;
 end if;
 v_result:=to_jsonb(v_row);
 insert into hco_audit(actor_id,action,details) values(p_actor,'area_report_'||p_action,jsonb_build_object('area_id',v_area,'before',v_old,'after',v_result));
 return v_result;
end $$;

create or replace function public.hco_cell_directions_write(p_actor uuid,p_cell uuid,p_address text,p_landmark text,p_map_url text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_area uuid; v_old jsonb; v_result jsonb; v_url text;
begin
 perform care_private.hco_active_person(p_actor);
 select area_id,to_jsonb(c) into v_area,v_old from hco_cells c where id=p_cell and is_active for update;
 if v_area is null then raise exception 'HCO_CELL_NOT_FOUND'; end if;
 if not (care_private.hco_is_admin(p_actor) or exists(select 1 from hco_assignments where user_id=p_actor and active and
   (role='coordinator' or (role='area_leader' and area_id=v_area))))
  then raise exception 'HCO_REVIEW_ACCESS_REQUIRED' using errcode='42501'; end if;
 v_url:=nullif(trim(coalesce(p_map_url,'')),'');
 if v_url is not null and v_url !~ '^https://(maps\.app\.goo\.gl/|goo\.gl/maps/|maps\.google\.[a-z.]+/|(www\.)?google\.[a-z.]+/maps)'
  then raise exception 'HCO_INVALID_MAP_LINK'; end if;
 if length(coalesce(p_address,''))>600 or length(coalesce(p_landmark,''))>600 then raise exception 'HCO_DIRECTIONS_TOO_LONG'; end if;
 update hco_cells set address=nullif(trim(coalesce(p_address,'')),''),landmark=nullif(trim(coalesce(p_landmark,'')),''),map_url=v_url
 where id=p_cell returning to_jsonb(hco_cells) into v_result;
 insert into hco_audit(actor_id,action,details) values(p_actor,'cell_directions',jsonb_build_object('cell_id',p_cell,'area_id',v_area,'before',v_old,'after',v_result));
 return v_result;
end $$;

create or replace function public.hco_meeting_photo_write(p_actor uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_meeting hco_meetings%rowtype; v_photo hco_meeting_photos%rowtype; v_result jsonb; v_path text; v_caption text;
begin
 perform care_private.hco_active_person(p_actor);
 if p_action='add' then
  select * into v_meeting from hco_meetings where id=(p_data->>'meeting_id')::uuid for update;
 elsif p_action='remove' then
  select * into v_photo from hco_meeting_photos where id=(p_data->>'photo_id')::uuid for update;
  if not found then raise exception 'HCO_PHOTO_NOT_FOUND'; end if;
  select * into v_meeting from hco_meetings where id=v_photo.meeting_id for update;
 else raise exception 'HCO_UNSUPPORTED_ACTION'; end if;
 if v_meeting.id is null then raise exception 'HCO_MEETING_NOT_FOUND'; end if;
 -- Same rule as editing the report: the cell's own leader (or a Church Admin) while it is still a draft or sent back.
 if not (care_private.hco_is_admin(p_actor) or exists(select 1 from hco_assignments where user_id=p_actor and active and role='cell_leader' and cell_id=v_meeting.cell_id))
  then raise exception 'HCO_CELL_LEADER_ACCESS_REQUIRED' using errcode='42501'; end if;
 if v_meeting.status not in ('draft','correction_requested') then raise exception 'HCO_SUBMITTED_REPORT_IS_LOCKED'; end if;
 if p_action='add' then
  v_path:=p_data->>'storage_path';
  if v_path is null or v_path !~ ('^meetings/'||v_meeting.id::text||'/[0-9a-f-]{36}\.(jpg|png|webp)$') then raise exception 'HCO_INVALID_PHOTO_PATH'; end if;
  if (select count(*) from hco_meeting_photos where meeting_id=v_meeting.id)>=3 then raise exception 'HCO_PHOTO_LIMIT_REACHED'; end if;
  v_caption:=nullif(trim(coalesce(p_data->>'caption','')),'');
  if length(coalesce(v_caption,''))>300 then raise exception 'HCO_CAPTION_TOO_LONG'; end if;
  insert into hco_meeting_photos(meeting_id,storage_path,caption,uploaded_by) values(v_meeting.id,v_path,v_caption,p_actor) returning to_jsonb(hco_meeting_photos) into v_result;
 else
  delete from hco_meeting_photos where id=v_photo.id;
  v_result:=to_jsonb(v_photo);
 end if;
 insert into hco_audit(actor_id,action,details) values(p_actor,'meeting_photo_'||p_action,jsonb_build_object('cell_id',v_meeting.cell_id,'meeting_id',v_meeting.id,'after',v_result));
 return v_result;
end $$;

revoke all on function public.hco_area_report_write(uuid,text,jsonb) from public,anon,authenticated;
revoke all on function public.hco_cell_directions_write(uuid,uuid,text,text,text) from public,anon,authenticated;
revoke all on function public.hco_meeting_photo_write(uuid,text,jsonb) from public,anon,authenticated;
revoke all on function care_private.hco_active_person(uuid) from public,anon,authenticated;
revoke all on function care_private.hco_is_admin(uuid) from public,anon,authenticated;
grant execute on function public.hco_area_report_write(uuid,text,jsonb) to service_role;
grant execute on function public.hco_cell_directions_write(uuid,uuid,text,text,text) to service_role;
grant execute on function public.hco_meeting_photo_write(uuid,text,jsonb) to service_role;
commit;
