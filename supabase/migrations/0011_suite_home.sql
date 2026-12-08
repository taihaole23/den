-- =====================================================================
-- den. — 0011_suite_home.sql   (Map step 5, 2026-12-08)
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   drop function public.set_suite_home(double precision, double precision);
--   alter table public.suites drop column home_lat, drop column home_lng;
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- The Map tab's home pin: where the suite actually lives. Until now the
-- app used a made-up downtown spot. People who aren't sharing their
-- location are drawn as grey pins next to it.
--
-- The rules, and how the database enforces them:
--
--   - One home spot per suite.
--       Two new columns on the suite's own row: home_lat, home_lng.
--       Both empty = not set yet (the app then shows no home pin).
--
--   - Only the OWNER sets it (decided 2026-12-07, same as new codes).
--       The app has no permission to write these columns directly (the
--       only update grant on suites is `name`, from 0001). The one way
--       in is set_suite_home(lat, lng), which checks you're the owner
--       (private.my_owned_suite_id(), from 0007).
--       set_suite_home(null, null) clears it again.
--
--   - Rounded to about 10 m, like everyone's spot (0010).
--
--   - Only the suite's own members can read it.
--       Nothing new needed: "suites: read only mine" (0001) already
--       covers the whole row.
--
--   - Roommates see a new spot live, without refreshing.
--       Setting it is an UPDATE on the suite's row, and the app already
--       listens for that (0009), so their maps move the pin straight away.
--
-- New error word the app turns into friendly copy: bad_spot
-- (not_owner and not_signed_in come from 0007.)
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS
-- (tests 134–145 are new).
-- Run this BEFORE trying the updated app: the app asks for these columns.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. The columns
--    Both empty, or both filled: never one without the other.
-- ---------------------------------------------------------------------
alter table public.suites
  add column home_lat double precision check (home_lat between -90 and 90),
  add column home_lng double precision check (home_lng between -180 and 180),
  add constraint suites_home_both_or_neither check ((home_lat is null) = (home_lng is null));

-- ---------------------------------------------------------------------
-- 2. set_suite_home(lat, lng): owner only
--    security definer: it runs with the database's own rights, because
--    the owner isn't allowed to write these columns directly.
-- ---------------------------------------------------------------------
create function public.set_suite_home(lat double precision, lng double precision)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  my_suite uuid := private.my_owned_suite_id();  -- stops with not_owner otherwise
begin
  -- Half a spot, or a spot that isn't on Earth.
  -- (coalesce: "null between …" is neither true nor false, so spell it out.)
  if (lat is null) <> (lng is null)
     or not coalesce(lat between -90 and 90 and lng between -180 and 180, true) then
    raise exception 'bad_spot';
  end if;

  update public.suites
     set home_lat = round(lat::numeric, 4)::double precision,
         home_lng = round(lng::numeric, 4)::double precision
   where id = my_suite;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Who may run it: signed-in people only (it checks "owner" itself)
-- ---------------------------------------------------------------------
revoke all on function public.set_suite_home(double precision, double precision) from public, anon;
grant execute on function public.set_suite_home(double precision, double precision) to authenticated;

commit;

-- Checks afterwards (read-only):
--
-- a) The columns are there: should show home_lat and home_lng.
--      select column_name from information_schema.columns
--       where table_schema = 'public' and table_name = 'suites' and column_name like 'home_%';
