-- v4.17: Official joining -> Home Cell Coordinator queue, and an explicit CFC waiting list.
-- Apply after 042. Safe to run more than once. Existing data, functions' callers and 042's tables are kept.
--
-- What changes compared with 042:
--  * 042 let the person recording a joining pick a Home Cell, and placed the member at once.
--    The church now wants the Home Cell Coordinator to choose the cell after reviewing where the
--    person lives. care_journey_join is redefined here to IGNORE any cellId; it never places anyone.
--  * Every official joining (however it is recorded: Follow Through desk, care_journey_write, or
--    care_journey_join) now creates ONE queue item through a database trigger, in the same
--    transaction as the joining. A retried joining adds nothing: one queue item per member per joining.
--  * CFC waiting is now an explicit list (care_cfc_waitlist) instead of being worked out on the fly.
--    It is filled from (a) every new official joining, (b) a one-time backfill of 042's derived list,
--    and (c) CFC staff or the Follow Through Coordinator adding an existing (including legacy) member.
--    No joining date is invented for people added this way.
--  * People already placed in a cell by 042 keep that membership. Nothing is undone.
begin;

-- 1. Home Cell assignment queue ----------------------------------------------------------------
create table if not exists public.hco_assignment_queue(
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.care_members(id),
 source text not null check(source in('official_joining','staff_added')),
 joined_on date,
 status text not null default 'awaiting' check(status in('awaiting','assigned','kept_existing','transfer_requested','closed')),
 assigned_cell_id uuid references public.hco_cells(id),
 decided_by uuid references auth.users(id),
 decided_at timestamptz,
 note text check(note is null or length(note)<=2000),
 version integer not null default 1,
 created_at timestamptz not null default now(),
 created_by uuid references auth.users(id)
);
-- One item per joining, and never two open items for the same person.
create unique index if not exists hco_assignment_queue_one_joining on public.hco_assignment_queue(member_id) where source='official_joining';
create unique index if not exists hco_assignment_queue_one_open on public.hco_assignment_queue(member_id) where status='awaiting';
create index if not exists hco_assignment_queue_status on public.hco_assignment_queue(status,created_at);
alter table public.hco_assignment_queue enable row level security;
revoke all on public.hco_assignment_queue from public,anon,authenticated;
grant all on public.hco_assignment_queue to service_role;

-- 2. CFC waiting list --------------------------------------------------------------------------
create table if not exists public.care_cfc_waitlist(
 member_id uuid primary key references public.care_members(id),
 source text not null check(source in('official_joining','staff_added','backfill')),
 added_on date not null default (now() at time zone 'Africa/Lagos')::date,
 added_by uuid references auth.users(id),
 note text check(note is null or length(note)<=500)
);
alter table public.care_cfc_waitlist enable row level security;
revoke all on public.care_cfc_waitlist from public,anon,authenticated;
grant all on public.care_cfc_waitlist to service_role;

-- Everyone 042 showed as waiting stays waiting.
insert into public.care_cfc_waitlist(member_id,source,added_on)
select j.member_id,'backfill',j.official_joined_on from public.care_journeys j join public.care_members m on m.id=j.member_id
where j.official_joined_on is not null and not j.legacy_member and m.archived_at is null
 and not exists(select 1 from public.care_journey_cfc e where e.member_id=j.member_id)
on conflict(member_id) do nothing;

-- 3. Joining trigger: queue + CFC waiting, same transaction as the joining ---------------------
create or replace function care_private.on_official_joining() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.hco_assignment_queue(member_id,source,joined_on,created_by)
 values(new.member_id,'official_joining',new.official_joined_on,auth.uid())
 on conflict do nothing;
 if not exists(select 1 from public.care_journey_cfc where member_id=new.member_id) then
  insert into public.care_cfc_waitlist(member_id,source,added_on,added_by)
  values(new.member_id,'official_joining',new.official_joined_on,auth.uid()) on conflict(member_id) do nothing;
 end if;
 insert into public.hco_audit(actor_id,action,details)
 values(auth.uid(),'member_queued_for_home_cell',jsonb_build_object('member_id',new.member_id,'joined_on',new.official_joined_on));
 return new;
