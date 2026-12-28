-- 4.22.0 · Reliability and care follow-through.
-- Run once in the Member Care Supabase project after 060. Safe to re-run.
-- Sections are added below in order. No data is deleted by this migration.

-- ── 1. App error log ────────────────────────────────────────────────────
-- Screens report crashes here through /api/client-error (server, service
-- role). No names, phone numbers, emails or record IDs are stored: the route
-- strips them before writing. Only Church Office administrators can read it.
create table if not exists public.vbc_client_errors (
  id bigserial primary key,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  fingerprint text not null,
  kind text not null check (kind in ('error','unhandled','render','network')),
  message text not null check (char_length(message) <= 300),
  page text not null check (char_length(page) <= 120),
  version text not null check (char_length(version) <= 24),
  browser text not null default '' check (char_length(browser) <= 60),
  seen integer not null default 1 check (seen >= 1),
  day date not null default current_date
);
create unique index if not exists vbc_client_errors_day_fp on public.vbc_client_errors(day, fingerprint);
create index if not exists vbc_client_errors_last on public.vbc_client_errors(last_at desc);
alter table public.vbc_client_errors enable row level security;
revoke all on public.vbc_client_errors from anon, authenticated;
revoke all on sequence public.vbc_client_errors_id_seq from anon, authenticated;

-- Called by the server route with the service role only.
create or replace function public.vbc_client_error_log(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_fp text;
begin
  v_fp := md5(coalesce(p->>'kind','') || '|' || coalesce(p->>'message','') || '|' || coalesce(p->>'page','') || '|' || coalesce(p->>'version',''));
  insert into public.vbc_client_errors(fingerprint, kind, message, page, version, browser)
  values (v_fp, p->>'kind', left(p->>'message',300), left(p->>'page',120), left(p->>'version',24), left(coalesce(p->>'browser',''),60))
  on conflict (day, fingerprint) do update set seen = public.vbc_client_errors.seen + 1, last_at = now();
  -- Keep about 90 days.
  delete from public.vbc_client_errors where day < current_date - 90;
end $$;
revoke all on function public.vbc_client_error_log(jsonb) from public, anon, authenticated;

-- Church Office administrators read a summary for the last p_days days.
create or replace function public.vbc_client_errors_recent(p_days integer default 14)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not care_private.has_role(array['administrator']) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(row_to_json(r) order by r.last_at desc)
    from (
      select kind, message, page, version, browser,
             sum(seen)::int as seen, min(first_at) as first_at, max(last_at) as last_at,
             count(distinct day)::int as days
      from public.vbc_client_errors
      where day >= current_date - greatest(1, least(coalesce(p_days,14), 90))
      group by kind, message, page, version, browser
      limit 200
    ) r), '[]'::jsonb);
end $$;
revoke all on function public.vbc_client_errors_recent(integer) from public, anon;
grant execute on function public.vbc_client_errors_recent(integer) to authenticated;

-- ── 2. Data protection: erase a person on request ───────────────────────
-- Church Office administrators (authenticator-verified) can erase one person
-- when they ask for it. Their record stays as "Erased person" so attendance
-- totals and reports keep adding up, but every name, contact, note, message,
-- form answer and login of theirs is removed. This cannot be undone.
create table if not exists public.vbc_erasures (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null,
  reason text not null check (char_length(reason) between 5 and 300),
  erased_by uuid not null,
  erased_at timestamptz not null default now(),
  summary jsonb not null default '{}'
);
alter table public.vbc_erasures enable row level security;
revoke all on public.vbc_erasures from anon, authenticated;

