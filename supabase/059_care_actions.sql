-- VBC 059 • run after 058. No historical migration, account or scheduled job is replaced.
begin;
do $$begin
 if to_regprocedure('public.vbc_work(text,jsonb)') is null or to_regprocedure('public.vbc_my_progress(text)') is null then raise exception 'Install 057 and 058 on the correct project first';end if;
end$$;
create table if not exists care_private.actions_policy (
 singleton boolean primary key default true check(singleton),enabled boolean not null default true,
 paired boolean not null default false
);
insert into care_private.actions_policy(singleton) values(true) on conflict do nothing;
create table if not exists care_private.actions_log(
 id uuid primary key default gen_random_uuid(),actor uuid not null,kind text not null,person uuid,
 info jsonb not null default '{}',recorded timestamptz default now() not null);
create index if not exists actions_log_person on care_private.actions_log(person,recorded desc);
create table if not exists care_private.connections(
 person uuid references public.care_members,other uuid references public.care_members,
 relation text not null,primary key(person,other),check(person<other));
create table if not exists care_private.care_work(
 id uuid primary key default gen_random_uuid(),person uuid not null references public.care_members,
 lane text not null,ref uuid not null,worker uuid not null references public.care_staff,
 title text not null,due date not null,closed timestamptz);
create table if not exists care_private.inbox(
 id uuid primary key,member_id uuid references public.care_members,channel text not null,
 body jsonb not null,received timestamptz default now(),decision text,reviewer uuid,reviewed timestamptz);
create table if not exists care_private.placement_ack(
 notice uuid primary key references public.hco_assignment_notices,actor uuid not null,acked timestamptz not null default now());
create table if not exists care_private.checkins(
 meeting uuid references public.hco_meetings, person uuid references public.care_members,actor uuid not null, outcome text not null,recorded timestamptz default now(),primary key(meeting,person));
create table if not exists care_private.roster_reviews(
 n int primary key,decision text not null,person uuid references public.care_members,actor uuid not null,reason text not null,reviewed timestamptz default now());
create table if not exists care_private.friend_links(
 member_id uuid primary key references public.care_members,user_id uuid unique not null references public.care_friend_pin_accounts(user_id) on delete cascade);
create table if not exists care_private.safety(
 person uuid primary key references public.care_members,route text not null,reviewer uuid not null,verified date not null,reference text not null);
do $$declare t text;begin
foreach t in array array['actions_policy','actions_log','connections','care_work','inbox','placement_ack','checkins','roster_reviews','friend_links','safety'] loop
 execute format('alter table care_private.%I enable row level security',t);
 execute format('revoke all on care_private.%I from public,anon,authenticated,service_role',t);
end loop;end$$;

-- Recheck recorded guardian restrictions even on the older check-in forms.
-- A request to stop contact must always be recordable.
create or replace function care_private.guard_care_contact() returns trigger language plpgsql security definer set search_path='' as $$
declare who uuid; safe text; minor boolean;
begin
 if tg_table_name='care_convert_events' then
  if new.kind<>'checkup' then return new;end if;
  select member_id into who from public.care_convert_journeys where id=new.journey_id;
 else who:=new.member_id;end if;
 if new.outcome='no_further_contact' then return new;end if;
 select exists(select from public.care_members where id=who and age_range='Less than 18')
 or exists(select from public.care_convert_journeys where member_id=who and age_recorded<18) into minor;
 select case when verified>=(now() at time zone 'Africa/Lagos')::date-180 then route else 'Do not contact' end into safe from care_private.safety where person=who;
 if safe='Do not contact' or (minor and safe is distinct from 'Guardian only') then
  raise exception 'Contact route requires office review.' using errcode='42501';
 end if;
 if safe='Guardian only' and not coalesce((select contact_consent from public.care_preferences where member_id=who),false) then raise insufficient_privilege;end if;
 return new;
end$$;
revoke all on function care_private.guard_care_contact() from public,anon,authenticated;
drop trigger if exists vbc059_guard_contact on public.care_journey_contacts;
create trigger vbc059_guard_contact before insert on public.care_journey_contacts for each row execute function care_private.guard_care_contact();
drop trigger if exists vbc059_guard_convert on public.care_convert_events;
create trigger vbc059_guard_convert before insert on public.care_convert_events for each row execute function care_private.guard_care_contact();

