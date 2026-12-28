-- Vine Branch Church • apply after 059 on the Member Care project.
-- No automatic linking by name, no account creation or login/contact changes.
begin;
do $$begin
 if to_regclass('care_private.friend_links') is null or to_regprocedure('public.vbc_leader_labels(uuid[])') is null then
   raise exception 'Install 059 on the Member Care project first';
 end if;
end$$;

create table if not exists care_private.worker_links(
 worker uuid primary key references auth.users(id) on delete cascade,
 person uuid references public.care_members(id),
 held boolean not null default false,
 original_name text,
 revision uuid not null default gen_random_uuid(),
 check (person is null or not held)
);
create index if not exists worker_links_member on care_private.worker_links(person);
alter table care_private.worker_links enable row level security;
revoke all on care_private.worker_links from public,anon,authenticated,service_role;

-- One entry per worker identity, even with multiple roles and a separate Home Cell PIN.
-- Distinct accounts in different modules may all point to one directory member.
create or replace view care_private.worker_accounts as
with duties as (
 select a.user_id, 'Home Cell · '||initcap(replace(a.role,'_',' '))||coalesce(' · '||coalesce(c.name,z.name),'') duty
 from public.hco_assignments a left join public.hco_cells c on c.id=a.cell_id left join public.hco_areas z on z.id=a.area_id
 where a.active
 union all select user_id,case team when 'visitation' then 'Visitation' else 'Follow Through' end from public.care_team_members where active
 union all select user_id,case capability when 'friend' then 'Follow Through' when 'foundation' then 'CFC' else 'Follow Through · Coordinator' end from public.care_journey_roles
 union all select user_id,'Follow Through' from public.care_friend_pin_accounts
 union all select user_id,'CFC' from public.care_cfc_leaders where active
 union all select s.user_id,case when s.role='followup_worker' then 'Care worker' else 'Church Office · '||initcap(s.role) end
 from public.care_staff s where s.is_active
), roles as (
 select user_id,array_agg(distinct duty order by duty) duties from duties group by user_id
)
select u.id worker, coalesce(s.display_name,nullif(btrim(to_jsonb(u)->'raw_user_meta_data'->>'full_name'),'')) name,
 case when lower(u.email) not like '%.invalid' then lower(u.email) end auth_mail,
 coalesce(p.phone,nullif(u.raw_app_meta_data->>'hco_phone_username',''),case when nullif(u.phone,'') is not null then '+'||regexp_replace(u.phone,'[^0-9]','','g') end) auth_phone,
 lower(coalesce(f.email,c.email)) team_mail, coalesce(f.phone,c.phone) team_phone,
 coalesce(r.duties,'{}'::text[]) duties, coalesce(l.person,b.member_id) person, coalesce(l.held,false) held,
 l.revision, l.original_name, f.user_id is not null friend,
 (l.person is not null) syncing,
 (r.user_id is null or s.is_active is false or h.suspended_at is not null or c.active is false) paused
from auth.users u
 left join roles r on r.user_id=u.id
 left join public.care_staff s on s.user_id=u.id
 left join public.hco_access h on h.user_id=u.id
 left join public.hco_phone_usernames p on p.user_id=u.id
 left join public.care_friend_pin_accounts f on f.user_id=u.id
 left join public.care_cfc_leaders c on c.user_id=u.id
 left join care_private.worker_links l on l.worker=u.id
 left join care_private.friend_links b on b.user_id=u.id
where (r.user_id is not null or l.person is not null or b.member_id is not null)
 and not exists(select from public.hco_cell_logins split where split.leader_user_id=u.id)
 and not coalesce(u.raw_app_meta_data ? 'hco_cell_login_for',false);

create or replace view care_private.worker_members as
select m.id,concat_ws(' ',m.other_names,m.surname) name, concat_ws(' ',m.surname,m.other_names) reversed,
 m.phone,lower(m.email) email,
 md5(jsonb_build_array(m.id,m.other_names,m.surname,m.phone,m.email,m.updated_at)::text) version,
 coalesce(t.n,0) linked
from public.care_members m left join (select person,count(*) n from care_private.worker_accounts where person is not null group by person)t on t.person=m.id where m.status='member' and m.archived_at is null;
revoke all on care_private.worker_members,care_private.worker_accounts from public,anon,authenticated,service_role;

-- Keep the verified display label current. Auth, usernames, PINs, assignment IDs and
-- consent are never copied. An archived/non-member profile stops supplying its name.
create or replace function care_private.sync_worker_labels() returns trigger
language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 if tg_table_name='worker_links' then
   target:=new.worker;
   if new.person is null and old.person is not null then
    update public.care_staff set display_name=old.original_name where user_id=target and old.original_name is not null;
    return new;
   end if;
 end if;
 update public.care_staff s set display_name=x.label
 from (select l.worker,case when m.status='member' and m.archived_at is null
       then left(concat_ws(' ',m.other_names,m.surname),150) else l.original_name end label
       from care_private.worker_links l join public.care_members m on m.id=l.person
       where case when target is null then l.person=(to_jsonb(new)->>'id')::uuid else l.worker=target end) x
 where s.user_id=x.worker and x.label is not null and s.display_name is distinct from x.label;
 return new;
end$$;
revoke all on function care_private.sync_worker_labels() from public,anon,authenticated,service_role;
drop trigger if exists worker_label_changed on care_private.worker_links;
create trigger worker_label_changed after insert or update on care_private.worker_links
 for each row execute function care_private.sync_worker_labels();
drop trigger if exists member_worker_label on public.care_members;
create trigger member_worker_label after update of surname,other_names,status,archived_at on public.care_members
 for each row when (old.surname is distinct from new.surname or old.other_names is distinct from new.other_names or old.status is distinct from new.status or old.archived_at is distinct from new.archived_at)
 execute function care_private.sync_worker_labels();

-- Preserve the service-only 059 contract: Home Cell uses the member's name, not their private contacts.
create or replace function public.vbc_leader_labels(ids uuid[]) returns jsonb language sql security definer stable set search_path='' as $$
select coalesce(jsonb_agg(jsonb_build_object('uid',u.id,'label',coalesce(nullif(concat_ws(' ',m.other_names,m.surname),''),(to_jsonb(u)->'raw_user_meta_data')->>'full_name'),'mail',u.email,'mobile',
 coalesce(u.raw_app_meta_data->>'hco_phone_username',case when u.phone is not null then '+'||regexp_replace(u.phone,'[^0-9]','','g') end))),'[]')
 from auth.users u left join care_private.worker_links l on l.worker=u.id
 left join public.care_members m on m.id=l.person and m.archived_at is null and m.status='member'
 where u.id=any(ids) and exists(select from public.hco_assignments a where a.active and care_private.hco_person(a.user_id)=u.id)
$$;
revoke all on function public.vbc_leader_labels(uuid[]) from public,anon,authenticated;
grant execute on function public.vbc_leader_labels(uuid[]) to service_role;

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
   if not exists(select from public.hco_assignments where user_id=actor_id and active and role in('coordinator','church_admin'))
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
notify pgrst,'reload schema';
commit;
