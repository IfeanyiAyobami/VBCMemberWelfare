-- 4.25.0 · Area Leader monthly report (Deacon Awos, 30 Dec 2026).
-- 1) Cell visits: every Area Leader visits at least 2 cells a month (cell, date, remarks).
-- 2) New members sent to the area: for each member the Coordinator placed in one of the area's cells,
--    the Area Leader says whether they have joined the Home Cell, and if not, why and what is being done.
-- Run once in the Member Care Supabase project after 062. Safe to re-run. Adds two tables; changes no data.
-- Access is through the app's server routes only (service role, scope checked in the route), like the
-- other Home Cell Office tables.
begin;

create table if not exists public.hco_area_visits(
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null references public.hco_areas(id),
  cell_id uuid not null references public.hco_cells(id),
  visited_on date not null,
  remarks text not null check(length(btrim(remarks)) between 3 and 2000),
  recorded_by uuid not null references auth.users(id),
  request_id uuid,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references auth.users(id)
);
create unique index if not exists hco_area_visits_request on public.hco_area_visits(request_id) where request_id is not null;
create index if not exists hco_area_visits_area_month on public.hco_area_visits(area_id, visited_on) where removed_at is null;
create index if not exists hco_area_visits_cell on public.hco_area_visits(cell_id, visited_on) where removed_at is null;

create table if not exists public.hco_area_newmember_reports(
  queue_id uuid primary key references public.hco_assignment_queue(id),
  area_id uuid not null references public.hco_areas(id),
  status text not null check(status in ('joined','not_yet')),
  reason text check(reason is null or reason in ('unreachable','away','wrong_address','other_cell','not_ready','other')),
  action text check(action is null or length(action) <= 1000),
  check_on date,
  updated_by uuid not null references auth.users(id),
  updated_at timestamptz not null default now(),
  check(status = 'joined' or (reason is not null and length(btrim(coalesce(action,''))) >= 3))
);
create index if not exists hco_area_newmember_reports_area on public.hco_area_newmember_reports(area_id, updated_at);

alter table public.hco_area_visits enable row level security;
alter table public.hco_area_newmember_reports enable row level security;
revoke all on public.hco_area_visits from public, anon, authenticated;
revoke all on public.hco_area_newmember_reports from public, anon, authenticated;
grant all on public.hco_area_visits to service_role;
grant all on public.hco_area_newmember_reports to service_role;

notify pgrst, 'reload schema';
commit;
