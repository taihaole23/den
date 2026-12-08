-- =====================================================================
-- den. — 0012_live_profiles.sql   (Profile page, phase 1, 2026-12-08)
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   alter publication supabase_realtime drop table public.profiles;
--   drop trigger profiles_touch_updated_at on public.profiles;
--   drop function private.touch_profile_updated_at();
--   alter table public.profiles drop column updated_at;
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- You can now change your name and colour from Settings → Profile.
-- Your roommates should see the new name / colour straight away,
-- without pull-to-refresh.
--
-- 1. profiles gets an updated_at column, stamped by the SERVER's clock on
--    every save (a trigger, same idea as statuses.updated_at in 0001).
--    Why: the app saves straight away each time you tap a colour, and
--    each save comes back to you live as well ("the echo"). If an older
--    echo arrives after a newer save, the app could flick back to the old
--    colour. With a time on each version, the app keeps the newest.
--    Nobody can set it from the app: the only update grant on profiles
--    is still (name, color) from 0001, and the trigger overwrites it anyway.
--
-- 2. profiles is added to live updates (the supabase_realtime publication).
--    Realtime checks each change against "profiles: read me and my
--    suitemates" (0001), as the person LISTENING. So you hear about your
--    own profile and your current suitemates' profiles. Nobody in another
--    suite does, and signed-out people get nothing (no grant to anon).
--    Same rule a normal fetch uses: nothing new is shared.
--    The app only listens for UPDATE. (A new profile is made before you're
--    in a suite, and joining is already announced by 0009.)
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS.
-- Run this BEFORE trying the updated app: the app now reads updated_at
-- and asks for live updates on profiles (Realtime refuses a table that
-- isn't shared yet).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. The column. Existing rows get "now" as their starting time.
-- ---------------------------------------------------------------------
alter table public.profiles
  add column updated_at timestamptz not null default now();

-- ---------------------------------------------------------------------
-- 2. The trigger that stamps it on every change ("before" = it changes
--    the row on its way in, so a faked time is simply replaced).
-- ---------------------------------------------------------------------
create function private.touch_profile_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.touch_profile_updated_at() from public, anon, authenticated;

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function private.touch_profile_updated_at();

-- ---------------------------------------------------------------------
-- 3. Live updates: share profile changes with Realtime
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table public.profiles;

commit;

-- Checks afterwards (read-only):
--
-- a) Shared with Realtime: should list locations, profiles, shopping_items,
--    statuses, suite_removals, suites.
--      select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1;
--
-- b) The trigger is there: should show one row.
--      select tgname from pg_trigger where tgname = 'profiles_touch_updated_at';
