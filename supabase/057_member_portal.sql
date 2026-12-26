-- Run after 056. Optional personal accounts only; no staff/Auth or membership writes.
begin;
do $preflight$
begin
  if to_regprocedure('public.hco_rate_limit(text,integer,integer)') is null
     or to_regclass('public.care_member_profiles') is null
     or to_regclass('care_private.hco_review_items') is null then
    raise exception 'Check the Member Care project and previous migrations through 056 first.';
  end if;
end $preflight$;
create table if not exists care_private.portal_accounts (
  member_id uuid primary key references public.care_members(id) on delete cascade,
  contact text unique not null,
  pin_hash text not null check (pin_hash ~ '^[0-9a-f]{32}:[0-9a-f]{128}$'),
  revision uuid not null default gen_random_uuid(),
  activated_at timestamptz not null default now(),
  pin_changed_at timestamptz not null default now(),
  failures integer not null default 0,
  locked_until timestamptz,
  suspended_at timestamptz,
  session_hash text unique check(session_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz
);
create table if not exists care_private.portal_codes (
  member_id uuid primary key references public.care_members(id) on delete cascade,
  contact text not null, purpose text not null check (purpose in ('activate','reset')),
  proof text not null check (proof ~ '^[0-9a-f]{64}$'),
  verified boolean not null default false, tries int not null default 0,
  issued_at timestamptz not null default now(), expires_at timestamptz not null
);
create table if not exists care_private.portal_holds (
  member_id uuid primary key references public.care_members(id) on delete cascade
);
alter table care_private.portal_accounts enable row level security;
alter table care_private.portal_codes enable row level security;
alter table care_private.portal_holds enable row level security;
revoke all on care_private.portal_accounts,care_private.portal_codes,care_private.portal_holds
  from public,anon,authenticated,service_role;

create or replace function care_private.portal_hold() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.care_members where id=new.member_id for update;
  delete from care_private.portal_codes where member_id=new.member_id;
  update care_private.portal_accounts set session_hash=null,expires_at=null,revision=gen_random_uuid()
    where member_id=new.member_id;
  return new;
end $$;
revoke all on function care_private.portal_hold() from public,anon,authenticated;
drop trigger if exists portal_hold_added on care_private.portal_holds;
create trigger portal_hold_added after insert on care_private.portal_holds
  for each row execute function care_private.portal_hold();

-- A contact edit cannot redirect recovery or revive an old session.
create or replace function care_private.portal_revoke() returns trigger
language plpgsql security definer set search_path='' as $$
declare eligible boolean := new.archived_at is null and new.status='member';
begin
  delete from care_private.portal_codes where member_id=new.id;
  update care_private.portal_accounts set suspended_at=now(),session_hash=null,expires_at=null,
    revision=gen_random_uuid()
    where member_id=new.id and (not eligible or
      (contact is distinct from new.phone and contact is distinct from lower(new.email)));
  return new;
end $$;
revoke all on function care_private.portal_revoke() from public,anon,authenticated;
drop trigger if exists portal_contact_change on public.care_members;
create trigger portal_contact_change after update of email,phone,archived_at,status on public.care_members
  for each row when (old.email is distinct from new.email or old.phone is distinct from new.phone
    or old.archived_at is distinct from new.archived_at or old.status is distinct from new.status)
  execute function care_private.portal_revoke();

-- No arbitrary Vault name or destination is accepted. Only the server can call this.
create or replace function public.vbc_portal_delivery(p_sms boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare api text; sender text;
begin
  select decrypted_secret into api from vault.decrypted_secrets where name='vbc_member_brevo_key';
  select decrypted_secret into sender from vault.decrypted_secrets
    where name=case when p_sms then 'vbc_member_sms_sender' else 'vbc_member_email_sender' end;
  if nullif(btrim(api),'') is null or nullif(btrim(sender),'') is null then return null; end if;
  return jsonb_build_object('api',btrim(api),'sender',btrim(sender));
end $$;

-- Serialize state changes on the member row. Never accept a browser-supplied member ID.
create or replace function public.vbc_portal(p_action text, p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  contact_key text:=p->>'contact'; purpose_key text:=p->>'purpose';
  m public.care_members; a care_private.portal_accounts; c care_private.portal_codes;
  t timestamptz; cell_name text; success boolean;
begin
  if p_action='logout' then
    update care_private.portal_accounts set session_hash=null,expires_at=null where session_hash=p->>'session';
    return 'true';
  end if;
  if p_action='me' then
    select contact into contact_key from care_private.portal_accounts
      where session_hash=p->>'session' and expires_at>clock_timestamp();
  end if;
  if contact_key is null or length(contact_key) not between 3 and 254 then return null; end if;
  if (select count(*) from public.care_members where phone=contact_key or lower(email)=contact_key)<>1
    then return null; end if;
  select * into m from public.care_members where (phone=contact_key or lower(email)=contact_key)
    and archived_at is null and status='member' for update;
  if not found or exists(select 1 from care_private.portal_holds where member_id=m.id)
    or exists(select 1 from public.care_journeys where member_id=m.id and membership_review)
    then return null; end if;
  -- Historical shared numbers can also be stored on another profile without a second phone column.
  if m.phone=contact_key and exists(
    select 1 from public.care_member_profiles where member_id<>m.id and alt_contact is not null
    and position(right(contact_key,10) in regexp_replace(alt_contact,'[^0-9]','','g'))>0
  ) then return null; end if;
  select * into a from care_private.portal_accounts where member_id=m.id for update;
  t:=clock_timestamp();
  if a.suspended_at is not null or (a.member_id is not null and a.contact<>contact_key)
    or exists(select 1 from care_private.portal_accounts where contact=contact_key and member_id<>m.id)
    then return null; end if;

  if p_action in ('issue','verify','save') then
    if purpose_key is distinct from (case when a.member_id is null then 'activate' else 'reset' end)
      or coalesce(p->>'proof','') !~ '^[0-9a-f]{64}$' then return null; end if;
    select * into c from care_private.portal_codes where member_id=m.id for update;
    if p_action='issue' then
      if c.issued_at>t-interval '60 seconds' then return null; end if;
      insert into care_private.portal_codes(member_id,contact,purpose,proof,issued_at,expires_at)
      values(m.id,contact_key,purpose_key,p->>'proof',t,t+interval '10 minutes')
      on conflict(member_id) do update set contact=excluded.contact,purpose=excluded.purpose,
        proof=excluded.proof,verified=false,tries=0,issued_at=t,expires_at=excluded.expires_at;
      return 'true';
    end if;
    if c.member_id is null or c.expires_at<=t or c.tries>=5 or c.purpose<>purpose_key
      or c.contact<>contact_key then return null; end if;
    if p_action='verify' then
      if c.verified or coalesce(p->>'ticket','') !~ '^[0-9a-f]{64}$' then return null; end if;
      if c.proof<>p->>'proof' then
        update care_private.portal_codes set tries=tries+1 where member_id=m.id;
        return null;
      end if;
      update care_private.portal_codes set verified=true,proof=p->>'ticket',expires_at=t+interval '5 minutes'
        where member_id=m.id;
      return 'true';
    end if;
    if not c.verified or c.proof<>p->>'proof' then return null; end if;
    if purpose_key='activate' then
      insert into care_private.portal_accounts(member_id,contact,pin_hash) values(m.id,contact_key,p->>'pinHash');
    else
      update care_private.portal_accounts set pin_hash=p->>'pinHash',revision=gen_random_uuid(),
        pin_changed_at=t,failures=0,locked_until=null,session_hash=null,expires_at=null where member_id=m.id;
    end if;
    delete from care_private.portal_codes where member_id=m.id;
    return 'true';
  end if;

  if a.member_id is null then return null; end if;
  if p_action='me' then
    if a.session_hash is null or a.session_hash is distinct from p->>'session' or
      a.expires_at is null or a.expires_at<=t then return null; end if;
    select h.name into cell_name from public.hco_member_cells mc
      join public.hco_cells h on h.id=mc.cell_id and h.is_active
      join public.hco_areas ar on ar.id=h.area_id and ar.is_active
      where mc.member_id=m.id and mc.active order by mc.joined_at desc limit 1;
    return jsonb_build_object('name',concat_ws(' ',m.other_names,m.surname),'cell',cell_name,
      'channel',case when contact_key=m.phone then 'SMS' else 'Email' end);
  end if;
  if a.locked_until>t then return null; end if;
  if p_action='login' then
    return jsonb_build_object('pinHash',a.pin_hash,'revision',a.revision);
  end if;
  if p_action='finish' and a.revision::text=p->>'revision' then
    success:=coalesce(p->>'session','') ~ '^[0-9a-f]{64}$';
    if not success then
      update care_private.portal_accounts set failures=failures+1,locked_until=case
        when failures+1>=15 then t+interval '24 hours'
        when (failures+1)%5=0 then t+interval '15 minutes' else null end where member_id=m.id;
      return null;
    end if;
    update care_private.portal_accounts set session_hash=p->>'session',failures=0,locked_until=null,
      expires_at=t+case when p->>'remember'='true' then interval '30 days' else interval '12 hours' end
      where member_id=m.id;
    return 'true';
  end if;
  return null;
end $$;
revoke all on function public.vbc_portal_delivery(boolean),public.vbc_portal(text,jsonb) from public,anon,authenticated;
grant execute on function public.vbc_portal_delivery(boolean),public.vbc_portal(text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
