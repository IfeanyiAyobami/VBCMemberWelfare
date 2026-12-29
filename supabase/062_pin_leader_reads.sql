-- 4.24.2 · Church services, cell money and attendance reports for PIN-signed-in Cell Leaders.
-- Run once in the Member Care Supabase project after 061. Safe to re-run. No data changes.
--
-- Why: these read functions were marked STABLE, so PostgREST runs them in a READ ONLY
-- transaction. For a Cell Leader who signs in with a PIN (a separate cell login), the access
-- check calls public.hco_cell_login_sync, which updates hco_assignments to keep the cell login
-- in step with its owner. That update is refused in a read-only transaction, so the screen showed
-- "Service attendance unavailable" (and cell money / attendance reports failed the same way).
-- Marking them VOLATILE lets the access check run; the functions still only read app data.
begin;
alter function care_private.hco_service_access(uuid,uuid) volatile;
alter function public.hco_service_read(uuid,uuid,date,date) volatile;
alter function care_private.hco_money_access(uuid,uuid) volatile;
alter function public.hco_ledger_read(uuid,uuid) volatile;
alter function public.hco_balances_read(uuid) volatile;
alter function public.hco_attendance_report(uuid,date,date,uuid,uuid,text[],uuid) volatile;
notify pgrst,'reload schema';
commit;
