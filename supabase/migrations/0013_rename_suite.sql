-- =====================================================================
-- den. — 0013_rename_suite.sql   (Settings rebuild, 2026-12-08)
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   drop function public.rename_suite(text);
--   grant update (name) on public.suites to authenticated;
--   create policy "suites: rename only mine"
--     on public.suites for update to authenticated
--     using      (id = (select private.my_suite_id()))
--     with check (id = (select private.my_suite_id()));
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- Settings now has a "Suite name" row, and only the suite's OWNER can
-- rename it (same as new codes and the Map's home spot).
--
-- Until now, ANY member could rename the suite straight from the
-- database (0001 gave everyone `update (name)` on suites, and the policy
-- "suites: rename only mine" let them do it to their own suite). The app
-- had no rename button, so that was an accepted known limit
-- (docs/security-review.md, finding 9). Now that there IS a button, the
-- rule moves into the database:
--
--   - The direct way in is closed: `update (name)` is taken back from
--     signed-in people, and the policy that went with it is dropped.
--     After this, nobody can write any column of `suites` directly.
--
--   - The one way in is rename_suite(new_name). It checks you're the
--     owner (private.my_owned_suite_id(), from 0007), trims spaces from
--     both ends, and refuses an empty name or one over 40 letters (the
--     same limit as the column itself, from 0005).
--
--   - Roommates see the new name live, without refreshing.
--     A rename is an UPDATE on the suite's row, and the app already
--     listens for that (0009), so their Home and Settings change at once.
--
-- New error word the app turns into friendly copy: bad_name
-- (not_owner and not_signed_in come from 0007.)
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS
-- (tests 158–169 are new).
-- Run this BEFORE trying the new Settings: the rename button calls it.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Close the direct way in
-- ---------------------------------------------------------------------
drop policy "suites: rename only mine" on public.suites;
revoke update (name) on public.suites from authenticated;

-- ---------------------------------------------------------------------
-- 2. rename_suite(new_name): owner only
--    security definer: it runs with the database's own rights, because
--    nobody is allowed to write the suites table directly any more.
-- ---------------------------------------------------------------------
create function public.rename_suite(new_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  my_suite uuid := private.my_owned_suite_id();  -- stops with not_owner otherwise
  tidy text := btrim(new_name);
begin
  if tidy is null or char_length(tidy) not between 1 and 40 then
    raise exception 'bad_name';
  end if;

  update public.suites set name = tidy where id = my_suite;
  return tidy;  -- what was saved, so the app shows exactly that
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Who may run it: signed-in people only (it checks "owner" itself)
-- ---------------------------------------------------------------------
revoke all on function public.rename_suite(text) from public, anon;
grant execute on function public.rename_suite(text) to authenticated;

commit;

-- Checks afterwards (read-only):
--
-- a) Nobody can update suites directly: should return NO rows.
--      select privilege_type, column_name from information_schema.column_privileges
--       where table_schema = 'public' and table_name = 'suites'
--         and grantee = 'authenticated' and privilege_type = 'UPDATE';
--
-- b) The function is there, for signed-in people only: should show
--    rename_suite | authenticated.
--      select routine_name, grantee from information_schema.routine_privileges
--       where routine_schema = 'public' and routine_name = 'rename_suite';
