-- Home Cell member verification. Run this entire file once after 053.
-- No bulk changes. Verification belongs to this placement and profile revision.
begin;

create table if not exists public.hco_member_checks (
  membership_id uuid primary key references public.hco_member_cells(id) on delete cascade,
  joined_at timestamptz not null,
  profile_updated_at timestamptz not null,
  revision uuid not null default gen_random_uuid(),
  checked_by uuid not null references auth.users(id),
  checked_at timestamptz not null,
  attending text not null check (attending in ('yes','no','unknown'))
);
alter table public.hco_member_checks enable row level security;
revoke all on public.hco_member_checks from public,anon,authenticated,service_role;

-- No list of contact details: the form requests one member only when opened.
create or replace view care_private.hco_check_roster as
select c.id cell_id, c.name cell_name, a.name area_name, mc.id membership_id,
       m.id member_id, m.phone is null as needs_phone, v.revision,
       case when v.joined_at=mc.joined_at and v.profile_updated_at=m.updated_at
            then v.attending end as attending
from public.hco_cells c join public.hco_areas a on a.id=c.area_id and a.is_active
left join public.hco_member_cells mc on mc.cell_id=c.id and mc.active and mc.left_at is null
left join public.care_members m on m.id=mc.member_id and m.archived_at is null
left join public.hco_member_checks v on v.membership_id=mc.id
where c.is_active;
revoke all on care_private.hco_check_roster from public,anon,authenticated,service_role;

