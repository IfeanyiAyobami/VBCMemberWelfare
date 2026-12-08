-- v4.17: Home Cell running balance, remittances, expense approval and the ₦20,000 balance alert.
-- Apply after 046. Safe to run more than once. Additive: hco_finances rows are never changed.
--
-- Ledger model (documented in docs/v4.17/REQUIREMENT_MATRIX.md, agreed 8 Dec 2026):
--   balance = opening balance
--           + offerings + dues                      (hco_finances, not voided)
--           - approved expenses                      (hco_finances 'expense', not voided, approved)
--           - confirmed remittances                  (hco_cell_ledger)
--           ± adjustments                            (hco_cell_ledger, Coordinator, with reason)
--   A reversal entry cancels one earlier ledger entry; the original stays visible.
-- Who does what:
--   * Cell Leader / Area Leader / Coordinator submit a remittance; it only reduces the balance once the
--     Home Cell Coordinator or a Church Admin CONFIRMS it (the receiving officer has the money).
--   * Expenses recorded before this migration count as approved ("approved before ledger").
--     Later expenses are approved by the Area Leader of that cell's area. The Coordinator or a Church
--     Admin may approve only where the area has no active Area Leader.
--   * Opening balances, adjustments and reversals: Home Cell Coordinator or Church Admin, reason required.
-- Remittances are never recorded as hco_finances expenses, so the same money is never deducted twice.
-- Alert: one open alert per cell while its balance is above ₦20,000; it closes at or below ₦20,000.
-- A single large offering is accepted; the alert is about the running balance, not one meeting.
begin;

create table if not exists public.hco_ledger_settings(
 id integer primary key default 1 check(id=1),
 started_at timestamptz not null default now(),
 alert_threshold numeric(14,2) not null default 20000
);
insert into public.hco_ledger_settings(id) values(1) on conflict(id) do nothing;

create table if not exists public.hco_expense_reviews(
 finance_id uuid primary key references public.hco_finances(id),
 status text not null check(status in('approved','rejected')),
 note text check(note is null or length(note)<=500),
 decided_by uuid not null references auth.users(id),
 decided_at timestamptz not null default now()
);
create table if not exists public.hco_cell_ledger(
 id uuid primary key default gen_random_uuid(),
 cell_id uuid not null references public.hco_cells(id),
 kind text not null check(kind in('opening','remittance','adjustment','reversal')),
 amount numeric(14,2) not null check(amount>0 and amount<=999999999999.99),
 direction smallint not null default -1 check(direction in(-1,1)),
 entry_date date not null,
 status text not null check(status in('submitted','confirmed','rejected','active')),
 method text check(method is null or method in('cash','bank_transfer','pos','other')),
 reference text check(reference is null or length(reference)<=120),
 receiving_officer text check(receiving_officer is null or length(receiving_officer)<=120),
 note text check(note is null or length(note)<=1000),
 reverses uuid references public.hco_cell_ledger(id),
 request_id uuid not null unique,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 decided_by uuid references auth.users(id),
 decided_at timestamptz,
 decision_note text check(decision_note is null or length(decision_note)<=500)
);
create unique index if not exists hco_ledger_one_reversal on public.hco_cell_ledger(reverses) where kind='reversal';
create index if not exists hco_ledger_cell on public.hco_cell_ledger(cell_id,created_at);
create table if not exists public.hco_balance_alerts(
 id uuid primary key default gen_random_uuid(),
 cell_id uuid not null references public.hco_cells(id),
 opened_at timestamptz not null default now(),
 opened_balance numeric(14,2) not null,
 last_balance numeric(14,2) not null,
 max_balance numeric(14,2) not null,
 closed_at timestamptz,
 closed_balance numeric(14,2)
);
create unique index if not exists hco_balance_alert_one_open on public.hco_balance_alerts(cell_id) where closed_at is null;
alter table public.hco_ledger_settings enable row level security;
alter table public.hco_expense_reviews enable row level security;
alter table public.hco_cell_ledger enable row level security;
alter table public.hco_balance_alerts enable row level security;
revoke all on public.hco_ledger_settings,public.hco_expense_reviews,public.hco_cell_ledger,public.hco_balance_alerts from public,anon,authenticated;
grant all on public.hco_ledger_settings,public.hco_expense_reviews,public.hco_cell_ledger,public.hco_balance_alerts to service_role;