end$$;
revoke all on function care_private.on_official_joining() from public,anon,authenticated;
drop trigger if exists care_journey_official_joining on public.care_journeys;
create trigger care_journey_official_joining after update of official_joined_on on public.care_journeys
 for each row when(old.official_joined_on is null and new.official_joined_on is not null and not new.legacy_member)
 execute function care_private.on_official_joining();

-- 4. care_journey_join (from 042) no longer places anyone in a cell -----------------------------
create or replace function public.care_journey_join(p_data jsonb,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m uuid;answer jsonb;cell_name text;
begin
 if auth.uid() is null then raise exception 'Not authorized' using errcode='42501';end if;
 if jsonb_typeof(p_data)<>'object' then raise exception 'Invalid joining request.' using errcode='22023';end if;
 -- cellId from older screens is ignored on purpose: the Home Cell Coordinator chooses the cell.
 answer:=public.care_journey_write('join',p_data-'cellId',p_request);
 m:=(p_data->>'memberId')::uuid;
 select c.name into cell_name from public.hco_member_cells mc join public.hco_cells c on c.id=mc.cell_id where mc.member_id=m and mc.active limit 1;
 return answer||jsonb_build_object(
  'homeCell',case when cell_name is not null then 'existing' else 'queued' end,
  'keptCell',cell_name,
  'cfc',case when exists(select 1 from public.care_journey_cfc where member_id=m) then 'enrolled' else 'waiting' end);
end$$;

-- 5. Coordinator queue functions (server only; p_actor pattern like other Home Cell writes) ------
create or replace function care_private.hco_queue_actor(p_actor uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users where id=p_actor)
  and not exists(select 1 from public.hco_access where user_id=p_actor and suspended_at is not null)
  and (exists(select 1 from public.care_staff where user_id=p_actor and role='administrator' and is_active)
   or exists(select 1 from public.hco_assignments where user_id=p_actor and active and role in('church_admin','coordinator')))
$$;
revoke all on function care_private.hco_queue_actor(uuid) from public,anon,authenticated;

create or replace function public.hco_assignment_queue_read(p_actor uuid,p_status text default 'open') returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not care_private.hco_queue_actor(p_actor) then raise exception 'HCO_COORDINATOR_OR_ADMIN_REQUIRED' using errcode='42501';end if;
 if p_status not in('open','done') then raise exception 'HCO_INVALID_FILTER' using errcode='22023';end if;
 return jsonb_build_object(
  'items',coalesce((select jsonb_agg(t order by t->>'created_at') from (
   select jsonb_build_object(
    'id',q.id,'member_id',q.member_id,'name',concat_ws(' ',m.other_names,m.surname),
    'address',nullif(btrim(coalesce(m.residential_address,'')),''),
    'phone',case when coalesce(p.contact_consent,false) then m.phone end,'contact_paused',not coalesce(p.contact_consent,false),
    'joined_on',q.joined_on,'source',q.source,'status',q.status,'version',q.version,'note',q.note,
    'created_at',q.created_at,'decided_at',q.decided_at,
    'friend',(select s.display_name from public.care_journeys j join public.care_staff s on s.user_id=j.assigned_to where j.member_id=q.member_id),
    'assigned_cell',(select c.name from public.hco_cells c where c.id=q.assigned_cell_id),
    'current_cells',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'area',a.name)) from public.hco_member_cells mc join public.hco_cells c on c.id=mc.cell_id join public.hco_areas a on a.id=c.area_id where mc.member_id=q.member_id and mc.active),'[]'::jsonb),
    'transfer_pending',exists(select 1 from public.hco_member_transfers t where t.member_id=q.member_id and t.status='pending')) t
   from public.hco_assignment_queue q join public.care_members m on m.id=q.member_id left join public.care_preferences p on p.member_id=m.id
   where m.archived_at is null and ((p_status='open' and q.status='awaiting') or (p_status='done' and q.status<>'awaiting'))
   order by q.created_at limit 300) x),'[]'::jsonb),
  'cells',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'area',a.name,'address',c.address,'landmark',c.landmark) order by a.name,c.name)
   from public.hco_cells c join public.hco_areas a on a.id=c.area_id where c.is_active),'[]'::jsonb));
end$$;

