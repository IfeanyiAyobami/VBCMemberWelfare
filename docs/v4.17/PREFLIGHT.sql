-- VBC Member Care v4.17 schema preflight. READ-ONLY: it changes nothing.
-- Paste into Supabase -> SQL Editor -> Run. Rows 039-042 must say "yes" before you run 043-049.
-- Run it again afterwards: every row should then say "yes".
select '039 attendance correction history' as migration,
  case when to_regclass('public.hco_attendance_changes') is not null then 'yes' else 'NO - run 039' end as applied
union all select '040 register preservation',
  case when exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='hco_workspace_write' and p.prosrc like '%joined_at%') then 'yes' else 'NO - run 040' end
union all select '041 leader PIN self-service',
  case when to_regprocedure('public.hco_leader_pin_self_save(uuid,uuid,text)') is not null then 'yes' else 'NO - run 041' end
union all select '042 joining wrapper (superseded by 043)',
  case when to_regprocedure('public.care_journey_join(jsonb,uuid)') is not null then 'yes' else 'NO - run 042' end
union all select '043 Home Cell queue + CFC waiting list',
  case when to_regclass('public.hco_assignment_queue') is not null and to_regclass('public.care_cfc_waitlist') is not null
   and exists(select 1 from pg_trigger where tgname='care_journey_official_joining') then 'yes' else 'not yet (this release)' end
union all select '044 convert care, IHF details, teams, direct joining',
  case when to_regclass('public.care_convert_journeys') is not null and to_regclass('public.care_team_members') is not null then 'yes' else 'not yet (this release)' end
union all select '045 church service attendance',
  case when to_regclass('public.hco_service_sessions') is not null then 'yes' else 'not yet (this release)' end
union all select '046 attendance sheets',
  case when to_regprocedure('public.hco_attendance_report(uuid,date,date,uuid,uuid,text[],uuid)') is not null then 'yes' else 'not yet (this release)' end
union all select '047 cell balances and remittances',
  case when to_regclass('public.hco_cell_ledger') is not null then 'yes' else 'not yet (this release)' end
union all select '048 leader messages after placement',
  case when to_regclass('public.hco_assignment_notices') is not null then 'yes' else 'not yet (this release)' end
union all select '049 reviewed spreadsheet import',
  case when to_regprocedure('public.care_import_row(text,jsonb,uuid)') is not null then 'yes' else 'not yet (this release)' end
union all select 'people already waiting for CFC (after 043)',
  case when to_regclass('public.care_cfc_waitlist') is null then 'n/a'
   else (select count(*)::text from public.care_cfc_waitlist) end;