create or replace function care_private.hco_expense_state(f public.hco_finances) returns text
language sql stable security definer set search_path='' as $$
 select case when f.kind<>'expense' then null when f.voided_at is not null then 'voided'
  when f.created_at<(select started_at from public.hco_ledger_settings where id=1) then 'approved_before_ledger'
  else coalesce((select status from public.hco_expense_reviews where finance_id=f.id),'pending') end
$$;

create or replace function care_private.hco_cell_balance(p_cell uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 with f as (select x.*,care_private.hco_expense_state(x) st from public.hco_finances x join public.hco_meetings m on m.id=x.meeting_id where m.cell_id=p_cell and x.voided_at is null),
 l as (select x.* from public.hco_cell_ledger x where x.cell_id=p_cell and x.kind<>'reversal'
   and not exists(select 1 from public.hco_cell_ledger r where r.kind='reversal' and r.reverses=x.id))
 select jsonb_build_object(
  'opening',coalesce((select sum(amount) from l where kind='opening' and status='active'),0),
  'offerings',coalesce((select sum(amount) from f where kind='offering'),0),
  'dues',coalesce((select sum(amount) from f where kind='dues'),0),
  'expenses_approved',coalesce((select sum(amount) from f where kind='expense' and st in('approved','approved_before_ledger')),0),
  'expenses_pending',coalesce((select sum(amount) from f where kind='expense' and st='pending'),0),
  'remitted',coalesce((select sum(amount) from l where kind='remittance' and status='confirmed'),0),
  'remittances_pending',coalesce((select sum(amount) from l where kind='remittance' and status='submitted'),0),
  'adjustments',coalesce((select sum(direction*amount) from l where kind='adjustment' and status='active'),0),
  'balance',coalesce((select sum(amount) from l where kind='opening' and status='active'),0)
    +coalesce((select sum(amount) from f where kind in('offering','dues')),0)
    -coalesce((select sum(amount) from f where kind='expense' and st in('approved','approved_before_ledger')),0)
    -coalesce((select sum(amount) from l where kind='remittance' and status='confirmed'),0)
    +coalesce((select sum(direction*amount) from l where kind='adjustment' and status='active'),0))
$$;

create or replace function care_private.hco_refresh_balance_alert(p_cell uuid) returns void
language plpgsql security definer set search_path='' as $$
declare b numeric;t numeric;a public.hco_balance_alerts;
begin
 if p_cell is null then return;end if;
 b:=(care_private.hco_cell_balance(p_cell)->>'balance')::numeric;
 select alert_threshold into t from public.hco_ledger_settings where id=1;
 select * into a from public.hco_balance_alerts where cell_id=p_cell and closed_at is null for update;
 if b>t then
  if found then update public.hco_balance_alerts set last_balance=b,max_balance=greatest(max_balance,b) where id=a.id;
  else insert into public.hco_balance_alerts(cell_id,opened_balance,last_balance,max_balance) values(p_cell,b,b,b) on conflict do nothing;
  end if;
 elsif found then
  update public.hco_balance_alerts set closed_at=now(),closed_balance=b,last_balance=b where id=a.id;
 end if;
end$$;

create or replace function care_private.hco_finance_alert_trigger() returns trigger
language plpgsql security definer set search_path='' as $$
declare c uuid;
begin
 if tg_table_name='hco_finances' then select cell_id into c from public.hco_meetings where id=coalesce(new.meeting_id,old.meeting_id);
 elsif tg_table_name='hco_expense_reviews' then select m.cell_id into c from public.hco_finances f join public.hco_meetings m on m.id=f.meeting_id where f.id=coalesce(new.finance_id,old.finance_id);
 else c:=coalesce(new.cell_id,old.cell_id);end if;
 perform care_private.hco_refresh_balance_alert(c);
 return null;
end$$;
revoke all on function care_private.hco_expense_state(public.hco_finances),care_private.hco_cell_balance(uuid),care_private.hco_refresh_balance_alert(uuid),care_private.hco_finance_alert_trigger() from public,anon,authenticated;
drop trigger if exists hco_finances_balance_alert on public.hco_finances;
create trigger hco_finances_balance_alert after insert or update on public.hco_finances for each row execute function care_private.hco_finance_alert_trigger();
drop trigger if exists hco_expense_reviews_balance_alert on public.hco_expense_reviews;
create trigger hco_expense_reviews_balance_alert after insert or update on public.hco_expense_reviews for each row execute function care_private.hco_finance_alert_trigger();
drop trigger if exists hco_cell_ledger_balance_alert on public.hco_cell_ledger;
create trigger hco_cell_ledger_balance_alert after insert or update on public.hco_cell_ledger for each row execute function care_private.hco_finance_alert_trigger();

-- Ledger rows are corrected by reversal, never edited or deleted (except the decision fields).
create or replace function care_private.hco_ledger_guard() returns trigger
language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'HCO_LEDGER_APPEND_ONLY';end if;
 if (new.cell_id,new.kind,new.amount,new.direction,new.entry_date,new.request_id,new.created_by,new.reverses) is distinct from (old.cell_id,old.kind,old.amount,old.direction,old.entry_date,old.request_id,old.created_by,old.reverses) then
  raise exception 'HCO_LEDGER_APPEND_ONLY';
 end if;
 return new;
end$$;
drop trigger if exists hco_cell_ledger_guard on public.hco_cell_ledger;
create trigger hco_cell_ledger_guard before update or delete on public.hco_cell_ledger for each row execute function care_private.hco_ledger_guard();

-- Who may see / act on a cell's money.
create or replace function care_private.hco_money_access(p_actor uuid,p_cell uuid) returns text
language sql stable security definer set search_path='' as $$ select care_private.hco_service_access(p_actor,p_cell) $$;
revoke all on function care_private.hco_money_access(uuid,uuid) from public,anon,authenticated;

create or replace function public.hco_ledger_read(p_actor uuid,p_cell uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare acc text:=care_private.hco_money_access(p_actor,p_cell);area_has_leader boolean;
begin
 if acc is null then raise exception 'HCO_ACCESS_DENIED' using errcode='42501';end if;
 select exists(select 1 from public.hco_assignments a join public.hco_cells c on c.area_id=a.area_id where c.id=p_cell and a.role='area_leader' and a.active) into area_has_leader;
 return jsonb_build_object('access',acc,'threshold',(select alert_threshold from public.hco_ledger_settings where id=1),
  'can_confirm',acc in('admin','coordinator'),
  'can_approve_expenses',acc='area' or (acc in('admin','coordinator') and not area_has_leader),
  'balance',care_private.hco_cell_balance(p_cell),
  'entries',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'kind',x.kind,'amount',x.amount,'direction',x.direction,'entry_date',x.entry_date,'status',x.status,'method',x.method,
     'reference',x.reference,'receiving_officer',x.receiving_officer,'note',x.note,'reverses',x.reverses,'created_at',x.created_at,'decided_at',x.decided_at,'decision_note',x.decision_note,
     'reversed',exists(select 1 from public.hco_cell_ledger r where r.kind='reversal' and r.reverses=x.id)) order by x.created_at desc) from public.hco_cell_ledger x where x.cell_id=p_cell),'[]'::jsonb),
  'expenses',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'amount',f.amount,'description',f.description,'date',m.meeting_date,'state',care_private.hco_expense_state(f),
     'review_note',(select note from public.hco_expense_reviews where finance_id=f.id)) order by m.meeting_date desc,f.created_at desc)
   from public.hco_finances f join public.hco_meetings m on m.id=f.meeting_id where m.cell_id=p_cell and f.kind='expense' and f.voided_at is null),'[]'::jsonb),
  'alerts',coalesce((select jsonb_agg(to_jsonb(a) order by a.opened_at desc) from public.hco_balance_alerts a where a.cell_id=p_cell),'[]'::jsonb));
