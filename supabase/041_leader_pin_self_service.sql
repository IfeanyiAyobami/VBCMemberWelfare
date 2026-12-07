-- v4.15: Home Cell leaders change their own four-digit PIN, or reset a forgotten one with an email code.
-- Apply after 040. Safe to run more than once. Coordinators keep their existing reset (hco_leader_pin_save).
-- PINs are hashed in the app (HMAC pepper + scrypt) before they reach the database; nothing here sees a PIN.
-- Every function is server-only (service_role) and writes to hco_audit so coordinators can see what changed.
begin;

-- Current-PIN check for a signed-in leader. Same limits as sign-in: 5 tries per 15 minutes, locked after 20 failures.
create or replace function public.hco_leader_pin_attempt_user(p_user uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.hco_leader_pin_accounts;
begin
 if exists(select 1 from public.hco_cell_logins where leader_user_id=p_user) and not public.hco_cell_login_sync(p_user) then return '{}'::jsonb;end if;
 select * into r from public.hco_leader_pin_accounts where user_id=p_user for update;
 if not found or not care_private.hco_pin_eligible(p_user) then return '{}'::jsonb;end if;
 if r.window_start<=now()-interval '15 minutes' then r.attempts:=0;r.window_start:=now();end if;
 if r.attempts>=5 or r.failures>=20 then return jsonb_build_object('locked',true);end if;
 update public.hco_leader_pin_accounts set attempts=r.attempts+1,window_start=r.window_start,failures=failures+1 where user_id=p_user;
 return jsonb_build_object('user_id',p_user,'pin_hash',r.pin_hash,'version',r.version);
end$$;

-- Save the leader's own new PIN after the current PIN was verified against p_version (refuses if it changed meanwhile).
create or replace function public.hco_leader_pin_self_save(p_user uuid,p_version uuid,p_hash text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if p_hash is null or p_hash !~ '^[a-f0-9]{32}:[a-f0-9]{128}$' then raise exception 'HCO_PIN_INVALID_HASH';end if;
 if exists(select 1 from public.hco_cell_logins where leader_user_id=p_user) and not public.hco_cell_login_sync(p_user) then raise exception 'HCO_PIN_NOT_ALLOWED' using errcode='42501';end if;
 if not care_private.hco_pin_eligible(p_user) or exists(select 1 from public.hco_access where user_id=care_private.hco_person(p_user) and suspended_at is not null) then raise exception 'HCO_PIN_NOT_ALLOWED' using errcode='42501';end if;
 update public.hco_leader_pin_accounts set pin_hash=p_hash,version=gen_random_uuid(),attempts=0,failures=0,window_start=now(),updated_at=now() where user_id=p_user and version=p_version;
 if not found then raise exception 'HCO_PIN_CHANGED_ELSEWHERE';end if;
 insert into public.hco_audit(actor_id,target_user_id,action,details) values(p_user,p_user,'leader_pin_changed_by_leader','{}'::jsonb);
 return true;
end$$;

-- Find the PIN account and the real email that may receive a reset code, using the same identifiers as sign-in.
-- Returns {} when there is no single match, the account can't use a PIN, or only an internal placeholder email exists.
create or replace function public.hco_leader_pin_recovery_target(p_identity text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare matches integer; target uuid; mail text;
begin
 select count(distinct p.user_id),min(p.user_id::text)::uuid into matches,target
 from public.hco_leader_pin_accounts p
 left join public.hco_cell_logins l on l.leader_user_id=p.user_id
 join auth.users u on u.id=coalesce(l.owner_id,p.user_id)
 left join public.hco_phone_usernames n on n.user_id=u.id
 where lower(u.email)=lower(p_identity) or n.phone=p_identity or ('+'||regexp_replace(u.phone,'\D','','g'))=p_identity;
 if matches<>1 then return '{}'::jsonb;end if;
 if exists(select 1 from public.hco_cell_logins where leader_user_id=target) and not public.hco_cell_login_sync(target) then return '{}'::jsonb;end if;
 if not care_private.hco_pin_eligible(target) or exists(select 1 from public.hco_access where user_id=care_private.hco_person(target) and suspended_at is not null) then return '{}'::jsonb;end if;
 select u.email into mail from auth.users u where u.id=care_private.hco_person(target);
 if mail is null or lower(mail) like '%@home-cell.invalid' then return jsonb_build_object('user_id',target,'email',null);end if;
 return jsonb_build_object('user_id',target,'email',lower(mail),'owner_id',care_private.hco_person(target));
end$$;

-- Save a new PIN after the email code was verified. Clears the lock and signs the PIN identity out everywhere.
create or replace function public.hco_leader_pin_recover_save(p_user uuid,p_hash text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if p_hash is null or p_hash !~ '^[a-f0-9]{32}:[a-f0-9]{128}$' then raise exception 'HCO_PIN_INVALID_HASH';end if;
 if exists(select 1 from public.hco_cell_logins where leader_user_id=p_user) and not public.hco_cell_login_sync(p_user) then raise exception 'HCO_PIN_NOT_ALLOWED' using errcode='42501';end if;
 if not care_private.hco_pin_eligible(p_user) or exists(select 1 from public.hco_access where user_id=care_private.hco_person(p_user) and suspended_at is not null) then raise exception 'HCO_PIN_NOT_ALLOWED' using errcode='42501';end if;
 update public.hco_leader_pin_accounts set pin_hash=p_hash,version=gen_random_uuid(),attempts=0,failures=0,window_start=now(),updated_at=now() where user_id=p_user;
 if not found then raise exception 'HCO_PIN_NOT_ALLOWED' using errcode='42501';end if;
 insert into public.hco_access(user_id,session_revoked_after) values(p_user,clock_timestamp())
 on conflict(user_id) do update set session_revoked_after=excluded.session_revoked_after,updated_at=now();
 insert into public.hco_audit(actor_id,target_user_id,action,details) values(p_user,p_user,'leader_pin_reset_by_email','{}'::jsonb);
 return true;
end$$;

revoke all on function public.hco_leader_pin_attempt_user(uuid),public.hco_leader_pin_self_save(uuid,uuid,text),public.hco_leader_pin_recovery_target(text),public.hco_leader_pin_recover_save(uuid,text) from public,anon,authenticated;
grant execute on function public.hco_leader_pin_attempt_user(uuid),public.hco_leader_pin_self_save(uuid,uuid,text),public.hco_leader_pin_recovery_target(text),public.hco_leader_pin_recover_save(uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