create or replace function public.vbc_privacy(op text, p jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  m uuid;
  term text;
  n jsonb := '{}';
  c integer;
  rec record;
begin
  if actor is null or not care_private.has_role(array['administrator']) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'aal', '') <> 'aal2' then
    if op in ('find', 'preview', 'log') then return '{"verify":true}'; end if;
    raise exception 'Verify first' using errcode = '42501';
  end if;

  if op = 'find' then
    term := lower(btrim(coalesce(p->>'query', '')));
    if length(term) not between 3 and 120 then raise exception 'Search' using errcode = '22023'; end if;
    return coalesce((select jsonb_agg(to_jsonb(x)) from (
      select id, btrim(other_names || ' ' || surname) as name, status, phone, email,
             archived_at is not null as archived
      from public.care_members
      where not (surname = 'person' and other_names = 'Erased')
        and (strpos(lower(other_names || ' ' || surname), term) > 0
          or strpos(lower(surname || ' ' || other_names), term) > 0
          or strpos(lower(coalesce(email, '')), term) > 0
          or strpos(coalesce(phone, ''), term) > 0
          or (term ~ '^0[0-9]{10}$' and phone = '+234' || substr(term, 2)))
      order by surname, other_names limit 20) x), '[]');
  end if;

  if op = 'log' then
    return coalesce((select jsonb_agg(jsonb_build_object('at', e.erased_at, 'reason', e.reason,
        'by', coalesce(s.display_name, 'Administrator')) order by e.erased_at desc)
      from public.vbc_erasures e left join public.care_staff s on s.user_id = e.erased_by), '[]');
  end if;

  m := nullif(p->>'member', '')::uuid;
  select * into rec from public.care_members where id = m;
  if not found then raise exception 'Person' using errcode = '22023'; end if;

  -- Someone who still has a staff, Friend, leader or portal sign-in linked
  -- must have that account removed or unlinked first.
  if exists (select from care_private.worker_links where person = m) then
    return jsonb_build_object('blocked', 'This person is linked to a staff or leader sign-in. Unlink it in Data reconciliation first, then erase.');
  end if;

  if op = 'preview' then
    return jsonb_build_object(
      'name', btrim(rec.other_names || ' ' || rec.surname),
      'status', rec.status,
      'notes', (select count(*) from public.care_notes where member_id = m)
             + (select count(*) from public.care_journey_contacts where member_id = m and note <> '')
             + (select count(*) from public.care_journey_support where member_id = m),
      'messages', (select count(*) from public.care_wa_messages where member_id = m)
                + (select count(*) from public.care_message_jobs where member_id = m),
      'forms', (select count(*) from public.care_guest_submissions where member_id = m),
      'attendance', (select count(*) from public.hco_attendance where member_id = m)
                  + (select count(*) from public.hco_service_attendance where member_id = m)
                  + (select count(*) from public.care_journey_attendance where member_id = m),
      'cells', (select count(*) from public.hco_member_cells where member_id = m and active),
      'portal', exists (select from care_private.portal_accounts where member_id = m)
    );
  end if;

  if op <> 'erase' then raise exception 'Op' using errcode = '22023'; end if;
  if p->>'confirm' is distinct from 'ERASE' then raise exception 'Confirm' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p->>'reason', ''))) not between 5 and 300 then
    raise exception 'Reason' using errcode = '22023';
  end if;
  if rec.surname = 'person' and rec.other_names = 'Erased' then
    raise exception 'Already erased' using errcode = '22023';
  end if;

  -- Sign-ins and pending messages.
  delete from care_private.portal_codes where member_id = m;
  delete from care_private.portal_accounts where member_id = m;
  delete from care_private.portal_holds where member_id = m;
  delete from public.care_preference_tokens where member_id = m;
  delete from public.care_message_jobs where member_id = m;          -- delivery attempts cascade
  delete from public.care_campaign_members where member_id = m;
  delete from public.care_channel_suppressions where member_id = m;
  delete from care_private.inbox where member_id = m;
  update public.care_wa_messages set body = '', recipient = '', note = null where member_id = m;
  update public.care_wa_replies set body = '' where member_id = m;
  update public.care_wa_events set detail = '{}' where member_id = m;
  update public.care_wa_permissions set allowed = false, evidence = 'Erased' where member_id = m;

  -- Consent: everything off, history removed.
  update public.care_preferences set contact_consent = false, email_opt_in = false, sms_opt_in = false,
    celebrations_opt_in = false, programmes_opt_in = false, newsletters_opt_in = false,
    evidence_note = null, source = 'admin', updated_at = now() where member_id = m;
  delete from public.care_consent_events where member_id = m;

  -- Notes, forms and free text.
  delete from public.care_notes where member_id = m;
  delete from public.care_member_profile_changes where member_id = m;
  delete from public.care_member_profiles where member_id = m;
  delete from public.care_guest_submissions where member_id = m;
  update public.care_import_rows set mapped_data = '{"erased":true}', errors = '[]', member_id = null where member_id = m;
  update care_private.historical_guests set raw = '{"erased":true}', full_name = 'Erased person', phone = null where imported_member = m;
  update public.care_followups set summary = 'Erased' where member_id = m;
  update public.care_followup_activities set note = 'Erased' where followup_id in (select id from public.care_followups where member_id = m);
  update public.care_journey_contacts set note = 'Erased' where member_id = m;
  delete from public.care_journey_support where member_id = m;
  update public.care_journey_tasks set note = 'Erased' where member_id = m;
  update public.care_journey_events set detail = '{}' where member_id = m;
  update public.care_journey_previous_visits set evidence = 'Erased' where member_id = m;
  update public.care_journey_attendance set evidence = 'Erased' where member_id = m;
  perform set_config('care.cfc_sync', 'on', true);
  update public.care_journey_cfc_attendance set note = 'Erased' where member_id = m;
  perform set_config('care.cfc_sync', 'off', true);
  update public.care_cfc_attendance set note = 'Erased' where member_id = m;
  update public.care_cfc_waitlist set note = null where member_id = m;
  update public.care_journeys set direct_joining_reason = null where member_id = m;
  update public.care_convert_journeys set source_note = null, next_action = null, review_note = null where member_id = m;
  update public.care_convert_events set note = null, detail = '{}' where journey_id in (select id from public.care_convert_journeys where member_id = m);
  update public.hco_attendance set notes = null where member_id = m;
  update public.hco_visits set notes = null, request_payload = '{}' where member_id = m;
  update public.hco_assignment_queue set note = null where member_id = m;
  update public.hco_member_transfers set reason = 'Erased', decision_reason = null where member_id = m;
  update public.hco_service_changes set reason = null where member_id = m;
  update care_private.roster_reviews set reason = 'Erased' where person = m;
  update care_private.care_work set title = 'Erased person' where person = m;
  delete from care_private.connections where person = m or other = m;
  delete from care_private.safety where person = m;

  -- Leave every Home Cell; attendance counts stay.
  update public.hco_member_cells set active = false, left_at = coalesce(left_at, now()) where member_id = m and active;

  -- The person record itself.
  update public.care_members set surname = 'person', other_names = 'Erased', email = null, phone = null,
    whatsapp = null, occupation = null, gender = null, age_range = null, marital_status = null,
    residential_address = null, birthday_month = null, birthday_day = null, anniversary_month = null,
    anniversary_day = null, archived_at = coalesce(archived_at, now()), updated_at = now()
  where id = m;

  insert into public.vbc_erasures(member_id, reason, erased_by, summary)
  values (m, btrim(p->>'reason'), actor, jsonb_build_object('status', rec.status));
  return jsonb_build_object('erased', true);
