-- =====================================================================
-- den. — 0026_peek_suite.sql   (Invite links, 2026-12-19)
--
-- public.peek_suite(invite_code): "whose suite is this code for?", asked
-- BEFORE joining, so a tapped invite link can show a "Join Suite 4B?"
-- card with the suite's name and who's in it.
--
-- Normally you can only read the ONE suite you're in (0001's rules), so
-- this goes through a function that hands back just enough for the card:
--
--   { "name": "Suite 4B",
--     "members": [ { "name": "Jordan", "color": "mint", "emoji": null }, … ] }
--
--   - member names are FIRST names only (the first word)
--   - no photos, no user ids, no statuses, no locations, nothing else
--   - members in the order they moved in
--
-- GUESSING CODES
--   A wrong code counts toward the SAME limit as join_suite (0007): 10
--   wrong codes per hour per person, peeks and joins added together. So
--   peeking can't be used to guess codes any faster than joining could.
--   Like join_suite, a wrong code hands back nothing (null) instead of an
--   error, because an error would undo the written-down guess. Once the
--   limit is hit it stops with 'too_many_tries', even for the right code.
--
-- Signed-in people only (anon can't run it). Works whether or not you're
-- already in a suite: the app decides what to say ("You're in Suite 3A…").
--
-- TO UNDO (paste into the SQL Editor and run):
--   drop function public.peek_suite(text);
-- ---------------------------------------------------------------------
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Needs 0007 (private.join_attempts) and 0014 (avatar_emoji) first. Then
-- re-run supabase/tests/rls_check.sql: every line must say PASS (472–484
-- are new).
-- =====================================================================

begin;

create function public.peek_suite(invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  max_wrong constant int := 10;   -- same as join_suite: wrong codes allowed per hour
  wrong int;
  target_id uuid;
  target_name text;
begin
  if me is null then raise exception 'not_signed_in'; end if;

  -- One peek or join at a time per person (join_suite takes the same
  -- lock), so a burst of guesses sent at once can't slip past the count.
  perform 1 from public.profiles where id = me for update;
  if not found then raise exception 'no_profile'; end if;

  -- Tidy up my old guesses, then count the recent ones (peeks + joins).
  delete from private.join_attempts
   where user_id = me and attempted_at < now() - interval '1 hour';
  select count(*) into wrong from private.join_attempts where user_id = me;
  if wrong >= max_wrong then raise exception 'too_many_tries'; end if;

  select s.id, s.name into target_id, target_name
    from public.suites s
   where s.code = upper(btrim(invite_code));

  if target_id is null then
    -- Write the guess down and hand back nothing.
    insert into private.join_attempts (user_id) values (me);
    return null;
  end if;

  return jsonb_build_object(
    'name', target_name,
    'members', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'name',  split_part(btrim(p.name), ' ', 1),
                 'color', p.color,
                 'emoji', p.avatar_emoji)
               order by m.joined_at, p.name)
        from public.suite_members m
        join public.profiles p on p.id = m.user_id
       where m.suite_id = target_id
    ), '[]'::jsonb));
end;
$$;

-- Signed-in people only.
revoke all on function public.peek_suite(text) from public, anon;
grant execute on function public.peek_suite(text) to authenticated;

commit;

-- Checks afterwards (read-only):
--   Who can run it: authenticated (and postgres / service_role), never anon,
--   and no bare "=X/" entry (that would be everyone):
--     select p.proname, p.proacl from pg_proc p
--       join pg_namespace n on n.oid = p.pronamespace
--      where p.proname = 'peek_suite';