-- Minimal label lookup, callable by the scoped Home Cell API only.
create or replace function public.vbc_leader_labels(ids uuid[]) returns jsonb language sql security definer stable set search_path='' as $$
select coalesce(jsonb_agg(jsonb_build_object('uid',u.id,'label',(to_jsonb(u)->'raw_user_meta_data')->>'full_name','mail',u.email,'mobile',
 coalesce(u.raw_app_meta_data->>'hco_phone_username',case when u.phone is not null then '+'||regexp_replace(u.phone,'[^0-9]','','g') end))),'[]')
 from auth.users u where u.id=any(ids) and exists(select from public.hco_assignments a where a.active and care_private.hco_person(a.user_id)=u.id)
$$;
revoke all on function public.vbc_leader_labels(uuid[]) from public,anon,authenticated;
grant execute on function public.vbc_leader_labels(uuid[]) to service_role;

-- Independent review routing is computed again after any change of leader, access or report.
create or replace function care_private.review_routes() returns table(report uuid,cell text,meeting date,reviewer uuid,label text) language sql stable security definer set search_path='' as $$
 select m.id,c.name,m.meeting_date,p.uid,p.label
 from public.hco_meetings m join public.hco_cells c on c.id=m.cell_id and c.is_active
 left join lateral (
 select a.uid,coalesce(s.display_name,(to_jsonb(u)->'raw_user_meta_data')->>'full_name','Independent reviewer') label from (
 select x.user_id uid,case when x.role='area_leader' then 1 else 2 end priority from public.hco_assignments x where x.active and
 ((x.role='area_leader' and x.area_id=c.area_id) or x.role='church_admin')
 union all select user_id,2 from public.care_staff where is_active and role='administrator')a
 join auth.users u on u.id=a.uid left join public.care_staff s on s.user_id=a.uid
 where care_private.hco_person(a.uid) is distinct from care_private.hco_person(m.submitted_by)
 and not exists(select from public.hco_access where user_id in(a.uid,care_private.hco_person(a.uid)) and suspended_at is not null)
 and not exists(select from public.hco_assignments x where x.role='cell_leader' and x.active and x.cell_id=c.id and care_private.hco_person(x.user_id)=care_private.hco_person(a.uid))
 order by priority,uid limit 1)p on true
 where m.status='submitted'
$$;
revoke all on function care_private.review_routes() from public,anon,authenticated;

