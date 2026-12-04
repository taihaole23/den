-- =====================================================================
-- den. — 0002_lock_rls_auto_enable.sql
--
-- public.rls_auto_enable() is NOT ours. Supabase created it for the
-- "enable RLS on new tables automatically" setting: an event trigger
-- (`ensure_rls`) calls it whenever a table is created.
--
-- It's security definer, lives in `public` (the API-exposed schema), and
-- by default EVERYONE may execute it, so Security Advisor flags it.
-- Only the event trigger should ever run it.
--
-- Safe: the function is owned by `postgres`, and `postgres` is who creates
-- tables (SQL Editor / migrations). An owner can always run its own
-- function, so the auto-RLS trigger keeps working.
--
-- Note: if the dashboard toggle is switched off and on again, Supabase may
-- recreate the function and this would need re-running.
-- =====================================================================

begin;

-- `public` is Postgres's "everyone" group. Revoking only from anon would
-- leave anon able to run it through that group.
revoke all on function public.rls_auto_enable() from public, anon, authenticated;

commit;

-- Check afterwards (read-only). who_can_run should list only postgres
-- (and possibly service_role / supabase_admin), with no `=X/` entry,
-- no anon, no authenticated:
--
--   select p.proacl as who_can_run
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname = 'public' and p.proname = 'rls_auto_enable';