end $$;
revoke all on function public.vbc_privacy(text, jsonb) from public, anon;
grant execute on function public.vbc_privacy(text, jsonb) to authenticated;

-- ── 3. First-contact alerts ─────────────────────────────────────────────
-- A visitor who agreed to be contacted should hear from their Friend within
-- the policy window (48 hours by default, Follow Through settings). When that
-- passes with no recorded conversation, the Friend sees them first; a day
-- later, or straight away if nobody is assigned, the Coordinator sees them.
create or replace function public.vbc_first_contact_alerts()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  friend boolean := care_private.journey_cap('friend');
  coord boolean := care_private.journey_cap('coordinator');
  hrs integer := coalesce((select first_contact_hours from public.care_journey_policy where id = 1), 48);
begin
  if me is null or not (friend or coord) then
    raise exception 'Journey access has not been assigned to this staff account.' using errcode = '42501';
  end if;
  return (
    with late as (
      select j.member_id, btrim(m.other_names || ' ' || m.surname) as name, j.assigned_to,
             s.display_name as friend_name, m.created_at as registered_at,
             floor(extract(epoch from (now() - (m.created_at + make_interval(hours => hrs)))) / 3600)::int as hours_late
      from public.care_journeys j
      join public.care_members m on m.id = j.member_id and m.archived_at is null and m.status <> 'member'
      join public.care_preferences cp on cp.member_id = j.member_id and cp.contact_consent
      left join public.care_staff s on s.user_id = j.assigned_to
      where j.followup_state = 'active'
        and m.created_at + make_interval(hours => hrs) < now()
        and m.created_at > now() - interval '60 days'
        and not exists (select 1 from public.care_journey_contacts c where c.member_id = j.member_id)
        and not exists (select 1 from public.care_followup_activities e join public.care_followups x on x.id = e.followup_id where x.member_id = j.member_id)
    )
    select jsonb_build_object(
      'hours', hrs,
      'mine', coalesce((select jsonb_agg(jsonb_build_object('member_id', member_id, 'name', name, 'hours_late', hours_late) order by hours_late desc)
                        from late where assigned_to = me), '[]'::jsonb),
      'team', case when coord then coalesce((select jsonb_agg(jsonb_build_object('member_id', member_id, 'name', name, 'hours_late', hours_late,
                                    'friend', coalesce(friend_name, ''), 'unassigned', assigned_to is null) order by assigned_to is not null, hours_late desc)
                        from (select * from late where assigned_to is null or hours_late >= 24 limit 100) t), '[]'::jsonb) end
    )
  );
