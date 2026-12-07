-- =====================================================================
-- den. — 0009_live_joins_and_leaves.sql   (2026-12-06)
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   alter publication supabase_realtime drop table public.suites;
--   drop trigger suite_members_touch_suite on public.suite_members;
--   drop function private.touch_suite_members_changed();
--   alter table public.suites drop column members_changed_at;
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- When someone joins or leaves your suite, your Home should change
-- straight away, without pull-to-refresh.
--
-- Why not just listen to suite_members?
--   - Joining adds a row there. That part would work.
--   - Leaving DELETES a row, and Realtime can't check the security rules
--     on a deleted row (there's nothing left to check), so the app never
--     listens for deletes. (See 0004_realtime.sql and 0008.)
--
-- So instead: one "the people in this suite changed" signal.
--   - The suite's own row gets a new column, members_changed_at.
--   - Whenever a row is added to or removed from suite_members (join,
--     create, leave, removed by the owner, account deleted), a trigger
--     stamps that column with the time. That's an UPDATE on `suites`.
--   - `suites` is added to live updates. Realtime checks each change
--     against "suites: read only mine" (0001), as the listener. So only
--     the people in that suite RIGHT NOW hear it. Someone who just left
--     doesn't (they're out), nobody in another suite does.
--   - The app hears "my suite's row changed" and fetches the members
--     again. The new person appears / the one who left drops off.
--
-- Nothing new is shared: members can already read their suite's whole
-- row (name, code), and the new column is just a time.
-- Nobody can set the column from the app: the only update grant on
-- suites is for `name` (0001). Only the trigger writes it.
--
-- Bonus: the same row also changes when the owner makes a new invite
-- code, or the suite is renamed. The app re-reads the suite then too,
-- so a new code shows up on everyone's Invite sheet live.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS.
-- Run this BEFORE trying the updated app: the app asks for live updates
-- on suites, and Realtime refuses a table that isn't shared yet.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. The column
-- ---------------------------------------------------------------------
alter table public.suites
  add column members_changed_at timestamptz not null default now();

-- ---------------------------------------------------------------------
-- 2. The trigger that stamps it
--    security definer: it runs with the database's own rights, because
--    the person joining / leaving isn't allowed to update this column.
--    clock_timestamp() (the real time now) instead of now() (the time
--    the transaction started), so the test file can see it change.
--    If the suite was just deleted (the last person left), the update
--    simply finds no row: nothing happens, no error.
-- ---------------------------------------------------------------------
create function private.touch_suite_members_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.suites
     set members_changed_at = clock_timestamp()
   where id = case when tg_op = 'DELETE' then old.suite_id else new.suite_id end;
  return null;
end;
$$;

revoke all on function private.touch_suite_members_changed() from public, anon, authenticated;

create trigger suite_members_touch_suite
  after insert or delete on public.suite_members
  for each row execute function private.touch_suite_members_changed();

-- ---------------------------------------------------------------------
-- 3. Live updates: share the suites table's changes with Realtime
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table public.suites;

commit;

-- Checks afterwards (read-only):
--
-- a) Shared with Realtime: should list shopping_items, statuses,
--    suite_removals, suites.
--      select tablename from pg_publication_tables where pubname = 'supabase_realtime';
--
-- b) The trigger is there: should show one row.
--      select tgname from pg_trigger where tgname = 'suite_members_touch_suite';
