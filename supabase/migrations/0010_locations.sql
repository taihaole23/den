-- =====================================================================
-- den. — 0010_locations.sql   (Map step 3, 2026-12-07)
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   alter publication supabase_realtime drop table public.locations;
--   drop trigger suite_members_forget_location on public.suite_members;
--   drop function private.forget_location_on_leave();
--   drop table public.locations;               -- also drops its trigger + rules
--   drop function private.prepare_location();
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- The Map tab: each person's LATEST spot, for their suitemates to see.
-- (The app doesn't send anything here yet: that's Map step 4.)
--
-- The rules from the Map plan, and how the database enforces them:
--
--   - Latest spot only, no history.
--       One row per person (user_id is the key). Each save overwrites it.
--
--   - Rounded to about 10 m.
--       A trigger rounds lat/lng to 4 decimal places on EVERY save,
--       whatever the app sends. So even a tampered app can't store a
--       more exact spot.
--
--   - "Updated X min ago" can't be faked.
--       The same trigger stamps updated_at with the server's clock, and
--       the app has no permission to write that column at all.
--
--   - Only you can write your spot, and only while you're in a suite.
--
--   - Only you and your CURRENT suitemates can read it.
--       Same rule as statuses. Other suites and signed-out people: nothing.
--
--   - Pause = your spot is wiped.
--       Turning sharing off sets lat and lng to empty (null). The row
--       stays, with no coordinates in it. Why not delete the row?
--       Realtime can't check the read rule on a deleted row (there's
--       nothing left to check), so a delete would be announced to EVERY
--       suite listening. An UPDATE is checked like a normal read, so only
--       your suitemates hear "Bob stopped sharing", live.
--       (Same reason as in 0004, 0008 and 0009.)
--       There's no delete permission for the app at all.
--
--   - Leaving the suite (or being removed) deletes your row.
--       A trigger on suite_members does that. Nobody's listening for it
--       anyway: your ex-suitemates' apps already drop you via 0009.
--       Deleting your account deletes it too (on delete cascade).
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS
-- (tests 110–133 are new).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. The table
-- ---------------------------------------------------------------------
create table public.locations (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  -- Both empty = paused (not sharing). Both filled = a spot. Never one.
  lat         double precision check (lat between -90 and 90),
  lng         double precision check (lng between -180 and 180),
  updated_at  timestamptz not null default now(),
  constraint locations_both_or_neither check ((lat is null) = (lng is null))
);

alter table public.locations enable row level security;

-- ---------------------------------------------------------------------
-- 2. Round the spot + stamp the time, on every save
--    "before" trigger = it changes the row on its way in.
--    Rounding happens before the checks above run, so they check the
--    rounded numbers.
-- ---------------------------------------------------------------------
create function private.prepare_location()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.lat := round(new.lat::numeric, 4)::double precision;
  new.lng := round(new.lng::numeric, 4)::double precision;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.prepare_location() from public, anon, authenticated;

create trigger locations_prepare
  before insert or update on public.locations
  for each row execute function private.prepare_location();

-- ---------------------------------------------------------------------
-- 3. Permissions (layer 1: which columns at all)
--    user_id is in the update list only so "upsert" works, like statuses;
--    the rules below stop anyone changing it to someone else.
--    No updated_at (the trigger sets it). No delete (pause = update).
-- ---------------------------------------------------------------------
revoke all on public.locations from public, anon, authenticated;
grant select                       on public.locations to authenticated;
grant insert (user_id, lat, lng)   on public.locations to authenticated;
grant update (user_id, lat, lng)   on public.locations to authenticated;

-- ---------------------------------------------------------------------
-- 4. Rules (layer 2: which rows)
-- ---------------------------------------------------------------------
create policy "locations: read me and my suitemates"
  on public.locations for select to authenticated
  using (
    user_id = (select auth.uid())
    or user_id in (
      select user_id from public.suite_members
       where suite_id = (select private.my_suite_id())
    )
  );

create policy "locations: create only my own, while in a suite"
  on public.locations for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select private.my_suite_id()) is not null
  );

create policy "locations: change only my own, while in a suite"
  on public.locations for update to authenticated
  using      (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (select private.my_suite_id()) is not null
  );

-- ---------------------------------------------------------------------
-- 5. Leaving a suite (or being removed) deletes your spot
--    security definer: runs with the database's own rights, because the
--    app has no delete permission on locations.
-- ---------------------------------------------------------------------
create function private.forget_location_on_leave()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.locations where user_id = old.user_id;
  return null;
end;
$$;

revoke all on function private.forget_location_on_leave() from public, anon, authenticated;

create trigger suite_members_forget_location
  after delete on public.suite_members
  for each row execute function private.forget_location_on_leave();

-- ---------------------------------------------------------------------
-- 6. Live updates: share this table's changes with Realtime
--    (Realtime checks the read rule above as each listener, so only
--    your suitemates hear your spot move.)
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table public.locations;

commit;

-- Checks afterwards (read-only):
--
-- a) Shared with Realtime: should list locations, shopping_items,
--    statuses, suite_removals, suites.
--      select tablename from pg_publication_tables where pubname = 'supabase_realtime';
--
-- b) The three rules: SELECT, INSERT, UPDATE (no DELETE).
--      select policyname, cmd from pg_policies where tablename = 'locations';