end $$;
revoke all on function public.vbc_first_contact_alerts() from public, anon;
grant execute on function public.vbc_first_contact_alerts() to authenticated;

-- ── 4. Morning WhatsApp digest for Friends (pilot, OFF by default) ──────
-- A Friend who opts in with their own WhatsApp number gets one short message
-- at 7am Lagos time when people are waiting for them: "3 people to contact
-- today". It names nobody. Nothing sends until Church Office runs:
--   update care_private.friend_digest_switch set live = true;
-- and the Meta template "vbc_friend_daily_care" (one number parameter) is
-- approved. Each message costs a WhatsApp conversation fee. Re-running this
-- migration never turns it on.
create table if not exists care_private.friend_digest_switch (id boolean primary key check (id), live boolean not null default false);
insert into care_private.friend_digest_switch(id) values (true) on conflict do nothing;
create table if not exists care_private.friend_digest_subscribers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone text unique not null check (phone ~ '^[+]234[789][0-9]{9}$'),
  consent_note text not null check (length(trim(consent_note)) >= 5),
  opted_in_at timestamptz not null default now(),
  enabled boolean not null default true
);
create table if not exists care_private.friend_digest_dispatch (
  day date not null, recipient uuid not null, waiting int not null,
  claimed_at timestamptz not null default now(),
  state text not null default 'unknown' check (state in ('unknown','accepted','rejected')),
  provider_ref text, primary key (day, recipient)
);
revoke all on care_private.friend_digest_switch, care_private.friend_digest_subscribers, care_private.friend_digest_dispatch from public, anon, authenticated;

