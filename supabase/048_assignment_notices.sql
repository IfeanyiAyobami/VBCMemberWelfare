-- v4.17: tell the Cell Leader and Area Leader when the Coordinator places a new member in their cell.
-- Apply after 047. Safe to run more than once. Additive.
-- Agreed 8 Dec 2026: MANUAL WhatsApp only. The app prepares the message and opens WhatsApp on the
-- Coordinator's phone (wa.me link); the Coordinator presses send and then marks it sent. Nothing is
-- sent automatically, and the WhatsApp Cloud API is not used for this.
--  * One notice per placement per recipient (unique), so refreshes and retries never duplicate.
--  * Created by a trigger in the same transaction as the placement. If creating notices ever fails,
--    the placement still succeeds and the failure is written to Activity history.
--  * Recipients: active Cell Leader(s) of that cell and Area Leader(s) of its area at placement time.
--    Someone who has since lost that role is shown as "no longer a leader" and cannot be messaged from here.
--  * The message holds only what is needed for care: name, cell, joining date, phone (only with
--    contact permission) and address.
begin;
create table if not exists public.hco_assignment_notices(
 id uuid primary key default gen_random_uuid(),
 queue_id uuid not null references public.hco_assignment_queue(id),
 recipient_user uuid not null references auth.users(id),
 role text not null check(role in('cell_leader','area_leader')),
 cell_id uuid not null references public.hco_cells(id),
 status text not null default 'to_send' check(status in('to_send','sent_manually','skipped')),
 created_at timestamptz not null default now(),
 decided_by uuid references auth.users(id),
 decided_at timestamptz,
 skip_reason text check(skip_reason is null or length(skip_reason)<=300),
 unique(queue_id,recipient_user,role)
);
alter table public.hco_assignment_notices enable row level security;
revoke all on public.hco_assignment_notices from public,anon,authenticated;
grant all on public.hco_assignment_notices to service_role;

create or replace function care_private.hco_queue_notices() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 begin
  insert into public.hco_assignment_notices(queue_id,recipient_user,role,cell_id)
  select new.id,a.user_id,a.role,new.assigned_cell_id from public.hco_assignments a
  where a.active and ((a.role='cell_leader' and a.cell_id=new.assigned_cell_id) or (a.role='area_leader' and a.area_id=(select area_id from public.hco_cells where id=new.assigned_cell_id)))
   and not exists(select 1 from public.hco_access x where x.user_id=a.user_id and x.suspended_at is not null)
  on conflict do nothing;
 exception when others then
  insert into public.hco_audit(actor_id,action,details) values(new.decided_by,'assignment_notice_failed',jsonb_build_object('queue_id',new.id,'error',sqlstate));
 end;
 return new;
end$$;
revoke all on function care_private.hco_queue_notices() from public,anon,authenticated;
drop trigger if exists hco_assignment_queue_notices on public.hco_assignment_queue;
create trigger hco_assignment_queue_notices after update of status on public.hco_assignment_queue
 for each row when(new.status='assigned' and old.status is distinct from 'assigned') execute function care_private.hco_queue_notices();

create or replace function public.hco_notices_read(p_actor uuid,p_status text default 'to_send') returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not care_private.hco_queue_actor(p_actor) then raise exception 'HCO_COORDINATOR_OR_ADMIN_REQUIRED' using errcode='42501';end if;
 if p_status not in('to_send','done') then raise exception 'HCO_INVALID_FILTER' using errcode='22023';end if;
 return coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
  select jsonb_build_object('id',n.id,'queue_id',n.queue_id,'role',n.role,'status',n.status,'created_at',n.created_at,'decided_at',n.decided_at,'skip_reason',n.skip_reason,
   'recipient',coalesce(nullif(u.raw_user_meta_data->>'full_name',''),'Leader'),
   'recipient_phone',coalesce(nullif(u.raw_app_meta_data->>'hco_phone_username',''),case when u.phone is not null and u.phone<>'' then '+'||regexp_replace(u.phone,'\D','','g') end),
   'still_leader',exists(select 1 from public.hco_assignments a where a.user_id=n.recipient_user and a.active and a.role=n.role
      and ((n.role='cell_leader' and a.cell_id=n.cell_id) or (n.role='area_leader' and a.area_id=c.area_id)))
      and not exists(select 1 from public.hco_access x where x.user_id=n.recipient_user and x.suspended_at is not null),
   'member',concat_ws(' ',m.other_names,m.surname),'member_phone',case when coalesce(p.contact_consent,false) then m.phone end,
   'address',m.residential_address,'joined_on',q.joined_on,'cell',c.name,'area',ar.name) x
  from public.hco_assignment_notices n join public.hco_assignment_queue q on q.id=n.queue_id join public.care_members m on m.id=q.member_id
  left join public.care_preferences p on p.member_id=m.id join public.hco_cells c on c.id=n.cell_id join public.hco_areas ar on ar.id=c.area_id
  left join auth.users u on u.id=n.recipient_user
  where (p_status='to_send' and n.status='to_send') or (p_status='done' and n.status<>'to_send')
  order by n.created_at desc limit 300) q2),'[]'::jsonb);
end$$;

create or replace function public.hco_notice_mark(p_actor uuid,p_id uuid,p_status text,p_reason text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare n public.hco_assignment_notices;
begin
 if not care_private.hco_queue_actor(p_actor) then raise exception 'HCO_COORDINATOR_OR_ADMIN_REQUIRED' using errcode='42501';end if;
 if p_status not in('sent_manually','skipped') then raise exception 'HCO_INVALID_DECISION' using errcode='22023';end if;
 select * into n from public.hco_assignment_notices where id=p_id for update;
 if not found then raise exception 'HCO_NOTICE_NOT_FOUND';end if;
 if n.status=p_status then return to_jsonb(n)||'{"replayed":true}'::jsonb;end if;
 if n.status<>'to_send' then raise exception 'HCO_NOTICE_ALREADY_DONE';end if;
 if p_status='skipped' and length(btrim(coalesce(p_reason,'')))<3 then raise exception 'HCO_NOTICE_REASON_REQUIRED' using errcode='22023';end if;
 update public.hco_assignment_notices set status=p_status,decided_by=p_actor,decided_at=now(),skip_reason=nullif(btrim(coalesce(p_reason,'')),'') where id=p_id returning * into n;
 insert into public.hco_audit(actor_id,action,details) values(p_actor,'assignment_notice_'||p_status,jsonb_build_object('notice_id',n.id,'queue_id',n.queue_id,'role',n.role));
 return to_jsonb(n);
end$$;
revoke all on function public.hco_notices_read(uuid,text),public.hco_notice_mark(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.hco_notices_read(uuid,text),public.hco_notice_mark(uuid,uuid,text,text) to service_role;
notify pgrst,'reload schema';
commit;
