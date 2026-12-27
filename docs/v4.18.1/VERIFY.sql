-- READ ONLY. Run after 049 to inspect the 050 fixes, then again after applying 050.
select 'Convert registration scope' as check_name,
 exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='care_convert_write'
   and p.prosrc like '%assigned_convert.counsellor_id=actor_id%') as passed
union all select 'Duplicate matches respect assigned care',
 exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='care_convert_matches'
   and p.prosrc like '%j.member_id=care_members.id%')
union all select 'Import fills unknown answers and rejects conflicting ones',
 exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='care_import_row'
   and p.prosrc like '%differs from this import%'
   and p.prosrc like '%activity_team=coalesce%');

-- Should be zero after 050. No names, phone numbers or addresses are returned.
select count(*) as officially_joined_people_missing_placement_queue
from public.care_journeys j join public.care_members m on m.id=j.member_id
where j.official_joined_on is not null and m.archived_at is null
 and not exists(select 1 from public.hco_member_cells mc where mc.member_id=j.member_id and mc.active)
 and not exists(select 1 from public.hco_assignment_queue q where q.member_id=j.member_id);
