-- Apply after 050 (051 is unrelated and optional for reminders). Private, disabled by default. Reapplying never enables sending.
begin;
create table if not exists care_private.report_switch(id boolean primary key check(id), live boolean not null default false);
insert into care_private.report_switch(id) values(true) on conflict do nothing;
revoke all on care_private.report_switch from public,anon,authenticated;
create table if not exists care_private.report_subscribers(
 user_id uuid primary key references auth.users(id) on delete cascade,
 phone text unique not null check(phone ~ '^[+]234[789][0-9]{9}$'),
 consent_note text not null check(length(trim(consent_note))>=5),
 opted_in_at timestamptz not null default now(), enabled boolean not null default false);
create table if not exists care_private.report_dispatch(
 sunday date not null, slot int not null check(slot between 0 and 3),
 recipient uuid not null, outstanding int not null, claimed_at timestamptz not null default now(),
 state text not null default 'unknown' check(state in ('unknown','accepted','rejected')),
 provider_ref text,primary key(sunday,slot,recipient));
revoke all on care_private.report_subscribers,care_private.report_dispatch from public,anon,authenticated;
create or replace function care_private.report_targets(p_sunday date,p_area boolean)
returns table(recipient uuid, destination text, outstanding integer)
language sql stable set search_path='' as $$
 select s.user_id,s.phone,count(distinct c.id)::integer
 from care_private.report_subscribers s
 join public.hco_assignments a on a.user_id=s.user_id and a.active
 join public.hco_cells c on case when p_area then a.role='area_leader' and a.area_id=c.area_id
 else a.role='cell_leader' and a.cell_id=c.id end
 join public.hco_areas ar on ar.id=c.area_id and ar.is_active
 where s.enabled and c.is_active and c.created_at < ((p_sunday+1)::timestamp at time zone 'Africa/Lagos')
 and not exists(select 1 from public.hco_access x where x.user_id=s.user_id and x.suspended_at is not null)
 and not exists(select 1 from public.hco_cell_logins l where l.leader_user_id=s.user_id)
 and not exists(select 1 from public.hco_meetings m where m.cell_id=c.id
 and m.meeting_date between p_sunday-6 and p_sunday and m.status<>'draft')
 group by s.user_id,s.phone
$$;
revoke all on function care_private.report_targets(date,boolean) from public,anon,authenticated;
create or replace function public.hco_claim_report_reminders()
returns table(recipient uuid,destination text,outstanding integer,sunday date,slot integer)
language plpgsql security definer set search_path='' as $$
declare t timestamp:=clock_timestamp() at time zone 'Africa/Lagos';
 d int:=extract(dow from t); w date:=t::date-d;
begin
 if not exists(select 1 from care_private.report_switch where live) then return; end if;
 if d>3 or extract(hour from t)<>(array[19,10,17,8])[d+1] then return; end if;
 return query
 with targets as materialized (select * from care_private.report_targets(w,d=3)),
 claimed as (
 insert into care_private.report_dispatch(sunday,slot,recipient,outstanding)
 select w,d,q.recipient,q.outstanding from targets q
 where not exists(select 1 from care_private.report_dispatch h where h.sunday=w and h.slot=d and h.recipient=q.recipient)
 order by q.recipient limit 5 on conflict do nothing returning report_dispatch.recipient)
 select q.recipient,q.destination,q.outstanding,w,d from targets q join claimed k on k.recipient=q.recipient;
end$$;
create or replace function public.hco_finish_report_reminder(p_week date,p_slot int,p_id uuid,p_state text,p_ref text)
returns void language sql security definer set search_path='' as $$
 update care_private.report_dispatch set state=p_state,provider_ref=left(p_ref,200)
 where sunday=p_week and slot=p_slot and recipient=p_id and state='unknown'
$$;
revoke all on function public.hco_claim_report_reminders(),public.hco_finish_report_reminder(date,int,uuid,text,text) from public,anon,authenticated;
grant execute on function public.hco_claim_report_reminders(),public.hco_finish_report_reminder(date,int,uuid,text,text) to service_role;
commit;
