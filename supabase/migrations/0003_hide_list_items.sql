-- =====================================================================
-- den. — 0003_hide_list_items.sql   (Step 9, 2026-12-05)
--
-- Swipe-to-delete on the shared list now HIDES an item instead of
-- deleting it. Why: Undo has to put the item back exactly as it was
-- (same id, same "added by", same place in the list). A real delete
-- can't be undone that way, because the rules from 0001 only let you add
-- items AS YOURSELF (added_by always = you, created_at always = now).
-- That rule is good (nobody can fake "added by Sam"), so we keep it, and
-- instead never really delete:
--
--   swipe  → set deleted_at = now()    (the app stops showing it)
--   undo   → set deleted_at = null     (it's back, untouched)
--
-- Who can hide / un-hide: anyone in the suite. The existing UPDATE rule
-- ("shopping_items: edit my suite's list") already limits which ROWS you
-- can touch; this file only adds the COLUMN to what you may change.
--
-- Hidden rows stay in the table. They're tiny; cleaning up old ones is
-- a later job (see docs/backend-plan.md, Step 9). They still go away with
-- their suite (on delete cascade), same as before.
--
-- The real DELETE permission from 0001 is left as it is (the app just
-- doesn't use it any more).
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS.
-- =====================================================================

begin;

-- Empty = on the list. A time = hidden at that moment.
alter table public.shopping_items
  add column deleted_at timestamptz;

-- Column grants add up: this joins (name, done, done_at) from 0001.
grant update (deleted_at) on public.shopping_items to authenticated;

commit;

-- Check afterwards (read-only). Should list deleted_at among the columns
-- authenticated may UPDATE, next to name, done and done_at:
--
--   select column_name
--   from information_schema.column_privileges
--   where table_schema = 'public' and table_name = 'shopping_items'
--     and grantee = 'authenticated' and privilege_type = 'UPDATE'
--   order by column_name;