-- p_decision: 'assign' (needs p_cell), 'keep' (person already in a cell), 'address' (fill a missing address).
create or replace function public.hco_assignment_decide(p_actor uuid,p_id uuid,p_decision text,p_version integer,p_cell uuid default null,p_text text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.hco_assignment_queue;cur uuid[];cell_area uuid;
begin
 if not care_private.hco_queue_actor(p_actor) then raise exception 'HCO_COORDINATOR_OR_ADMIN_REQUIRED' using errcode='42501';end if;
 if p_decision not in('assign','keep','address') then raise exception 'HCO_INVALID_DECISION' using errcode='22023';end if;
 select member_id into q.member_id from public.hco_assignment_queue where id=p_id;
 if not found then raise exception 'HCO_QUEUE_ITEM_NOT_FOUND';end if;
 perform 1 from public.care_members where id=q.member_id for update;
 select * into q from public.hco_assignment_queue where id=p_id for update;
 -- Idempotent retry of the same assignment returns the saved result; anything else must be current.
 if p_decision='assign' and q.status='assigned' and q.assigned_cell_id=p_cell then return to_jsonb(q)||'{"replayed":true}'::jsonb;end if;
 if q.status<>'awaiting' then raise exception 'HCO_QUEUE_ALREADY_DECIDED';end if;
 if q.version<>p_version then raise exception 'HCO_QUEUE_STALE_REFRESH_FIRST';end if;
 select coalesce(array_agg(cell_id),'{}'::uuid[]) into cur from public.hco_member_cells where member_id=q.member_id and active;
 if p_decision='address' then
  if length(btrim(coalesce(p_text,''))) not between 5 and 500 then raise exception 'HCO_ADDRESS_REQUIRED' using errcode='22023';end if;
  if exists(select 1 from public.care_members where id=q.member_id and nullif(btrim(coalesce(residential_address,'')),'') is not null) then raise exception 'HCO_ADDRESS_ALREADY_RECORDED';end if;
  update public.care_members set residential_address=btrim(p_text) where id=q.member_id;
  update public.hco_assignment_queue set version=version+1 where id=p_id returning * into q;
  insert into public.hco_audit(actor_id,action,details) values(p_actor,'queue_address_added',jsonb_build_object('member_id',q.member_id,'queue_id',q.id));
  return to_jsonb(q);
 end if;
 if p_decision='keep' then
  if cardinality(cur)=0 then raise exception 'HCO_NO_EXISTING_CELL_CHOOSE_ONE';end if;
  update public.hco_assignment_queue set status='kept_existing',assigned_cell_id=cur[1],decided_by=p_actor,decided_at=now(),version=version+1,note=nullif(btrim(coalesce(p_text,'')),'') where id=p_id returning * into q;
  insert into public.hco_audit(actor_id,action,details) values(p_actor,'queue_existing_cell_kept',jsonb_build_object('member_id',q.member_id,'cell_id',cur[1],'queue_id',q.id));
  return to_jsonb(q);
 end if;
 select area_id into cell_area from public.hco_cells where id=p_cell and is_active;
 if not found then raise exception 'HCO_CELL_NOT_FOUND';end if;
 if not exists(select 1 from public.care_members where id=q.member_id and archived_at is null) then raise exception 'HCO_MEMBER_OR_CELL_INACTIVE';end if;
 if cardinality(cur)>0 then
  if p_cell=any(cur) then
   update public.hco_assignment_queue set status='kept_existing',assigned_cell_id=p_cell,decided_by=p_actor,decided_at=now(),version=version+1 where id=p_id returning * into q;
   insert into public.hco_audit(actor_id,action,details) values(p_actor,'queue_existing_cell_kept',jsonb_build_object('member_id',q.member_id,'cell_id',p_cell,'queue_id',q.id));
   return to_jsonb(q);
  end if;
  -- A move goes through the existing reviewed transfer process, never a silent second membership.
  if length(btrim(coalesce(p_text,''))) not between 5 and 2000 then raise exception 'HCO_MEMBER_HAS_CELL_GIVE_MOVE_REASON' using errcode='22023';end if;
  if exists(select 1 from public.hco_member_transfers where member_id=q.member_id and status='pending') then raise exception 'HCO_TRANSFER_ALREADY_PENDING';end if;
  insert into public.hco_member_transfers(member_id,target_cell_id,source_cells,requested_by,reason)
  values(q.member_id,p_cell,(select array_agg(x order by x) from unnest(cur) x),p_actor,btrim(p_text));
  update public.hco_assignment_queue set status='transfer_requested',assigned_cell_id=p_cell,decided_by=p_actor,decided_at=now(),version=version+1,note=btrim(p_text) where id=p_id returning * into q;
  insert into public.hco_audit(actor_id,action,details) values(p_actor,'transfer_requested',jsonb_build_object('member_id',q.member_id,'cell_id',p_cell,'queue_id',q.id,'source_cells',cur,'reason',btrim(p_text)));
  return to_jsonb(q);
 end if;
 insert into public.hco_member_cells(member_id,cell_id,active,joined_at,left_at) values(q.member_id,p_cell,true,now(),null)
  on conflict(member_id,cell_id) do update set active=true,left_at=null,joined_at=now();
 update public.hco_assignment_queue set status='assigned',assigned_cell_id=p_cell,decided_by=p_actor,decided_at=now(),version=version+1 where id=p_id returning * into q;
 insert into public.hco_audit(actor_id,action,details) values(p_actor,'member_cell_assigned_from_queue',jsonb_build_object('member_id',q.member_id,'cell_id',p_cell,'queue_id',q.id));
 return to_jsonb(q);
end$$;

-- 6. CFC waiting list read + add -----------------------------------------------------------------
create or replace function public.care_cfc_waiting(p_search text default '') returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not care_private.cfc_manager() and not care_private.cfc_active(auth.uid()) then raise exception 'CFC access required.' using errcode='42501';end if;
 if length(coalesce(p_search,''))>120 then raise exception 'Search too long.' using errcode='22023';end if;
 return coalesce((select jsonb_agg(x.t order by x.t->>'added_on' desc) from (
  select jsonb_build_object('id',m.id,'name',concat_ws(' ',m.other_names,m.surname),
   'joined_on',j.official_joined_on,'added_on',w.added_on,'source',w.source,'legacy',coalesce(j.legacy_member,false),
   'phone',case when p.contact_consent then m.phone end,
   'cell',(select c.name from public.hco_member_cells mc join public.hco_cells c on c.id=mc.cell_id where mc.member_id=m.id and mc.active limit 1)) t
  from public.care_cfc_waitlist w join public.care_members m on m.id=w.member_id
  left join public.care_journeys j on j.member_id=m.id left join public.care_preferences p on p.member_id=m.id
  where m.archived_at is null and not exists(select 1 from public.care_journey_cfc e where e.member_id=m.id)
   and concat_ws(' ',m.other_names,m.surname) ilike '%'||coalesce(p_search,'')||'%'
  order by w.added_on desc limit 200) x),'[]'::jsonb);
end$$;

-- Add an existing member (official or legacy) to the waiting list. No joining date is invented.
create or replace function public.care_cfc_waitlist_add(p_member uuid,p_note text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare j public.care_journeys;
begin
 if auth.uid() is null or not(care_private.cfc_manager() or care_private.cfc_active(auth.uid())) then raise exception 'CFC access required.' using errcode='42501';end if;
 select * into j from public.care_journeys where member_id=p_member;
 if not found or not exists(select 1 from public.care_members where id=p_member and archived_at is null) then raise exception 'Person not found.' using errcode='22023';end if;
 if j.official_joined_on is null and not j.legacy_member then raise exception 'Only official members can wait for CFC. Record their joining first.' using errcode='22023';end if;
 if exists(select 1 from public.care_journey_cfc where member_id=p_member) then return jsonb_build_object('added',false,'reason','already_in_class');end if;
 insert into public.care_cfc_waitlist(member_id,source,added_by,note) values(p_member,'staff_added',auth.uid(),nullif(btrim(coalesce(p_note,'')),''))
  on conflict(member_id) do nothing;
 return jsonb_build_object('added',found);
end$$;

revoke all on function public.care_journey_join(jsonb,uuid),public.care_cfc_waiting(text),public.care_cfc_waitlist_add(uuid,text) from public,anon;
grant execute on function public.care_journey_join(jsonb,uuid),public.care_cfc_waiting(text),public.care_cfc_waitlist_add(uuid,text) to authenticated,service_role;
revoke all on function public.hco_assignment_queue_read(uuid,text),public.hco_assignment_decide(uuid,uuid,text,integer,uuid,text) from public,anon,authenticated;
grant execute on function public.hco_assignment_queue_read(uuid,text),public.hco_assignment_decide(uuid,uuid,text,integer,uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