create or replace function public.hco_member_verification(
  p_actor uuid, p_action text, p_membership uuid, p_data jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid := care_private.hco_person(p_actor);
  mc public.hco_member_cells;
  m public.care_members;
  v public.hco_member_checks;
  phone_value text; birth_m integer; birth_d integer; state text; token text;
  fields text[] := array['surname','other_names','phone','address','occupation','birthday','attending','revision'];
  checked_time timestamptz := clock_timestamp();
begin
  if p_actor is null or not exists(select from auth.users where id=p_actor)
     or exists(select from public.hco_access where user_id in (p_actor,owner_id) and suspended_at is not null)
     or exists(select from public.care_staff where user_id in (p_actor,owner_id) and not is_active)
  then raise exception 'ACCESS_DENIED' using errcode='42501'; end if;

  if p_action='progress' then
    if p_actor<>owner_id or not exists(select from public.hco_assignments
       where active and user_id=p_actor and role='coordinator')
    then raise exception 'ACCESS_DENIED' using errcode='42501'; end if;
    return (select coalesce(jsonb_agg(t order by t.area_name,t.cell_name),'[]'::jsonb) from (
      select cell_id,cell_name,area_name,count(member_id) as total,
        count(member_id) filter(where attending in ('yes','no')) as verified,
        count(member_id) filter(where attending='no') as stopped,
        count(member_id) filter(where needs_phone) as missing_phone
      from care_private.hco_check_roster group by cell_id,cell_name,area_name
    ) t);
  end if;

  -- Never infer a Cell Leader role from area oversight, staff access or report assistance.
  if p_action is null or p_action not in ('list','detail','save')
    or care_private.hco_is_admin(p_actor)
    or exists(select from public.hco_assignments where active and user_id=p_actor and role='coordinator')
    or not exists(select from public.hco_assignments where user_id=p_actor and active and role='cell_leader')
  then raise exception 'ACCESS_DENIED' using errcode='42501'; end if;
  if p_action='list' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id',r.membership_id,
      'verified',coalesce(r.attending in ('yes','no'),false),'needs_phone',r.needs_phone)),'[]'::jsonb)
      from care_private.hco_check_roster r where r.member_id is not null and exists(
        select from public.hco_assignments l join public.hco_assignments src on src.cell_id=l.cell_id
        where l.active and l.user_id=p_actor and l.role='cell_leader' and l.cell_id=r.cell_id
          and src.user_id=owner_id and src.active and src.role='cell_leader'));
  end if;

  -- Lock this placement and both assignments (including the source of a linked PIN).
  select x.* into mc from public.hco_member_cells x
    join public.hco_cells c on c.id=x.cell_id and c.is_active
    join public.hco_areas a on a.id=c.area_id and a.is_active
    join public.hco_assignments l on l.cell_id=x.cell_id and l.user_id=p_actor and l.active and l.role='cell_leader'
    join public.hco_assignments src on src.cell_id=x.cell_id and src.user_id=owner_id and src.active and src.role='cell_leader'
    where x.id=p_membership and x.active and x.left_at is null
    for share of c,a,l,src,x;
  if not found then raise exception 'ACCESS_DENIED' using errcode='42501'; end if;
  select * into m from public.care_members where id=mc.member_id and archived_at is null for update;
  if not found then raise exception 'ACCESS_DENIED' using errcode='42501'; end if;
  select * into v from public.hco_member_checks where membership_id=mc.id;
  token := concat_ws('/',mc.id,extract(epoch from mc.joined_at),extract(epoch from m.updated_at),v.revision);
  if p_action='detail' then
    return jsonb_build_object('surname',m.surname,'other_names',m.other_names,
      'phone',coalesce(m.phone,''),'address',coalesce(m.residential_address,''),
      'occupation',coalesce(m.occupation,''),'birthday',case when m.birthday_month is null then ''
        else lpad(m.birthday_month::text,2,'0')||'-'||lpad(m.birthday_day::text,2,'0') end,
      'attending',case when v.profile_updated_at=m.updated_at and v.joined_at=mc.joined_at then v.attending else '' end,
      'revision',token);
  end if;

  if jsonb_typeof(p_data) is distinct from 'object' or not (p_data ?& fields)
    or p_data - fields <> '{}'::jsonb or exists(select from jsonb_each(p_data) where jsonb_typeof(value)<>'string')
  then raise exception 'BAD_FIELDS' using errcode='22023'; end if;
  if p_data->>'revision' is distinct from token then raise exception 'STALE' using errcode='40001'; end if;
  state := p_data->>'attending';
  if state not in ('yes','no','unknown') or length(btrim(p_data->>'surname')) not between 1 and 100
    or length(btrim(p_data->>'other_names')) not between 1 and 120
    or length(p_data->>'address')>600 or length(p_data->>'occupation')>150 or length(p_data->>'phone')>32
    or (p_data->>'surname') !~ '[^[:space:]]' or (p_data->>'other_names') !~ '[^[:space:]]'
  then raise exception 'BAD_FIELDS' using errcode='22023'; end if;
  if p_data->>'birthday' <> '' then
    if p_data->>'birthday' !~ '^[0-9]{2}-[0-9]{2}$' then raise exception 'BAD_BIRTHDAY' using errcode='22023'; end if;
    birth_m := left(p_data->>'birthday',2)::int; birth_d := right(p_data->>'birthday',2)::int;
    if not care_private.valid_month_day(birth_m,birth_d) then raise exception 'BAD_BIRTHDAY' using errcode='22023'; end if;
  end if;
  begin
    phone_value := care_private.normalize_phone(p_data->>'phone');
  exception when invalid_parameter_value then raise exception 'BAD_PHONE' using errcode='22023';
  end;
  if phone_value is distinct from m.phone and phone_value like '+234%' and phone_value !~ '^[+]234[1-9][0-9]{9}$'
  then raise exception 'BAD_PHONE' using errcode='22023'; end if;

  -- Limit the write to the approved columns. No change to sign-in or consent.
  if row(m.surname,m.other_names,m.phone,m.residential_address,m.occupation,m.birthday_month,m.birthday_day)
     is distinct from row(btrim(p_data->>'surname'),btrim(p_data->>'other_names'),phone_value,
       nullif(btrim(p_data->>'address'),''),nullif(btrim(p_data->>'occupation'),''),birth_m,birth_d) then
    update public.care_members set surname=btrim(p_data->>'surname'), other_names=btrim(p_data->>'other_names'),
      phone=phone_value, residential_address=nullif(btrim(p_data->>'address'),''),
      occupation=nullif(btrim(p_data->>'occupation'),''), birthday_month=birth_m, birthday_day=birth_d,
      updated_at=now() where id=mc.member_id returning * into m;
  end if;
  insert into public.hco_member_checks(membership_id,joined_at,profile_updated_at,checked_by,checked_at,attending)
    values(mc.id,mc.joined_at,m.updated_at,p_actor,checked_time,state)
    on conflict(membership_id) do update set joined_at=excluded.joined_at, profile_updated_at=excluded.profile_updated_at,
      revision=gen_random_uuid(),checked_by=excluded.checked_by,checked_at=excluded.checked_at,attending=excluded.attending;
  insert into public.hco_audit(actor_id,action,details) values(p_actor,
    case when state='unknown' then 'member_check_pending' else 'member_verified' end,
    jsonb_build_object('cell_id',mc.cell_id,'member_id',mc.member_id,'membership_id',mc.id,
      'leader_id',owner_id,'attending',state,'checked_at',checked_time));
  return jsonb_build_object('id',mc.id,'verified',state<>'unknown','needs_phone',m.phone is null,
    'surname',m.surname,'other_names',m.other_names,'phone',m.phone);
end $$;

revoke all on function public.hco_member_verification(uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.hco_member_verification(uuid,text,uuid,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
