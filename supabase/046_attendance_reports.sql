-- v4.17: one read for coordinator attendance sheets and Top Attendants. Apply after 045. Read-only function.
-- Home Cell meetings and church services together. Scope is enforced here, the same as on screen:
-- Coordinator / Church Admin = every cell; Area Leader = their areas; Cell Leader = their cells.
-- Old "late" marks are reported as present (Late was retired on 8 Dec 2026). No-meeting weeks and
-- cancelled services are returned with their status so they are never counted as held sessions.
begin;
create or replace function public.hco_attendance_report(p_actor uuid,p_from date,p_to date,p_area uuid default null,p_cell uuid default null,p_kinds text[] default null,p_member uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare cells uuid[];global boolean;
begin
 if not exists(select 1 from auth.users where id=p_actor) or exists(select 1 from public.hco_access where user_id=p_actor and suspended_at is not null) then raise exception 'HCO_ACCESS_DENIED' using errcode='42501';end if;
 if exists(select 1 from public.hco_cell_logins where leader_user_id=p_actor) and not public.hco_cell_login_sync(p_actor) then raise exception 'HCO_ACCESS_DENIED' using errcode='42501';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>400 then raise exception 'HCO_INVALID_RANGE' using errcode='22023';end if;
 if p_kinds is not null and exists(select 1 from unnest(p_kinds) k where k not in('home_cell','sunday','tuesday','thursday','leadership_training','cell_evangelism','door_to_door')) then raise exception 'HCO_SERVICE_KIND_INVALID' using errcode='22023';end if;
 global:=exists(select 1 from public.care_staff where user_id=p_actor and role='administrator' and is_active)
  or exists(select 1 from public.hco_assignments where user_id=p_actor and active and role in('church_admin','coordinator'));
 select coalesce(array_agg(c.id),'{}'::uuid[]) into cells from public.hco_cells c
 where (global or exists(select 1 from public.hco_assignments a where a.user_id=p_actor and a.active and ((a.role='area_leader' and a.area_id=c.area_id) or (a.role='cell_leader' and a.cell_id=c.id))))
  and (p_area is null or c.area_id=p_area) and (p_cell is null or c.id=p_cell);
 if not global and cardinality(cells)=0 and (p_area is not null or p_cell is not null) then raise exception 'HCO_ACCESS_DENIED' using errcode='42501';end if;
 return jsonb_build_object('scope',case when global then 'all' else 'limited' end,'from',p_from,'to',p_to,
  'cells',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'area_id',c.area_id,'area',a.name) order by a.name,c.name) from public.hco_cells c join public.hco_areas a on a.id=c.area_id where c.id=any(cells)),'[]'::jsonb),
  'sessions',coalesce((select jsonb_agg(x order by x->>'date',x->>'kind',x->>'cell_id') from (
    select jsonb_build_object('id',m.id,'source','meeting','cell_id',m.cell_id,'kind','home_cell','date',m.meeting_date,
      'status',case when m.status='no_meeting' then 'not_held' else 'held' end,'report_status',m.status) x
    from public.hco_meetings m where m.cell_id=any(cells) and m.meeting_date between p_from and p_to and (p_kinds is null or 'home_cell'=any(p_kinds))
    union all
    select jsonb_build_object('id',s.id,'source','service','cell_id',s.cell_id,'kind',s.kind,'date',s.session_date,
      'status',case when s.status='cancelled' then 'not_held' else 'held' end,'report_status',s.status)
    from public.hco_service_sessions s where s.cell_id=any(cells) and s.session_date between p_from and p_to and (p_kinds is null or s.kind=any(p_kinds))) q),'[]'::jsonb),
  'marks',coalesce((select jsonb_agg(jsonb_build_array(x.sid,x.mid,x.st)) from (
    select a.meeting_id sid,a.member_id mid,case when a.status='absent' then 'absent' else 'present' end st
    from public.hco_attendance a join public.hco_meetings m on m.id=a.meeting_id
    where a.member_id is not null and m.cell_id=any(cells) and m.meeting_date between p_from and p_to and (p_kinds is null or 'home_cell'=any(p_kinds)) and (p_member is null or a.member_id=p_member)
    union all
    select a.session_id,a.member_id,a.status from public.hco_service_attendance a join public.hco_service_sessions s on s.id=a.session_id
    where s.cell_id=any(cells) and s.session_date between p_from and p_to and (p_kinds is null or s.kind=any(p_kinds)) and (p_member is null or a.member_id=p_member)) x),'[]'::jsonb),
  'members',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',concat_ws(' ',m.other_names,m.surname),'cell_id',mc.cell_id,
     'phone',case when coalesce(p.contact_consent,false) then m.phone end,'joined_at',mc.joined_at,'left_at',mc.left_at,'active',mc.active) order by m.other_names,m.surname)
   from public.hco_member_cells mc join public.care_members m on m.id=mc.member_id and m.archived_at is null left join public.care_preferences p on p.member_id=m.id
   where mc.cell_id=any(cells) and (p_member is null or m.id=p_member)
    and ((mc.joined_at::date<=p_to and (mc.left_at is null or mc.left_at::date>=p_from))
     -- anyone with a mark in the window stays listed, even if their membership dates were imported later
     or exists(select 1 from public.hco_attendance a join public.hco_meetings hm on hm.id=a.meeting_id where a.member_id=m.id and hm.cell_id=mc.cell_id and hm.meeting_date between p_from and p_to)
     or exists(select 1 from public.hco_service_attendance a join public.hco_service_sessions hs on hs.id=a.session_id where a.member_id=m.id and hs.cell_id=mc.cell_id and hs.session_date between p_from and p_to))),'[]'::jsonb));
end$$;
revoke all on function public.hco_attendance_report(uuid,date,date,uuid,uuid,text[],uuid) from public,anon,authenticated;
grant execute on function public.hco_attendance_report(uuid,date,date,uuid,uuid,text[],uuid) to service_role;
notify pgrst,'reload schema';
commit;