end$$;

-- Dashboard: every cell in the person's scope with balance and the open alert, if any.
create or replace function public.hco_balances_read(p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare t numeric:=(select alert_threshold from public.hco_ledger_settings where id=1);
begin
 if not exists(select 1 from auth.users where id=p_actor) or exists(select 1 from public.hco_access where user_id=p_actor and suspended_at is not null) then raise exception 'HCO_ACCESS_DENIED' using errcode='42501';end if;
 return jsonb_build_object('threshold',t,'cells',coalesce((select jsonb_agg(x order by (x->>'over')::numeric desc nulls last,x->>'name') from (
  select jsonb_build_object('cell_id',c.id,'name',c.name,'area',a.name,'balance',(care_private.hco_cell_balance(c.id)->>'balance')::numeric,
   'over',(select greatest(last_balance-t,0) from public.hco_balance_alerts al where al.cell_id=c.id and al.closed_at is null),
   'alert_since',(select opened_at from public.hco_balance_alerts al where al.cell_id=c.id and al.closed_at is null),
   'pending_remittances',(select count(*) from public.hco_cell_ledger l where l.cell_id=c.id and l.kind='remittance' and l.status='submitted'),
   'pending_expenses',(select count(*) from public.hco_finances f join public.hco_meetings m on m.id=f.meeting_id where m.cell_id=c.id and care_private.hco_expense_state(f)='pending')) x
  from public.hco_cells c join public.hco_areas a on a.id=c.area_id
  where c.is_active and care_private.hco_money_access(p_actor,c.id) is not null) q),'[]'::jsonb));
end$$;

create or replace function public.hco_ledger_write(p_actor uuid,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare act text:=p_data->>'action';cell uuid;acc text;e public.hco_cell_ledger;f public.hco_finances;amt numeric;req uuid:=(p_data->>'request_id')::uuid;
 today date:=(now() at time zone 'Africa/Lagos')::date;v_note text:=nullif(btrim(coalesce(p_data->>'note','')),'');area_has_leader boolean;
 target text;
begin
 if act in('remittance_confirm','remittance_reject','reverse') then
  select * into e from public.hco_cell_ledger where id=(p_data->>'id')::uuid for update;
  if not found then raise exception 'HCO_LEDGER_NOT_FOUND';end if;
  cell:=e.cell_id;
 elsif act in('expense_approve','expense_reject') then
  select * into f from public.hco_finances where id=(p_data->>'id')::uuid for update;
  if not found or f.kind<>'expense' then raise exception 'HCO_LEDGER_NOT_FOUND';end if;
  select cell_id into cell from public.hco_meetings where id=f.meeting_id;
 else cell:=(p_data->>'cell_id')::uuid;
 end if;
 acc:=care_private.hco_money_access(p_actor,cell);
 if acc is null then raise exception 'HCO_ACCESS_DENIED' using errcode='42501';end if;
 perform 1 from public.hco_cells where id=cell for update; -- one money change per cell at a time

 if act='remittance_submit' then
  if req is null then raise exception 'HCO_LEDGER_INVALID' using errcode='22023';end if;
  select * into e from public.hco_cell_ledger where request_id=req;
  if found then
   if e.cell_id<>cell or e.kind<>'remittance' or e.amount<>(p_data->>'amount')::numeric then raise exception 'HCO_LEDGER_REQUEST_REUSED' using errcode='22023';end if;
   return to_jsonb(e)||'{"replayed":true}'::jsonb;
  end if;
  amt:=(p_data->>'amount')::numeric;
  if amt is null or amt<=0 or amt<>round(amt,2) or amt>999999999999.99 then raise exception 'HCO_LEDGER_AMOUNT_INVALID' using errcode='22023';end if;
  if nullif(p_data->>'date','')::date is null or (p_data->>'date')::date>today then raise exception 'HCO_LEDGER_DATE_INVALID' using errcode='22023';end if;
  if coalesce(p_data->>'method','') not in('cash','bank_transfer','pos','other') then raise exception 'HCO_LEDGER_METHOD_REQUIRED' using errcode='22023';end if;
  if length(btrim(coalesce(p_data->>'receiving_officer','')))<2 then raise exception 'HCO_LEDGER_OFFICER_REQUIRED' using errcode='22023';end if;
  insert into public.hco_cell_ledger(cell_id,kind,amount,entry_date,status,method,reference,receiving_officer,note,request_id,created_by)
  values(cell,'remittance',amt,(p_data->>'date')::date,'submitted',p_data->>'method',nullif(btrim(coalesce(p_data->>'reference','')),''),btrim(p_data->>'receiving_officer'),v_note,req,p_actor) returning * into e;
 elsif act in('remittance_confirm','remittance_reject') then
  if acc not in('admin','coordinator') then raise exception 'HCO_COORDINATOR_OR_ADMIN_REQUIRED' using errcode='42501';end if;
  if e.kind<>'remittance' then raise exception 'HCO_LEDGER_NOT_FOUND';end if;
  target:=case when act='remittance_confirm' then 'confirmed' else 'rejected' end;
  if e.status=target then return to_jsonb(e)||'{"replayed":true}'::jsonb;end if;
  if e.status<>'submitted' then raise exception 'HCO_LEDGER_ALREADY_DECIDED';end if;
  if act='remittance_reject' and length(coalesce(v_note,''))<5 then raise exception 'HCO_LEDGER_REASON_REQUIRED' using errcode='22023';end if;
  update public.hco_cell_ledger set status=target,decided_by=p_actor,decided_at=now(),decision_note=v_note where id=e.id returning * into e;
 elsif act in('expense_approve','expense_reject') then
  select exists(select 1 from public.hco_assignments a join public.hco_cells c on c.area_id=a.area_id where c.id=cell and a.role='area_leader' and a.active) into area_has_leader;
  if not(acc='area' or (acc in('admin','coordinator') and not area_has_leader)) then raise exception 'HCO_AREA_LEADER_APPROVES_EXPENSES' using errcode='42501';end if;
  target:=case when act='expense_approve' then 'approved' else 'rejected' end;
  if care_private.hco_expense_state(f)<>'pending' then
   if care_private.hco_expense_state(f)=target then return jsonb_build_object('finance_id',f.id,'replayed',true);end if;
   raise exception 'HCO_LEDGER_ALREADY_DECIDED';
  end if;
  if act='expense_reject' and length(coalesce(v_note,''))<5 then raise exception 'HCO_LEDGER_REASON_REQUIRED' using errcode='22023';end if;
  insert into public.hco_expense_reviews(finance_id,status,note,decided_by) values(f.id,case when act='expense_approve' then 'approved' else 'rejected' end,v_note,p_actor);
  insert into public.hco_audit(actor_id,action,details) values(p_actor,act,jsonb_build_object('cell_id',cell,'finance_id',f.id,'amount',f.amount,'note',v_note));
  return jsonb_build_object('finance_id',f.id,'state',case when act='expense_approve' then 'approved' else 'rejected' end,'balance',care_private.hco_cell_balance(cell));
 elsif act in('opening','adjustment') then
  if acc not in('admin','coordinator') then raise exception 'HCO_COORDINATOR_OR_ADMIN_REQUIRED' using errcode='42501';end if;
  if req is null then raise exception 'HCO_LEDGER_INVALID' using errcode='22023';end if;
  select * into e from public.hco_cell_ledger where request_id=req;
  if found then return to_jsonb(e)||'{"replayed":true}'::jsonb;end if;
  amt:=(p_data->>'amount')::numeric;
  if amt is null or amt<=0 or amt<>round(amt,2) then raise exception 'HCO_LEDGER_AMOUNT_INVALID' using errcode='22023';end if;
  if length(coalesce(v_note,''))<5 then raise exception 'HCO_LEDGER_REASON_REQUIRED' using errcode='22023';end if;
  if act='opening' and exists(select 1 from public.hco_cell_ledger x where x.cell_id=cell and x.kind='opening' and not exists(select 1 from public.hco_cell_ledger r where r.kind='reversal' and r.reverses=x.id)) then
   raise exception 'HCO_OPENING_EXISTS_REVERSE_FIRST';
  end if;
  insert into public.hco_cell_ledger(cell_id,kind,amount,direction,entry_date,status,note,request_id,created_by)
  values(cell,act,amt,case when act='opening' or p_data->>'direction'='in' then 1 else -1 end,coalesce(nullif(p_data->>'date','')::date,today),'active',v_note,req,p_actor) returning * into e;
 elsif act='reverse' then
  if acc not in('admin','coordinator') then raise exception 'HCO_COORDINATOR_OR_ADMIN_REQUIRED' using errcode='42501';end if;
  if e.kind='reversal' or e.status not in('confirmed','active') then raise exception 'HCO_LEDGER_CANNOT_REVERSE';end if;
  if length(coalesce(v_note,''))<5 then raise exception 'HCO_LEDGER_REASON_REQUIRED' using errcode='22023';end if;
  if exists(select 1 from public.hco_cell_ledger where kind='reversal' and reverses=e.id) then raise exception 'HCO_LEDGER_ALREADY_REVERSED';end if;
  insert into public.hco_cell_ledger(cell_id,kind,amount,direction,entry_date,status,note,reverses,request_id,created_by)
  values(cell,'reversal',e.amount,-e.direction,today,'active',v_note,e.id,coalesce(req,gen_random_uuid()),p_actor) returning * into e;
 else raise exception 'HCO_LEDGER_INVALID' using errcode='22023';
 end if;
 insert into public.hco_audit(actor_id,action,details) values(p_actor,'ledger_'||act,jsonb_build_object('cell_id',cell,'entry_id',e.id,'amount',e.amount,'note',v_note));
 return to_jsonb(e)||jsonb_build_object('balance',care_private.hco_cell_balance(cell));
end$$;

-- Backfill alert state for every cell.
do $$declare c uuid;begin for c in select id from public.hco_cells loop perform care_private.hco_refresh_balance_alert(c);end loop;end$$;

revoke all on function public.hco_ledger_read(uuid,uuid),public.hco_balances_read(uuid),public.hco_ledger_write(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.hco_ledger_read(uuid,uuid),public.hco_balances_read(uuid),public.hco_ledger_write(uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
