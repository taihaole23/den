-- =====================================================================
-- den. — 0007_security_batch_2.sql   (2026-12-06)
--
-- Two fixes from docs/security-review.md:
--
-- 1. THE OWNER CAN REMOVE PEOPLE AND MAKE A NEW INVITE CODE (finding 1)
--    Before: a suite's code never changed, and nobody could remove
--    anyone. Someone who moved out (or saw a screenshot of the code)
--    could walk back in months later, and nobody could get them out.
--
--    remove_member(target)  owner only. Takes them out of the suite AND
--                           makes a new invite code at the same moment,
--                           so they can't just rejoin with the old one.
--                           (Removing yourself isn't allowed: that's Leave.)
--    reset_suite_code()     owner only. A new code; the old one stops
--                           working at once. Hands back the new code.
--
--    Owner only is a choice (decided 2026-12-06): if the owner is away
--    when a code leaks, nobody else can reset it. Codes don't expire.
--
-- 2. A LIMIT ON WRONG INVITE-CODE GUESSES (finding 4)
--    Before: join_suite could be called as fast as you like, so a
--    script could guess codes until it landed in SOMEBODY's suite.
--    Now: 10 wrong codes per account per hour. After that, join_suite
--    stops with 'too_many_tries' (even for the right code) until the
--    oldest wrong guess is an hour old.
--
--    ⚠️ Why a wrong code no longer stops with 'bad_code':
--    "raise exception" undoes EVERYTHING the function did, including
--    writing down the wrong guess. So a wrong code now writes it down
--    and gives back NO suite (null) instead. The app treats "no suite
--    came back" as a wrong code (src/lib/suite.ts).
--    → Update the app BEFORE running this file. An older copy of the
--      app would take "no suite" as success.
--
--    Guesses are kept in private.join_attempts (not reachable from the
--    app at all). Rows older than an hour are deleted as new ones come in.
--
-- New error words the app turns into friendly copy:
--   not_owner, not_in_suite, use_leave, too_many_tries
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Helper: give a suite a new random code (tries again on the rare clash)
-- ---------------------------------------------------------------------
create function private.new_suite_code(for_suite uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  fresh text;
begin
  loop
    begin
      update public.suites
         set code = private.generate_suite_code()
       where id = for_suite
      returning code into fresh;
      return fresh;
    exception when unique_violation then
      -- another suite already has that code: loop and try another
    end;
  end loop;
end;
$$;

-- "Which suite do I OWN?" Stops with not_signed_in / not_owner otherwise.
create function private.my_owned_suite_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  mine uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select suite_id into mine
    from public.suite_members
   where user_id = me and role = 'owner';
  if mine is null then raise exception 'not_owner'; end if;
  return mine;
end;
$$;

-- ---------------------------------------------------------------------
-- 1a. reset_suite_code()
-- ---------------------------------------------------------------------
create function public.reset_suite_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  return private.new_suite_code(private.my_owned_suite_id());
end;
$$;

-- ---------------------------------------------------------------------
-- 1b. remove_member(target)
-- ---------------------------------------------------------------------
create function public.remove_member(target uuid)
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

  -- They know the old code: change it, so they can't just rejoin.
  perform private.new_suite_code(my_suite);
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Wrong-guess limit
-- ---------------------------------------------------------------------
create table private.join_attempts (
  user_id       uuid not null references auth.users (id) on delete cascade,
  attempted_at  timestamptz not null default now()
);
create index join_attempts_user_time_idx on private.join_attempts (user_id, attempted_at);
-- Nobody but the functions below touches it.
alter table private.join_attempts enable row level security;
revoke all on private.join_attempts from public, anon, authenticated;

-- Same name and inputs as 0001's join_suite, so "create or replace"
-- keeps who may run it (signed-in people only).
create or replace function public.join_suite(invite_code text)
returns public.suites
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  max_wrong constant int := 10;   -- wrong codes allowed per hour
  wrong int;
  target public.suites;
begin
  if me is null then raise exception 'not_signed_in'; end if;

  -- One join at a time per person, so ten guesses sent at the same
  -- instant can't all slip past the count below.
  perform 1 from public.profiles where id = me for update;
  if not found then raise exception 'no_profile'; end if;

  if exists (select 1 from public.suite_members where user_id = me) then
    raise exception 'already_in_suite';
  end if;

  -- Tidy up my old guesses, then count the recent ones.
  delete from private.join_attempts
   where user_id = me and attempted_at < now() - interval '1 hour';
  select count(*) into wrong from private.join_attempts where user_id = me;
  if wrong >= max_wrong then raise exception 'too_many_tries'; end if;

  -- "for update" locks the suite row, so two people joining at the
  -- same instant can't both squeeze in as person #9.
  select * into target
    from public.suites
   where code = upper(btrim(invite_code))
   for update;

  if not found then
    -- Write the guess down and hand back nothing (see the top of this file).
    insert into private.join_attempts (user_id) values (me);
    return null;
  end if;

  if (select count(*) from public.suite_members where suite_id = target.id) >= 8 then
    raise exception 'suite_full';
  end if;

  insert into public.suite_members (suite_id, user_id, role)
  values (target.id, me, 'member');

  return target;
end;
$$;

-- ---------------------------------------------------------------------
-- Who may run what
-- ---------------------------------------------------------------------
revoke all on function private.new_suite_code(uuid)        from public, anon, authenticated;
revoke all on function private.my_owned_suite_id()         from public, anon, authenticated;
revoke all on function public.reset_suite_code()           from public, anon;
revoke all on function public.remove_member(uuid)          from public, anon;
grant execute on function public.reset_suite_code()        to authenticated;
grant execute on function public.remove_member(uuid)       to authenticated;

commit;

-- Checks afterwards (read-only):
--
-- a) Who can run the new functions. reset_suite_code and remove_member
--    should list authenticated (and postgres / service_role), never anon,
--    and no bare "=X/" entry (that would be everyone):
--      select p.proname, p.proacl from pg_proc p
--        join pg_namespace n on n.oid = p.pronamespace
--       where p.proname in ('reset_suite_code', 'remove_member', 'join_suite',
--                           'new_suite_code', 'my_owned_suite_id');
--
-- b) Guesses being counted (as admin), most recent first:
--      select user_id, count(*), max(attempted_at)
--        from private.join_attempts group by user_id order by 3 desc;
