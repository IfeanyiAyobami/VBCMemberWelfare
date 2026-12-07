-- v4.15: when Follow Through confirms someone has officially joined, put them in a Home Cell
-- and on the CFC waiting list in the same step.
-- Apply after 041. Safe to run more than once. Adds functions only; no table or existing function changes.
--  * care_journey_join wraps care_journey_write('join') so every existing rule still applies
--    (previous visit, evidence note, Lagos date, access, request replay).
--  * A person who already has an active Home Cell keeps it. Moving cells still goes through a transfer.
--  * "Waiting for CFC" = officially joined, not a pre-existing (legacy) member, not yet in a class.
--    No new table: anyone who joined before this release shows up too.
begin;

-- Active Home Cells for the joining form. Same people who can record a joining can read this list.
create or replace function public.care_journey_cells() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not(care_private.journey_cap('coordinator') or care_private.journey_cap('foundation') or care_private.journey_cap('friend')) then
  raise exception 'Not authorized' using errcode='42501';
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'area',a.name) order by a.name,c.name)
  from public.hco_cells c join public.hco_areas a on a.id=c.area_id where c.is_active),'[]'::jsonb);
end$$;

create or replace function public.care_journey_join(p_data jsonb,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid();cell uuid;m uuid;answer jsonb;current_cell uuid;current_name text;outcome text:='none';
begin
 if actor_id is null then raise exception 'Not authorized' using errcode='42501';end if;
 if jsonb_typeof(p_data)<>'object' then raise exception 'Invalid joining request.' using errcode='22023';end if;
 begin cell:=nullif(btrim(p_data->>'cellId'),'')::uuid;
 exception when invalid_text_representation then raise exception 'Choose a Home Cell from the list.' using errcode='22023';end;
 if cell is not null and not exists(select 1 from public.hco_cells where id=cell and is_active) then
  raise exception 'Choose an active Home Cell from the list.' using errcode='22023';
 end if;
 -- All joining rules, access checks and replay protection live here.
 answer:=public.care_journey_write('join',p_data-'cellId',p_request);
 m:=(p_data->>'memberId')::uuid;
 if cell is not null then
  perform 1 from public.care_members where id=m for update;
  select mc.cell_id,c.name into current_cell,current_name from public.hco_member_cells mc join public.hco_cells c on c.id=mc.cell_id
   where mc.member_id=m and mc.active limit 1;
  if current_cell is null then
   insert into public.hco_member_cells(member_id,cell_id,active,joined_at,left_at) values(m,cell,true,now(),null)
    on conflict(member_id,cell_id) do update set active=true,left_at=null,joined_at=now();
   insert into public.hco_audit(actor_id,action,details) values(actor_id,'member_cell_added_on_joining',jsonb_build_object('member_id',m,'cell_id',cell));
   insert into public.care_journey_events(member_id,actor,action,detail) values(m,actor_id,'home_cell_on_joining',jsonb_build_object('cell_id',cell));
   outcome:='added';
  elsif current_cell=cell then outcome:='already';
  else outcome:='kept';
  end if;
 end if;
 return answer||jsonb_build_object(
  'homeCell',outcome,
  'keptCell',case when outcome='kept' then current_name end,
  'cfc',case when exists(select 1 from public.care_journey_cfc where member_id=m) then 'enrolled' else 'waiting' end);
end$$;

-- Joined people not yet in a CFC class, for CFC leaders and the Follow Through coordinator.
create or replace function public.care_cfc_waiting(p_search text default '') returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not care_private.cfc_manager() and not care_private.cfc_active(auth.uid()) then raise exception 'CFC access required.' using errcode='42501';end if;
 if length(coalesce(p_search,''))>120 then raise exception 'Search too long.' using errcode='22023';end if;
 return coalesce((select jsonb_agg(t order by t->>'joined_on' desc) from (
  select jsonb_build_object('id',m.id,'name',concat_ws(' ',m.other_names,m.surname),'joined_on',j.official_joined_on,
   'phone',case when p.contact_consent then m.phone end,
   'cell',(select c.name from public.hco_member_cells mc join public.hco_cells c on c.id=mc.cell_id where mc.member_id=m.id and mc.active limit 1)) t
  from public.care_journeys j join public.care_members m on m.id=j.member_id left join public.care_preferences p on p.member_id=m.id
  where j.official_joined_on is not null and not j.legacy_member and m.archived_at is null
   and not exists(select 1 from public.care_journey_cfc e where e.member_id=m.id)
   and concat_ws(' ',m.other_names,m.surname) ilike '%'||coalesce(p_search,'')||'%'
  order by j.official_joined_on desc limit 200) x),'[]'::jsonb);
end$$;

revoke all on function public.care_journey_cells(),public.care_journey_join(jsonb,uuid),public.care_cfc_waiting(text) from public,anon;
grant execute on function public.care_journey_cells(),public.care_journey_join(jsonb,uuid),public.care_cfc_waiting(text) to authenticated,service_role;
notify pgrst,'reload schema';
commit;