create or replace function care_private.friend_digest_targets(p_day date)
returns table(recipient uuid, destination text, waiting integer)
language sql stable set search_path = '' as $$
  select s.user_id, s.phone, count(distinct j.member_id)::int
  from care_private.friend_digest_subscribers s
  join public.care_journey_roles r on r.user_id = s.user_id and r.capability = 'friend'
  join public.care_staff st on st.user_id = s.user_id and st.is_active
  join public.care_journeys j on j.assigned_to = s.user_id and j.followup_state = 'active'
  join public.care_members m on m.id = j.member_id and m.archived_at is null and m.status <> 'member'
  join public.care_preferences cp on cp.member_id = j.member_id and cp.contact_consent
  where s.enabled
    and (
      exists (select 1 from public.care_journey_tasks t where t.member_id = j.member_id and t.status = 'open'
              and (t.due_at at time zone 'Africa/Lagos')::date <= p_day)
      or (not exists (select 1 from public.care_journey_contacts c where c.member_id = j.member_id)
          and ((m.created_at + make_interval(hours => coalesce((select first_contact_hours from public.care_journey_policy where id = 1), 48)))
               at time zone 'Africa/Lagos')::date <= p_day)
    )
  group by s.user_id, s.phone
  having count(distinct j.member_id) > 0
$$;
revoke all on function care_private.friend_digest_targets(date) from public, anon, authenticated;

create or replace function public.vbc_claim_friend_digests()
returns table(recipient uuid, destination text, waiting integer, day date)
language plpgsql security definer set search_path = '' as $$
declare t timestamp := clock_timestamp() at time zone 'Africa/Lagos'; d date := t::date;
begin
  if not exists (select 1 from care_private.friend_digest_switch where live) then return; end if;
  if extract(hour from t) <> 7 then return; end if;
  return query
  with targets as materialized (select * from care_private.friend_digest_targets(d)),
  claimed as (
    insert into care_private.friend_digest_dispatch(day, recipient, waiting)
    select d, q.recipient, q.waiting from targets q
    where not exists (select 1 from care_private.friend_digest_dispatch h where h.day = d and h.recipient = q.recipient)
    order by q.recipient limit 5 on conflict do nothing returning friend_digest_dispatch.recipient)
  select q.recipient, q.destination, q.waiting, d from targets q join claimed k on k.recipient = q.recipient;
end $$;
create or replace function public.vbc_finish_friend_digest(p_day date, p_id uuid, p_state text, p_ref text)
returns void language sql security definer set search_path = '' as $$
  update care_private.friend_digest_dispatch set state = p_state, provider_ref = left(p_ref, 200)
  where day = p_day and recipient = p_id and state = 'unknown'
$$;
revoke all on function public.vbc_claim_friend_digests(), public.vbc_finish_friend_digest(date, uuid, text, text) from public, anon, authenticated;
grant execute on function public.vbc_claim_friend_digests(), public.vbc_finish_friend_digest(date, uuid, text, text) to service_role;

-- A Friend opts in or out for their own number.
create or replace function public.vbc_friend_digest(op text, p jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); ph text;
begin
  if me is null or not care_private.journey_cap('friend') then raise exception 'Not allowed' using errcode = '42501'; end if;
  if op = 'join' then
    ph := regexp_replace(coalesce(p->>'phone', ''), '[^0-9+]', '', 'g');
    if ph ~ '^0[789][0-9]{9}$' then ph := '+234' || substr(ph, 2); end if;
    if ph !~ '^[+]234[789][0-9]{9}$' then raise exception 'Phone' using errcode = '22023'; end if;
    insert into care_private.friend_digest_subscribers(user_id, phone, consent_note, enabled)
    values (me, ph, 'Opted in by the Friend in the app on ' || to_char(now() at time zone 'Africa/Lagos', 'YYYY-MM-DD'), true)
    on conflict (user_id) do update set phone = excluded.phone, consent_note = excluded.consent_note, opted_in_at = now(), enabled = true;
  elsif op = 'leave' then
    delete from care_private.friend_digest_subscribers where user_id = me;
  elsif op <> 'status' then
    raise exception 'Op' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'live', exists (select 1 from care_private.friend_digest_switch where live),
    'joined', exists (select 1 from care_private.friend_digest_subscribers where user_id = me and enabled),
    'phone', (select '•••• ' || right(phone, 4) from care_private.friend_digest_subscribers where user_id = me));
end $$;
revoke all on function public.vbc_friend_digest(text, jsonb) from public, anon;
grant execute on function public.vbc_friend_digest(text, jsonb) to authenticated;
