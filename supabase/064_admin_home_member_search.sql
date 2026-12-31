-- 4.26.3 · Church Office administrators can search Church Members when adding a Home Cell leader.
-- Reported 31 Dec 2026: Leaders & access → Add a leader → Select from Church Members answered
-- "This action needs an authorised account" for the Church Office administrator.
-- Cause: the app treats an active Church Office administrator as a Church Admin in Home Cell Office, but
-- vbc_reconcile's Home Cell lane only accepted an hco_assignments Coordinator or Church Admin row.
-- Change: the Home Cell lane also accepts an active administrator (care_private.has_role). Nothing else changes:
-- Home Cell may still only find, view and link eligible leaders; holds, replacing links and the full roster stay
-- Church Office (MFA) only. Run once after 063. Safe to re-run.
begin;
create or replace function public.vbc_reconcile(op text,p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 actor_id uuid:=auth.uid(); enabled_now boolean; who uuid; target uuid; receipt uuid;
 a care_private.worker_accounts; chosen care_private.worker_members; prior care_private.actions_log;
 term text:=lower(btrim(coalesce(p->>'query',''))); why text:=btrim(coalesce(p->>'reason',''));
 answer jsonb; request_data jsonb; base_name text;
 placement public.hco_member_cells; source_id uuid;
 lane text:=coalesce(p->>'scope','office'); is_admin boolean:=coalesce(care_private.has_role(array['administrator']),false);
begin
 if actor_id is null or exists(select from auth.users where id=actor_id and (raw_app_meta_data->>'hco_password_change_required'='true' or raw_app_meta_data->>'office_setup_pending'='true')) or lane not in ('office','home','care','cfc')
 or exists(select from public.care_cfc_leaders where user_id=actor_id)
 or exists(select from public.hco_cell_logins where leader_user_id=actor_id)
 or exists(select from auth.users where id=actor_id and (raw_app_meta_data ? 'hco_cell_login_for' or raw_app_meta_data->>'cfc_dashboard_only'='true'))
 then raise insufficient_privilege;end if;
 who:=(p->>'worker')::uuid;
 if lane='office' then
  if not is_admin then raise insufficient_privilege;end if;
  if coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal','')<>'aal2' then
   if op in ('list','detail','find') then return '{"verify":true}';end if;
   raise insufficient_privilege;
  end if;
 else
  -- Coordinators may search and confirm an eligible identity, never see the
  -- whole roster, override a hold, replace a link or access another team's data.
  if op not in ('detail','find','link','sync') or (op<>'find' and who is null) then raise insufficient_privilege;end if;
  if lane='home' then
   -- 064: a Church Office administrator is a Church Admin in Home Cell Office (same rule as the app's
   -- actor()), so they may search and link here too, exactly like a Home Cell Coordinator.
   if not (is_admin or exists(select from public.hco_assignments where user_id=actor_id and active and role in('coordinator','church_admin')))
   or exists(select from public.hco_access where user_id=actor_id and suspended_at is not null)
   or (who is not null and not exists(select from public.hco_assignments where user_id=who and active and role in ('cell_leader','area_leader','coordinator'))) then raise insufficient_privilege;end if;
  else
   if public.care_friend_account_manager() is not true then raise insufficient_privilege;end if;
   if who is not null and (case when lane='cfc' then not exists(select from public.care_cfc_leaders where user_id=who and active)
    else not (exists(select from public.care_team_members where user_id=who and active)
     or exists(select from public.care_friend_pin_accounts where user_id=who)
     or exists(select from public.care_journey_roles where user_id=who and capability in('friend','coordinator'))) end)
   then raise insufficient_privilege;end if;
  end if;
  if who is not null and (exists(select from public.care_staff where user_id=who and role='administrator')
    or exists(select from public.hco_assignments where user_id=who and active and role='church_admin')
    or (not is_admin and not (lane='home' and exists(select from public.hco_assignments where user_id=actor_id and active and role='church_admin')) and (exists(select from public.care_journey_roles where user_id=who and capability='coordinator')
     or exists(select from public.hco_assignments where user_id=who and active and role='coordinator'))))
   then raise insufficient_privilege;end if;
 end if;
 select enabled into enabled_now from care_private.actions_policy where singleton;
 if p is null or jsonb_typeof(p)<>'object' or octet_length(p::text)>4096 then raise invalid_parameter_value;end if;
 -- A provisional Home Cell record can refer to the same person as a separate
 -- official member. Retire only the current placement; never rewrite attendance,
 -- merge membership records or approve a transfer here.
 if op='correct_cell' then
  receipt:=(p->>'request')::uuid; source_id:=(p->>'source')::uuid; target:=(p->>'person')::uuid;
  if not coalesce(enabled_now,false) or lane<>'office' then raise insufficient_privilege;end if;
  if receipt is null or source_id is null or target is null or source_id=target or length(why) not between 5 and 400 then raise invalid_parameter_value;end if;
  perform 1 from public.care_members where id in(source_id,target) order by id for update;
  select * into prior from care_private.actions_log where id=receipt;
  if found then
   if prior.actor=actor_id and prior.kind='correct_cell' and prior.info=p then return '{"ok":true}';end if;
   raise unique_violation;
  end if;
  select * into placement from public.hco_member_cells where id=(p->>'placement')::uuid and member_id=source_id and active for update;
  if not found or not exists(select from public.care_members b where b.id=source_id and b.archived_at is null and b.status='new_member'
   and md5(jsonb_build_array(b.updated_at,placement.joined_at,placement.cell_id,b.surname,b.other_names,b.phone,b.email)::text)=p->>'version')
   or not exists(select from care_private.worker_members where id=target and version=p->>'memberVersion') then raise serialization_failure;end if;
  if exists(select from public.hco_member_cells where (member_id=target and (active or cell_id=placement.cell_id)) or (member_id=source_id and active and id<>placement.id))
    or exists(select from public.hco_member_transfers where member_id in(source_id,target) and status='pending')
    or not exists(select from public.hco_cells c join public.hco_areas z on z.id=c.area_id where c.id=placement.cell_id and c.is_active and z.is_active)
   then raise unique_violation;end if;
  update public.hco_member_cells set active=false,left_at=now() where id=placement.id;
  insert into public.hco_member_cells(member_id,cell_id,joined_at) values(target,placement.cell_id,now());
  insert into public.hco_audit(actor_id,action,details) values(actor_id,'directory_placement_corrected',jsonb_build_object('cell_id',placement.cell_id,'member_id',target,'previous',source_id,'reason',why));
  insert into care_private.actions_log(id,actor,kind,person,info) values(receipt,actor_id,'correct_cell',target,p);
  return '{"ok":true}';
 end if;
 if op='cells' then
  return coalesce((select jsonb_agg(to_jsonb(t) order by t.name) from (
    select m.id,concat_ws(' ',m.other_names,m.surname) name,c.name cell,z.name area,
     h.id placement,m.phone,m.email,m.status='new_member' and m.archived_at is null as provisional,
     md5(jsonb_build_array(m.updated_at,h.joined_at,h.cell_id,m.surname,m.other_names,m.phone,m.email)::text) version,
     m.archived_at is null and m.status='member' as current_member,
     exists(select from public.care_members b where b.id<>m.id and b.archived_at is null and b.status='member' and
       ((lower(b.surname)=lower(m.surname) and lower(b.other_names)=lower(m.other_names)) or nullif(m.phone,'')=b.phone or lower(nullif(m.email,''))=lower(b.email))) as possible_duplicate
    from public.hco_member_cells h join public.care_members m on m.id=h.member_id join public.hco_cells c on c.id=h.cell_id join public.hco_areas z on z.id=c.area_id where h.active
   ) t),'[]');
 end if;
 if op in ('list','detail') then
   if op='detail' and who is null then raise invalid_parameter_value;end if;
   with directory as materialized(select * from care_private.worker_members),
   roster as materialized(select x.*,md5(to_jsonb(x)::text) version from care_private.worker_accounts x where op='list' or x.worker=who),
   options as (
     select w.worker, d.*, array_remove(array[
       case when d.phone in(w.auth_phone,w.team_phone) then 'Phone' end,
       case when d.email in(w.auth_mail,w.team_mail) then 'Email' end,
       case when lower(w.name) in(lower(d.name),lower(d.reversed)) then 'Name' end
     ],null) evidence
     from roster w join directory d on w.person is null and (
       d.phone in(w.auth_phone,w.team_phone) or d.email in(w.auth_mail,w.team_mail) or lower(w.name) in(lower(d.name),lower(d.reversed)))
   ), choices as (
     select worker,jsonb_agg(to_jsonb(t)-'worker'-'reversed' order by cardinality(evidence) desc,name,id) matches
     from options t group by worker
   )
   select jsonb_build_object('enabled',coalesce(enabled_now,false),
    'rows',coalesce(jsonb_agg((case when lane='office' then to_jsonb(w)
     else jsonb_build_object('worker',w.worker,'name',w.name,'person',w.person,'version',w.version,'held',w.held,'paused',w.paused,'syncing',w.syncing,
     'auth_mail',case when lane='home' then w.auth_mail else w.team_mail end,'auth_phone',case when lane='home' then w.auth_phone else w.team_phone end) end)||jsonb_build_object('member',to_jsonb(d)-'reversed','matches',coalesce(c.matches,'[]'))
    order by lower(w.name),w.worker),'[]'))
   into answer from roster w left join directory d on w.person=d.id left join choices c on c.worker=w.worker;
   return answer;
 elsif op='find' then
   if length(term) not between 3 and 120 then raise invalid_parameter_value;end if;
   return coalesce((select jsonb_agg(to_jsonb(x)-'reversed') from
     (select * from care_private.worker_members d where strpos(lower(d.name),term)>0 or strpos(lower(d.reversed),term)>0
      or strpos(d.email,term)>0 or strpos(d.phone,term)>0 or d.id::text=term
      or (term ~ '^0[0-9]{10}$' and d.phone='+234'||substr(term,2)) order by d.name,d.id limit 20)x),'[]');
 end if;
 who:=(p->>'worker')::uuid;
 if who is null then raise invalid_parameter_value;end if;
 if op='history' then
  return coalesce((select jsonb_agg(to_jsonb(x)) from (select s.display_name actor,l.recorded,l.info->>'reason' reason,l.info->>'action' action,l.person
   from care_private.actions_log l left join public.care_staff s on s.user_id=l.actor where l.kind='reconciliation' and l.info->>'worker'=who::text order by l.recorded desc limit 50)x),'[]');
 end if;
 if enabled_now is not true then raise insufficient_privilege;end if;
 receipt:=(p->>'request')::uuid;
 if receipt is null or op is null or op not in ('link','sync','hold','release','unlink') or length(why) not between 5 and 400 then raise invalid_parameter_value;end if;
 request_data:=jsonb_build_object('worker',who,'action',op,'reason',why,'person',p->>'person','version',p->>'version','memberVersion',p->>'memberVersion');
 perform pg_advisory_xact_lock(hashtextextended(who::text,60060));
 select * into prior from care_private.actions_log where id=receipt;
 if found then
   if prior.actor=actor_id and prior.kind='reconciliation' and prior.info=request_data then return '{"ok":true}';end if;
   raise unique_violation;
 end if;
 select * into a from care_private.worker_accounts where worker=who;
 if not found or md5(to_jsonb(a)::text) is distinct from p->>'version' then raise serialization_failure;end if;
 if op in ('link','sync') then
   target:=(p->>'person')::uuid;
   if a.held or a.paused or target is null or (op='link' and a.person is not null) or (op='sync' and a.person is distinct from target) then raise invalid_parameter_value;end if;
   perform 1 from public.care_members where id=target for update;
   select * into chosen from care_private.worker_members where id=target;
   if not found or chosen.version is distinct from p->>'memberVersion' then raise serialization_failure;end if;
   if a.friend then
     if exists(select from care_private.friend_links where user_id=who and member_id<>target) then raise unique_violation;end if;
     insert into care_private.friend_links(member_id,user_id) values(target,who) on conflict(member_id) do nothing;
     if not exists(select from care_private.friend_links where member_id=target and user_id=who) then raise unique_violation;end if;
   end if;
   select display_name into base_name from public.care_staff where user_id=who;
   insert into care_private.worker_links(worker,person,original_name) values(who,target,base_name)
   on conflict(worker) do update set person=excluded.person,held=false,revision=gen_random_uuid(),
   original_name=case when worker_links.person is null then excluded.original_name else worker_links.original_name end;
 elsif op='unlink' then
   if a.person is null then raise invalid_parameter_value;end if;
   delete from care_private.friend_links where user_id=who and member_id=a.person;
   insert into care_private.worker_links(worker,held) values(who,true)
   on conflict(worker) do update set person=null,original_name=null,held=true,revision=gen_random_uuid();
 else
   if a.person is not null or a.held=(op='hold') then raise invalid_parameter_value;end if;
   insert into care_private.worker_links(worker,held) values(who,op='hold')
   on conflict(worker) do update set held=excluded.held,revision=gen_random_uuid();
 end if;
 insert into care_private.actions_log(id,actor,kind,person,info) values(receipt,actor_id,'reconciliation',coalesce(target,a.person),request_data);
 return '{"ok":true}';
end$$;
revoke all on function public.vbc_reconcile(text,jsonb) from public,anon,service_role;
grant execute on function public.vbc_reconcile(text,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
