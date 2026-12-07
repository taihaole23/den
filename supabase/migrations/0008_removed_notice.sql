-- =====================================================================
-- den. — 0008_removed_notice.sql   (Step 12b, 2026-12-06)
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   alter publication supabase_realtime drop table public.suite_removals;
--   drop table public.suite_removals;
--   create or replace function public.remove_member(target uuid)
--   returns void language plpgsql security definer set search_path = ''
--   as $$
--   declare
--     my_suite uuid := private.my_owned_suite_id();
--   begin
--     if target = auth.uid() then raise exception 'use_leave'; end if;
--     delete from public.suite_members
--      where suite_id = my_suite and user_id = target;
--     if not found then raise exception 'not_in_suite'; end if;
--     perform private.new_suite_code(my_suite);
--   end;
--   $$;
--   commit;
--
-- (That last part puts back 0007's remove_member exactly as it was.)
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- When the owner removes someone (remove_member, from 0007), the removed
-- person's app should find out straight away and say "You were removed
-- from Suite 4B", instead of silently landing on Find your suite.
-- And everyone still in the suite should see that person drop off Home
-- straight away too.
--
-- Why a new table, instead of listening for the removal itself?
-- Removing someone DELETES their suite_members row. Realtime can't check
-- the security rules on a deleted row (there's no row left to check), so
-- listening for deletes would tell everyone about removals in EVERY suite.
-- (Same reason the app never listens for DELETE: see 0004_realtime.sql.)
--
-- So instead, remove_member also writes a small note, a row in
-- suite_removals: "this person was removed from this suite, at this time".
--   - Who can read a note: the removed person, OR whoever is in that
--     suite right now. Nobody in any other suite, and nobody signed out.
--     (The removed person is no longer a member, so the first half of
--     the rule is what keeps their own note readable for them.)
--     Suitemates see only an account id and a time: the name comes from
--     `profiles`, which they can't read once that person is out.
--   - Nobody can write, change or delete notes from the app. Only
--     remove_member writes them (it runs with the database's own rights).
--   - The table is added to live updates, so the note arrives on the
--     removed person's phone the moment it's written.
--   - The suite's NAME is copied into the note: once you're out, the
--     rules no longer let you read the suite, so this is how the app
--     can still say which suite it was.
--   - One note per person: being removed again overwrites the old note
--     (an UPDATE, which the app listens for as well as INSERT).
--
-- The app also reads the note when it opens and finds you're no longer
-- in the suite it remembered, so someone whose phone was off still sees
-- the notice.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS.
-- Run this BEFORE trying the updated app: the app asks for live updates
-- on suite_removals, and Realtime refuses a table that isn't shared yet.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. The notes table
-- ---------------------------------------------------------------------
create table public.suite_removals (
  -- Whose note. Deleting the account deletes the note too.
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  -- Which suite. No link to `suites` on purpose: the note should still
  -- make sense even if that suite is deleted later.
  suite_id    uuid not null,
  suite_name  text not null,
  removed_at  timestamptz not null default now()
);

alter table public.suite_removals enable row level security;

-- Signed-in people may READ (and only read). Nothing for anon.
revoke all on public.suite_removals from public, anon, authenticated;
grant select on public.suite_removals to authenticated;

-- ...and only my own note, or notes about the suite I'm in now.
create policy "suite_removals: read my own, or my suite's"
  on public.suite_removals for select to authenticated
  using (
    user_id = (select auth.uid())
    or suite_id = (select private.my_suite_id())
  );

-- ---------------------------------------------------------------------
-- 2. remove_member now also writes the note
--    Same name and inputs as 0007's, so "create or replace" keeps who
--    may run it (signed-in people only; it checks for the owner itself).
-- ---------------------------------------------------------------------
create or replace function public.remove_member(target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  my_suite uuid := private.my_owned_suite_id();
begin
  if target = auth.uid() then raise exception 'use_leave'; end if;

  delete from public.suite_members
   where suite_id = my_suite and user_id = target;
  if not found then raise exception 'not_in_suite'; end if;

  -- The note for the removed person (overwrites an older one).
  insert into public.suite_removals (user_id, suite_id, suite_name)
  select target, s.id, s.name from public.suites s where s.id = my_suite
  on conflict (user_id) do update
    set suite_id   = excluded.suite_id,
        suite_name = excluded.suite_name,
        removed_at = now();

  -- They know the old code: change it, so they can't just rejoin.
  perform private.new_suite_code(my_suite);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Live updates: share this table's changes with Realtime
--    (Realtime still checks the read rule above for every listener, so
--    the removed person and their old suitemates hear about it, and
--    nobody else does.)
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table public.suite_removals;

commit;

-- Checks afterwards (read-only):
--
-- a) Shared with Realtime: should list statuses, shopping_items, suite_removals.
--      select tablename from pg_publication_tables where pubname = 'supabase_realtime';
--
-- b) The one read rule: should show one row, cmd = SELECT.
--      select policyname, cmd, roles from pg_policies where tablename = 'suite_removals';
