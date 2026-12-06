-- =====================================================================
-- den. — 0005_security_batch_1.sql   (2026-12-06)
--
-- Three fixes from docs/security-review.md:
--
-- 1. NO REAL DELETES ON THE LIST (finding 8)
--    Since 0003, swiping an item HIDES it (deleted_at = now), so Undo
--    can bring it back. But 0001's real DELETE permission was still
--    there, so any member could wipe the whole list for good, with no
--    undo, from outside the app. The app never uses it, so it goes.
--    Suites being deleted still takes their list with them: that's
--    "on delete cascade", done by the database itself, not by a user.
--
-- 2. NAME LENGTHS MEASURE WHAT'S REALLY STORED (finding 5)
--    0001 checked  char_length(btrim(name)) between 1 and 30.
--    btrim cuts spaces off BEFORE measuring, so 'Al' + a million spaces
--    "measured" 2 and was saved: a 1 MB name on every roommate's phone.
--    New rule, for profiles (30), suites (40) and list items (80):
--      - the real length is 1 to N characters, and
--      - no space-like character at the very start or end
--        (\s = space, tab, newline...). Spaces in the middle are fine.
--    The app already trims before saving, so normal use doesn't change.
--    The rules keep their old names (profiles_name_check etc.), so
--    they're still easy to find.
--
-- 3. A SUITE'S LIST HOLDS AT MOST 500 ITEMS (finding 3)
--    Without a limit, one account could make its own suite and add
--    items forever, until the shared database is full and den. goes
--    read-only for EVERY suite. Now adding item 501 is refused with
--    'list_full'. (500 also stays under Supabase's 1,000-rows-per-request
--    limit, so the app always gets the whole list.)
--    What counts: every item still on the list (Need AND Got it), plus
--    items swiped away in the last day. Why count recently swiped ones
--    too: otherwise "add 500, swipe 500, repeat" gets around the limit.
--    Swiped more than a day ago = deleted for good, at the moment
--    someone next adds an item (Undo only lasts a few seconds, so
--    nobody can bring those back anyway). Undo never hits the limit:
--    it brings back an item that was still counted.
--    You (the admin, in the SQL Editor) aren't limited.
--
-- BEFORE running, check no existing row breaks the new rule
-- (read-only; should return no rows):
--
--   select 'profiles' as t, id, name from public.profiles
--    where char_length(name) > 30 or name ~ '^\s|\s$'
--   union all
--   select 'suites', id, name from public.suites
--    where char_length(name) > 40 or name ~ '^\s|\s$'
--   union all
--   select 'shopping_items', id, name from public.shopping_items
--    where char_length(name) > 80 or name ~ '^\s|\s$';
--
-- If a row shows up, the migration below would stop with
-- "check constraint ... is violated by some row" and change nothing.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS.
-- =====================================================================

begin;

-- 1. No real deletes on shopping_items ---------------------------------
drop policy "shopping_items: delete from my suite's list" on public.shopping_items;
revoke delete on public.shopping_items from authenticated;

-- 2. Honest name lengths -------------------------------------------------
-- Plain DROP (no "if exists"): if a name were wrong, the whole file
-- stops and undoes itself, instead of quietly leaving the old rule.
alter table public.profiles
  drop constraint profiles_name_check,
  add  constraint profiles_name_check
       check (char_length(name) between 1 and 30 and name !~ '^\s|\s$');

alter table public.suites
  drop constraint suites_name_check,
  add  constraint suites_name_check
       check (char_length(name) between 1 and 40 and name !~ '^\s|\s$');

alter table public.shopping_items
  drop constraint shopping_items_name_check,
  add  constraint shopping_items_name_check
       check (char_length(name) between 1 and 80 and name !~ '^\s|\s$');

-- 3. List cap -------------------------------------------------------------
-- Runs before each new item is saved (one run per item, so adding
-- 501 in a single request is caught too: each run sees the ones before it).
-- security definer: it needs to delete old swiped items, which users
-- can't do any more (fix 1).
create function private.limit_list_size()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_items constant int := 500;
  n int;
begin
  -- Not my suite (or I'm the admin): leave it alone. For a normal user
  -- the "add to my suite's list" rule refuses the item right after this.
  if new.suite_id is distinct from private.my_suite_id() then
    return new;
  end if;

  -- One add at a time per suite, so two phones adding at the same moment
  -- can't both squeeze in as item 500. Lasts only until the save is done.
  perform 1 from public.suites where id = new.suite_id for no key update;

  -- Swiped more than a day ago: gone for good.
  delete from public.shopping_items
   where suite_id = new.suite_id
     and deleted_at < now() - interval '1 day';

  select count(*) into n from public.shopping_items where suite_id = new.suite_id;
  if n >= max_items then
    raise exception 'list_full';
  end if;

  return new;
end;
$$;

-- Nobody calls it directly; only the trigger runs it.
revoke all on function private.limit_list_size() from public, anon, authenticated;

create trigger shopping_items_limit_size
  before insert on public.shopping_items
  for each row execute function private.limit_list_size();

commit;

-- Checks afterwards (read-only):
--
-- a) DELETE should be gone. This should return no rows:
--      select privilege_type from information_schema.table_privileges
--       where table_schema = 'public' and table_name = 'shopping_items'
--         and grantee = 'authenticated' and privilege_type = 'DELETE';
--
-- b) The three new rules (should show the !~ '^\s|\s$' part):
--      select conrelid::regclass, conname, pg_get_constraintdef(oid)
--        from pg_constraint
--       where conname in ('profiles_name_check', 'suites_name_check',
--                         'shopping_items_name_check');
--
-- c) The cap's trigger (should return 1 row):
--      select tgname from pg_trigger where tgname = 'shopping_items_limit_size';
