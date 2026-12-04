-- v4.14.1. Apply after 036. Keep all previous migrations unchanged.
begin;
create or replace function public.hco_meeting_photo_write(p_actor uuid,p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_meeting hco_meetings%rowtype; v_photo hco_meeting_photos%rowtype; v_result jsonb; v_path text; v_caption text;
begin
 perform care_private.hco_active_person(p_actor);
 if exists(select 1 from public.hco_cell_logins where leader_user_id=p_actor) and not public.hco_cell_login_sync(p_actor) then
  raise exception 'HCO_ACCESS_DENIED' using errcode='42501'; end if;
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
 if v_meeting.status='correction_requested' and (
  not exists(select 1 from hco_assignments where user_id=p_actor and active and role='cell_leader' and cell_id=v_meeting.cell_id)
  or care_private.hco_person(v_meeting.submitted_by) is distinct from care_private.hco_person(p_actor)) then
  raise exception 'HCO_ONLY_SUBMITTING_CELL_LEADER_CAN_REVISE' using errcode='42501'; end if;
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

revoke all on function public.hco_meeting_photo_write(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.hco_meeting_photo_write(uuid,text,jsonb) to service_role;

-- One atomic, retryable creation: same actor + request key always identifies one cell.
create table if not exists public.hco_cell_create_requests (
 actor_id uuid not null references auth.users(id),
 request_id uuid not null,
 payload jsonb not null,
 cell_id uuid not null references public.hco_cells(id),
 primary key(actor_id,request_id)
);
alter table public.hco_cell_create_requests enable row level security;
revoke all on public.hco_cell_create_requests from public,anon,authenticated;
grant all on public.hco_cell_create_requests to service_role;
create or replace function public.hco_cell_create(p_actor uuid,p_request uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare old hco_cell_create_requests%rowtype; v_cell jsonb; v_area uuid;
begin
 perform care_private.hco_active_person(p_actor);
 if not (care_private.hco_is_admin(p_actor) or exists(select 1 from hco_assignments where user_id=p_actor and active and role='coordinator')) then
  raise exception 'HCO_REVIEW_ACCESS_REQUIRED' using errcode='42501'; end if;
 if p_request is null then raise exception 'HCO_REQUEST_ID_REQUIRED'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text||p_request::text,4141));
 select * into old from hco_cell_create_requests where actor_id=p_actor and request_id=p_request;
 if found then
  if old.payload is distinct from p_data then raise exception 'HCO_RETRY_PAYLOAD_MISMATCH'; end if;
  select to_jsonb(c) into v_cell from hco_cells c where id=old.cell_id;
  return v_cell;
 end if;
 v_area:=(p_data->>'area_id')::uuid;
 if not exists(select 1 from hco_areas where id=v_area and is_active) then raise exception 'HCO_ACTIVE_AREA_REQUIRED';end if;
 if length(trim(coalesce(p_data->>'name',''))) not between 1 and 120 then raise exception 'HCO_INVALID_CELL_NAME';end if;
 v_cell:=public.hco_workspace_write(p_actor,'cell',p_data);
 -- Any directions failure rolls back the cell and both audit events as one transaction.
 v_cell:=public.hco_cell_directions_write(p_actor,(v_cell->>'id')::uuid,p_data->>'address',p_data->>'landmark',p_data->>'map_url');
 insert into hco_cell_create_requests(actor_id,request_id,payload,cell_id) values(p_actor,p_request,p_data,(v_cell->>'id')::uuid);
 return v_cell;
end $$;
revoke all on function public.hco_cell_create(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.hco_cell_create(uuid,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