-- The actor is derived from the server's Home Cell session, never a browser field.
create or replace function public.vbc_cell_inbox(u uuid,op text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; target uuid:=(p->>'id')::uuid; who uuid:=(p->>'person')::uuid; enabled boolean;
begin
 select a.enabled into enabled from care_private.actions_policy a;
 if u is null or exists(select from public.hco_access where user_id in(u,care_private.hco_person(u)) and suspended_at is not null) then raise insufficient_privilege; end if;
 if op='handoffs' then
  if not (exists(select from public.hco_assignments where user_id=u and active and role in('church_admin','coordinator')) or exists(select from public.care_staff where user_id=u and is_active and role='administrator')) then raise insufficient_privilege;end if;
  return (select coalesce(jsonb_agg(to_jsonb(z)),'[]') from (select n.id,c.name cell,n.role,k.acked,concat_ws(' ',m.other_names,m.surname) name from public.hco_assignment_notices n
    join public.hco_assignment_queue q on q.id=n.queue_id and q.assigned_cell_id=n.cell_id
    join public.care_members m on m.id=q.member_id and m.archived_at is null
    join public.hco_cells c on c.id=n.cell_id and c.is_active
    join public.hco_member_cells mc on mc.member_id=m.id and mc.cell_id=c.id and mc.active
    left join care_private.placement_ack k on k.notice=n.id
    where q.status in('assigned','kept_existing') and n.status<>'skipped' order by k.acked nulls first,n.created_at desc,n.id limit 50)z);
 end if;
 if op='routes' then
  if not (exists(select from public.hco_assignments where user_id=u and active and role in('church_admin','coordinator','area_leader')) or exists(select from public.care_staff where user_id=u and is_active and role='administrator')) then raise insufficient_privilege; end if;
  return (select coalesce(jsonb_agg(to_jsonb(r)),'[]') from care_private.review_routes() r where r.reviewer=u or exists(select from public.hco_assignments where user_id=u and active and role in('coordinator','church_admin')) or exists(select from public.care_staff where user_id=u and is_active and role='administrator'));
 end if;
 with own as (
 select distinct a.role,c.id,c.name from public.hco_assignments a join public.hco_cells c on c.is_active and
 ((a.role='cell_leader' and c.id=a.cell_id) or (a.role='area_leader' and a.area_id=c.area_id))
 join public.hco_areas t on t.id=c.area_id and t.is_active where a.user_id=u and a.active
 ), notices as (
 select n.id,concat_ws(' ',m.other_names,m.surname) as name,o.name as cell,n.role
 from public.hco_assignment_notices n join own o on o.id=n.cell_id and o.role=n.role
 join public.hco_assignment_queue q on q.id=n.queue_id and q.assigned_cell_id=n.cell_id and q.status in('assigned','kept_existing')
 join public.care_members m on m.id=q.member_id and m.archived_at is null
 join public.hco_member_cells mc on mc.member_id=m.id and mc.active and mc.cell_id=o.id
 where care_private.hco_person(n.recipient_user)=care_private.hco_person(u) and n.status<>'skipped' and not exists(select from care_private.placement_ack where notice=n.id)
 ), recent as (
 select o.id cell,o.name,h.id,h.meeting_date,row_number() over(partition by o.id order by h.meeting_date desc) rn from own o
 join public.hco_meetings h on h.cell_id=o.id and h.status in ('approved','submitted') and h.meeting_date<=(now() at time zone 'Africa/Lagos')::date
 where o.role='cell_leader'
 ), missing as (
 select a.member_id as person,concat_ws(' ',m.other_names,m.surname) as name,r.name as cell,(array_agg(r.id order by rn))[1] as id
 from recent r join public.hco_attendance a on a.meeting_id=r.id and a.status='absent'
 join public.hco_member_cells mc on mc.member_id=a.member_id and mc.cell_id=r.cell and mc.active and (mc.joined_at at time zone 'Africa/Lagos')::date<=r.meeting_date
 join public.care_members m on m.id=mc.member_id and m.archived_at is null
 where rn<=2 group by a.member_id,m.surname,m.other_names,r.cell,r.name having count(*)=2
 )
 select jsonb_build_object('enabled',enabled,'notices',coalesce((select jsonb_agg(to_jsonb(n)) from notices n),'[]'),
 'checks',coalesce((select jsonb_agg(to_jsonb(d)) from missing d where not exists(select from care_private.checkins k where k.meeting=d.id and k.person=d.person)),'[]')) into result;
 if op='list' then return result;end if;
 if enabled is not true then raise insufficient_privilege;end if;
 if op='ack' and result->'notices' @> jsonb_build_array(jsonb_build_object('id',target)) then
 insert into care_private.placement_ack(notice,actor) values(target,u) on conflict do nothing;
 elsif op='check' and p->>'outcome' in('Reached','Referred to office','Already checked') and result->'checks' @> jsonb_build_array(jsonb_build_object('id',target,'person',who)) then
 insert into care_private.checkins(meeting,person,actor,outcome) values(target,who,u,p->>'outcome') on conflict do nothing;
 else raise insufficient_privilege;end if;
 return '{"ok":true}';
end$$;
revoke all on function public.vbc_cell_inbox(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.vbc_cell_inbox(uuid,text,jsonb) to service_role;

create or replace function public.vbc_request_update(digest text,rid uuid,body jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid;
begin
 if digest is null or public.vbc_portal('me',jsonb_build_object('session',digest)) is null then raise insufficient_privilege;end if;
 select member_id into who from care_private.portal_accounts where session_hash=digest and expires_at>clock_timestamp() for update;
 if who is null then raise insufficient_privilege;end if;
 if rid is not null then
 if not exists(select from care_private.actions_policy where enabled) then raise insufficient_privilege;end if;
 if not coalesce(body->>'field' in ('Name','Address','Phone','Email','Birthday','Wedding anniversary','Occupation','Other') and length(trim(body->>'value')) between 2 and 400,false)
 or (not exists(select from care_private.inbox where id=rid and member_id=who) and (select count(*) from care_private.inbox where member_id=who and received>now()-interval '1 day')>=10) then raise invalid_parameter_value;end if;
 insert into care_private.inbox(id,member_id,channel,body) values(rid,who,'correction',jsonb_build_object('field',body->>'field','value',trim(body->>'value'))) on conflict do nothing;
 if not exists(select from care_private.inbox where id=rid and member_id=who and care_private.inbox.body->>'field'=vbc_request_update.body->>'field' and care_private.inbox.body->>'value'=trim(vbc_request_update.body->>'value')) then raise unique_violation;end if;
 end if;
 return jsonb_build_object('enabled',(select enabled from care_private.actions_policy),'items',coalesce((select jsonb_agg(to_jsonb(q)) from (select i.body->>'field' field,i.received,i.decision from care_private.inbox i where i.member_id=who and i.channel='correction' order by received desc limit 10)q),'[]'));
end$$;
revoke all on function public.vbc_request_update(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.vbc_request_update(text,uuid,jsonb) to service_role;
create or replace function public.vbc_web_member(rid uuid,payload jsonb) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from care_private.actions_policy where enabled) then raise insufficient_privilege;end if;
 if not coalesce(length(trim(payload->>'name')) between 3 and 160 and length(trim(payload->>'contact')) between 6 and 254 and octet_length(payload::text)<4096,false) then raise invalid_parameter_value;end if;
 insert into care_private.inbox(id,channel,body) values(rid,'membership form',payload) on conflict do nothing;
 if not exists(select from care_private.inbox where id=rid and channel='membership form' and body=payload) then raise unique_violation;end if;
 return true;
end$$;
revoke all on function public.vbc_web_member(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.vbc_web_member(uuid,jsonb) to service_role;

-- New staff actions are bound to the signed-in user's JWT, not a role or user ID sent by the form.
create or replace function public.vbc_actions(op text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); adm boolean:=coalesce(care_private.has_role(array['administrator']),false);
 strong boolean:=coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'aal'='aal2',false);
 en boolean;pair_required boolean;who uuid:=nullif(p->>'person','')::uuid; other_id uuid:=nullif(p->>'other','')::uuid;
 lane_id text:=p->>'lane'; ref_id uuid:=nullif(p->>'ref','')::uuid;
 val text:=btrim(coalesce(p->>'value','')); reason text:=btrim(coalesce(p->>'reason',''));day date:=(now() at time zone 'Africa/Lagos')::date;
 rid uuid:=nullif(p->>'request','')::uuid; target record; due_day date:=nullif(p->>'due','')::date; nn int; info_route text; page_n integer:=greatest(0,least(5000,coalesce((p->>'page')::int,0)));
begin
 if u is null or octet_length(p::text)>8192 or not exists(select from public.care_staff where user_id=u and is_active)
 or exists(select from public.care_cfc_leaders where user_id=u) or exists(select from public.hco_cell_logins where leader_user_id=u)
 or exists(select from auth.users where id=u and (raw_app_meta_data ? 'hco_cell_login_for' or raw_app_meta_data->>'cfc_dashboard_only'='true')) then raise insufficient_privilege;end if;
 select enabled,paired into en,pair_required from care_private.actions_policy;
 if not adm and not (coalesce(care_private.journey_cap('coordinator'),false) or coalesce(care_private.journey_cap('friend'),false)) then raise insufficient_privilege;end if;
 if op='board' then
 return jsonb_build_object('enabled',en,'admin',adm,'strong',strong,'paired',pair_required,
 'work',coalesce((select jsonb_agg(to_jsonb(q)) from (select t.id,t.title,t.due,w.label,t.person,t.ref,t.lane,s.display_name owner from care_private.care_work t join care_private.work_cases() w on w.person=t.person and w.lane=t.lane and w.ref=t.ref left join public.care_staff s on s.user_id=w.owner_id
 where t.closed is null and (adm or w.owner_id=u) order by t.due,t.id limit 25 offset page_n*25)q),'[]'),
 'requests',case when adm and strong then coalesce((select jsonb_agg(to_jsonb(q)) from (select id,member_id,channel,body,received from care_private.inbox where decision is null order by received,id limit 25 offset page_n*25)q),'[]') end,
 'reminders',case when adm then (select live from care_private.report_switch where id) end,
 'recovery',case when adm and strong then (select jsonb_build_object('result',info->>'value','date',recorded) from care_private.actions_log where kind='recovery' order by recorded desc limit 1) end,
 'open',case when adm then (select count(*) from care_private.inbox where decision is null) end,
 'escalations',case when adm then coalesce((select jsonb_agg(to_jsonb(r)) from care_private.review_routes()r),'[]') end,
 'placements',case when adm then coalesce((select jsonb_agg(to_jsonb(r)) from (select n.id,n.role,n.status,n.created_at,c.name cell,k.acked,concat_ws(' ',m.other_names,m.surname) name from public.hco_assignment_notices n join public.hco_assignment_queue q on q.id=n.queue_id join public.care_members m on m.id=q.member_id and m.archived_at is null join public.hco_cells c on c.id=n.cell_id left join care_private.placement_ack k on k.notice=n.id where q.status in ('assigned','kept_existing') order by k.acked nulls first,n.created_at desc,n.id limit 25 offset page_n*25)r),'[]') end,
 'safeguarding',case when adm and strong then coalesce((select jsonb_agg(to_jsonb(x)) from (select l.person,l.recorded,concat_ws(' ',m.other_names,m.surname) name from care_private.actions_log l join public.care_members m on m.id=l.person where l.kind='refer' and not exists(select from care_private.safety s where s.person=l.person and s.verified>=(l.recorded at time zone 'Africa/Lagos')::date) order by l.recorded desc limit 25 offset page_n*25)x),'[]') end);
 end if;
 if op='search' and adm and length(val) between 3 and 100 then
 return coalesce((select jsonb_agg(to_jsonb(z)) from (select id,concat_ws(' ',other_names,surname) name,right(phone,4) ending from public.care_members where status='member' and archived_at is null and (strpos(lower(concat_ws(' ',other_names,surname)),lower(val))>0 or strpos(phone,val)>0) order by surname,id limit 15)z),'[]');end if;
 if op='friend_lookup' and adm and strong and en and length(val) between 3 and 100 then
 return coalesce((select jsonb_agg(to_jsonb(z)) from (select id,concat_ws(' ',other_names,surname) name,phone,email from public.care_members where status='member' and archived_at is null and (strpos(lower(concat_ws(' ',other_names,surname)),lower(val))>0 or strpos(phone,val)>0) order by surname,id limit 15)z),'[]');end if;
 if op='case' then
 if not (adm or exists(select from care_private.work_cases() w where w.person=who)) then raise insufficient_privilege;end if;
 return jsonb_build_object('admin',adm,'strong',strong,'enabled',en,'paired',pair_required,
 'route',(select route from care_private.safety where person=who and verified>=day-180),
 'events',coalesce((select jsonb_agg(to_jsonb(e)) from (select l.recorded,l.kind,l.info->>'ref' as ref,l.info->>'value' as value,l.info->>'lane' as lane,l.info->>'due' as due from care_private.actions_log l where l.person=who and (adm or exists(select from care_private.work_cases() w where w.person=who and w.ref::text=l.info->>'ref' and w.lane=l.info->>'lane')) order by l.recorded desc limit 25)e),'[]'),
 'links',case when adm then coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',concat_ws(' ',m.other_names,m.surname),'relation',c.relation)) from care_private.connections c join public.care_members m on m.id=case when c.person=who then c.other else c.person end where who in(c.person,c.other)),'[]') end,
 'workers',coalesce((select jsonb_agg(jsonb_build_object('id',s.user_id,'name',s.display_name) order by s.display_name) from public.care_staff s where s.is_active and (s.role='followup_worker' or exists(select from public.care_journey_roles r where r.user_id=s.user_id and r.capability='friend')) and s.user_id<>u and (adm or exists(select from public.care_journey_roles r join public.care_journey_roles me on me.capability=r.capability where r.user_id=s.user_id and me.user_id=u and me.capability='friend'))),'[]'));
 end if;
 if op='rows' and adm and strong then
 if to_regclass('care_private.vbc_dec26_responses') is null then return '[]';end if;
 return coalesce((select jsonb_agg(to_jsonb(z)) from (select b.n,concat_ws(' ',payload->>'first',payload->>'surname') name,b.reason,b.payload->'related' related,b.payload->>'joined' joined,right(payload#>>'{phones,0}',4) ending from care_private.vbc_dec26_responses b where b.member_id is null and not exists(select from care_private.roster_reviews r where r.n=b.n) order by b.n limit 25 offset page_n*25)z),'[]');end if;
 if en is not true or rid is null or length(val)>200 or length(reason)>400 then raise insufficient_privilege;end if;
 perform pg_advisory_xact_lock(hashtext(rid::text));
 if exists(select from care_private.actions_log l where l.id=rid) then
 if exists(select from care_private.actions_log l where l.id=rid and actor=u and kind=op and l.info=p) then return '{"ok":true}';end if;
 raise unique_violation; end if;
 if op in ('household','unlink','safety','review','resolve','recovery','pause_reminders') then
 if not adm or not strong or length(reason)<5 then raise insufficient_privilege;end if;
 if op in ('household','unlink') then
 if who=other_id or (select count(*) from public.care_members where id in(who,other_id) and archived_at is null and status='member')<>2 then raise invalid_parameter_value;end if;
 if op='unlink' then delete from care_private.connections where person=least(who,other_id) and other=greatest(who,other_id);if not found then raise no_data_found;end if;
 else
 if val not in ('Spouses','Parent and child','Siblings','Other family','Shared household') then raise invalid_parameter_value;end if;
 insert into care_private.connections values(least(who,other_id),greatest(who,other_id),val);
 end if;
 elsif op='safety' then
 if val not in ('Adult verified','Guardian only','Do not contact') or (val='Adult verified' and (exists(select from public.care_members where id=who and age_range='Less than 18') or exists(select from public.care_convert_journeys where member_id=who and age_recorded<18))) then raise invalid_parameter_value;end if;
 insert into care_private.safety values(who,val,u,day,reason) on conflict(person) do update set route=excluded.route,reviewer=u,verified=day,reference=reason;
 elsif op='review' then
 if val not in ('Corrected in register','Declined','Matched existing member','Reviewed by office') then raise invalid_parameter_value;end if;
 if val='Matched existing member' and not exists(select from public.care_members where id=who and status='member' and archived_at is null) then raise invalid_parameter_value;end if;
 update care_private.inbox set decision=val,reviewer=u,reviewed=now(),member_id=case when val='Matched existing member' then who else member_id end where id=ref_id and decision is null
 and (val='Declined' or (channel='correction' and val='Corrected in register') or (channel='membership form' and val in('Reviewed by office','Matched existing member'))) returning member_id into who;
 if not found then raise no_data_found;end if;
 elsif op='resolve' then
 nn:=(p->>'row')::int;
 if val not in ('Matched existing member','Not a member','Duplicate submission') or not exists(select from care_private.vbc_dec26_responses where n=nn and member_id is null) then raise invalid_parameter_value;end if;
 if val<>'Not a member' and not exists(select from public.care_members where id=who and status='member' and archived_at is null) then raise invalid_parameter_value;end if;
 insert into care_private.roster_reviews values(nn,val,who,u,reason,now());
 elsif op='pause_reminders' then
 update care_private.report_switch set live=false where id;
 elsif op='recovery' and val not in ('Restore tested','Restore failed') then raise invalid_parameter_value;
 end if;
else
 select * into target from care_private.work_cases() w where w.person=who and w.lane=lane_id and w.ref=ref_id and (w.owner_id=u or adm);
 if not found then raise insufficient_privilege;end if;
 if op='task' then
 if length(val)<3 or due_day is null or due_day not between day and day+365 or target.owner_id is null or target.state<>'active' then raise invalid_parameter_value;end if;
 insert into care_private.care_work(id,person,lane,ref,worker,title,due)values(rid,who,lane_id,ref_id,target.owner_id,val,due_day);
 elsif op='done' then
 update care_private.care_work set closed=now() where id=(p->>'task')::uuid and person=who and ref=ref_id and lane=lane_id and closed is null and (target.owner_id=u or adm);
 if not found then raise no_data_found;end if;
 elsif op='refer' then
 if val<>'Safeguarding review requested' then raise invalid_parameter_value;end if;
 elsif op in ('visit','basics') then
 if op='basics' and (lane_id not in('ihf','converts') or val not in ('Unknown','Offered','Shared','Declined')) then raise invalid_parameter_value;end if;
 if op='visit' and (lane_id<>'visitors' or val not in ('Reached','No answer','Follow up later','Referred','Stop contact') or (p->>'method') not in ('Home visit','Call','WhatsApp','In church') or p->>'method' is null) then raise invalid_parameter_value;end if;
 if (op='visit' and val<>'Stop contact') or (op='basics' and val in('Offered','Shared')) then
 if not exists(select from public.care_preferences where member_id=who and contact_consent) or target.state<>'active' then raise insufficient_privilege;end if;
 select route into info_route from care_private.safety where person=who and verified>=day-180;
 if info_route='Adult verified' and (exists(select from public.care_members where id=who and age_range='Less than 18') or exists(select from public.care_convert_journeys where member_id=who and age_recorded<18)) then raise exception 'SAFETY_REQUIRED';end if;
 if info_route is null or info_route='Do not contact' or (info_route='Guardian only' and (p->>'guardian') is distinct from 'true') then raise exception 'SAFETY_REQUIRED';end if;
 if op='visit' and p->>'method'='Home visit' then
 if not coalesce((select home_visit='Yes' from public.care_guest_submissions where member_id=who and review_status='accepted' order by reviewed_at desc limit 1),false) then raise exception 'VISIT_PERMISSION';end if;
 if (pair_required and other_id is null) or (other_id is not null and (other_id=u or not exists(select from public.care_staff s where user_id=other_id and is_active and (role='followup_worker' or exists(select from public.care_journey_roles where user_id=other_id and capability='friend'))))) then raise exception 'PAIR_REQUIRED';end if;
 end if;end if;
 if op='visit' then
 if val in ('No answer','Follow up later') and due_day is null then raise invalid_parameter_value;end if;
 if due_day is not null and (due_day<=day or due_day>day+365) then raise invalid_parameter_value;end if;
 perform public.care_journey_write('contact',jsonb_build_object('memberId',who,'version',(select version from public.care_journeys where member_id=who),
 'method',case p->>'method' when 'Call' then 'phone' when 'WhatsApp' then 'whatsapp' else 'in_person' end,
 'outcome',case val when 'No answer' then 'no_answer' when 'Follow up later' then 'callback' when 'Stop contact' then 'no_further_contact' else 'undecided' end,
 'occurredAt',now(),'nextDue',case when val<>'Stop contact' then (due_day+time '10:00') at time zone 'Africa/Lagos' end,'note',concat_ws(' · ',p->>'method',val,reason)),rid);
 end if;
 if op='visit' and val in ('No answer','Follow up later') then
 if due_day is null or due_day not between day and day+365 or target.owner_id is null then raise invalid_parameter_value;end if;
 insert into care_private.care_work(id,person,lane,ref,worker,title,due)values(rid,who,lane_id,ref_id,target.owner_id,'Follow up after visit',due_day);end if;
 else raise insufficient_privilege;end if;
end if;
insert into care_private.actions_log(id,actor,kind,person,info)values(rid,u,op,who,p);
return '{"ok":true}';
end$$;
revoke all on function public.vbc_actions(text,jsonb) from public,anon;
grant execute on function public.vbc_actions(text,jsonb) to authenticated;
create or replace function public.vbc_member_friend(p_actor uuid,p_user uuid,p_name text,p_email text,p_phone text,p_hash text,p_member uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.care_staff where user_id=p_actor and role='administrator' and is_active)
 or not exists(select from care_private.actions_policy where enabled) then raise insufficient_privilege;end if;
 perform 1 from public.care_members where id=p_member and status='member' and archived_at is null and email is not distinct from p_email and phone is not distinct from p_phone and concat_ws(' ',other_names,surname)=p_name for update;
 if not found then raise invalid_parameter_value;end if;
 if exists(select from public.care_friend_pin_accounts where user_id=p_user) then raise unique_violation;end if;
 perform public.care_friend_pin_save(p_actor,p_user,p_name,p_email,p_phone,p_hash);
 insert into care_private.friend_links(member_id,user_id) values(p_member,p_user);
 insert into care_private.actions_log(actor,kind,person,info) values(p_actor,'friend_created',p_member,jsonb_build_object('worker',p_user));
 return true;
end$$;
revoke all on function public.vbc_member_friend(uuid,uuid,text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.vbc_member_friend(uuid,uuid,text,text,text,text,uuid) to service_role;
commit;
