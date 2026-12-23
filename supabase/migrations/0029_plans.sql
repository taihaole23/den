-- =====================================================================
-- den. — 0029_plans.sql   (Plans, task 1, 2026-12-22)
--
-- TO UNDO (paste into the SQL Editor and run; it deletes every saved plan):
--
--   begin;
--   drop trigger suite_members_drop_plans on public.suite_members;
--   drop function public.create_plan(text, timestamptz, timestamptz, text, uuid[]);
--   drop function public.update_plan(uuid, text, timestamptz, timestamptz, text, uuid[]);
--   drop function public.answer_plan(uuid, text, timestamptz, timestamptz);
--   drop function public.cancel_plan(uuid);
--   drop function public.suite_plan_busy();
--   drop table public.plan_changes;            -- also leaves live updates
--   drop table public.plan_people;             -- also drops its trigger + rule
--   drop table public.plans;
--   drop function private.drop_plans_on_leave();
--   drop function private.stamp_plan_change();
--   drop function private.my_plan_ids();
--   drop function private.check_plan(text, text, uuid[]);
--   drop function private.hold_my_suite();
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- "Invite to a plan": pick roommates, pick a time, ask them, see who's in.
-- (The app doesn't use this yet: that's plans task 2.)
--
-- Three tables:
--
--   plans         one row per plan: its name, when, and who's hosting.
--   plan_people   one row per person in a plan, with their answer:
--                   'in', 'no', or empty (hasn't answered yet).
--                 The host has a row too, always 'in'.
--   plan_changes  one row per suite: "some plan changed, at this time".
--                 Open apps listen to this and fetch the plans again.
--                 Why not listen to the plans themselves? Being taken off
--                 a plan, or a plan being cancelled, deletes a row, and
--                 live updates can't check the rules on a deleted row.
--                 (Same trick as members_changed_at in 0009.)
--
-- The rules, and how the database enforces them:
--
--   - ONLY INVITED PEOPLE CAN SEE A PLAN: its name, its host, its guests.
--     Other suitemates can only ask suite_plan_busy(), which gives back
--     "this person is busy from then to then", for people who are in.
--     They can also tell that SOME plan changed, but never which.
--   - The app can't write to any of these tables. Every change goes
--     through one of four functions, and each checks who's asking:
--       create_plan, update_plan, cancel_plan   (the last two: host only)
--       answer_plan                             (invited people only)
--   - A new start or end time clears everyone's answer but the host's.
--     Answering also says which time you were looking at, so nobody can
--     end up "in" for a time they never saw.
--   - Leaving a suite (or being removed, or deleting your account)
--     deletes the plans you host and takes you off everyone else's.
--   - At most 20 unfinished plans per host. Plans that ended more than
--     7 days ago are deleted the next time someone in the suite makes one.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS
-- (tests 554–626 are new).
-- Run this BEFORE pushing the app's side (task 2): the app asks for live
-- updates on plan_changes, and Realtime refuses a table that isn't shared.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. The tables
-- ---------------------------------------------------------------------
create table public.plans (
  id          uuid primary key default gen_random_uuid(),
  suite_id    uuid not null references public.suites (id) on delete cascade,
  host_id     uuid not null references public.profiles (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 40 and title = btrim(title)),
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  -- The host's time zone, so a ping can say "7:00 pm" and be right.
  time_zone   text not null check (char_length(time_zone) <= 64 and private.is_time_zone(time_zone)),
  created_at  timestamptz not null default now(),
  constraint plans_length check (
    ends_at >= starts_at + interval '30 minutes' and ends_at <= starts_at + interval '6 hours'
  )
);
create index plans_suite_id_idx on public.plans (suite_id);
create index plans_host_id_idx  on public.plans (host_id);

create table public.plan_people (
  plan_id  uuid not null references public.plans (id) on delete cascade,
  user_id  uuid not null references public.profiles (id) on delete cascade,
  answer   text check (answer in ('in', 'no')),   -- empty = hasn't answered
  primary key (plan_id, user_id)
);
create index plan_people_user_id_idx on public.plan_people (user_id);

create table public.plan_changes (
  suite_id    uuid primary key references public.suites (id) on delete cascade,
  changed_at  timestamptz not null default now()
);

alter table public.plans        enable row level security;
alter table public.plan_people  enable row level security;
alter table public.plan_changes enable row level security;

-- ---------------------------------------------------------------------
-- 2. Who can read what
--    Layer 1 (permissions): signed-in people may read. Nobody may write.
--    Layer 2 (rules): only plans I'm in, only my own suite's stamp.
-- ---------------------------------------------------------------------
revoke all on public.plans        from public, anon, authenticated;
revoke all on public.plan_people  from public, anon, authenticated;
revoke all on public.plan_changes from public, anon, authenticated;
grant select on public.plans        to authenticated;
grant select on public.plan_people  to authenticated;
grant select on public.plan_changes to authenticated;

-- "Which plans am I in?" (in my current suite).
-- security definer: it reads both tables without their rules. Otherwise
-- each table's rule would have to ask the other one, round and round.
-- It only ever answers about auth.uid() (the signed-in person).
create function private.my_plan_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
    from public.plans p
    join public.plan_people pp on pp.plan_id = p.id
   where pp.user_id = (select auth.uid())
     and p.suite_id = (select private.my_suite_id());
$$;

revoke all on function private.my_plan_ids() from public, anon, authenticated;
-- The rules below run as the person asking, so they must be able to call it.
grant execute on function private.my_plan_ids() to authenticated;

create policy "plans: read only the ones I'm in"
  on public.plans for select to authenticated
  using (id in (select private.my_plan_ids()));

create policy "plan_people: read everyone in the plans I'm in"
  on public.plan_people for select to authenticated
  using (plan_id in (select private.my_plan_ids()));

create policy "plan_changes: read only my suite's"
  on public.plan_changes for select to authenticated
  using (suite_id = (select private.my_suite_id()));

-- ---------------------------------------------------------------------
-- 3. The stamp: "some plan in this suite changed"
--    Runs after any change to a plan or its people, whoever made it (a
--    function below, someone leaving, an account being deleted).
--    - now() stays the same for one whole save, so a plan with 7 guests
--      stamps once, not 8 times: open apps fetch once.
--    - If the suite itself is being deleted, there's no suite left to
--      stamp, so nothing happens. (A stamp would block the delete.)
-- ---------------------------------------------------------------------
create function private.stamp_plan_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  in_suite uuid;
begin
  if tg_table_name = 'plans' then
    in_suite := case when tg_op = 'DELETE' then old.suite_id else new.suite_id end;
  else
    -- Finds nothing if the plan is gone too: the plan's own delete stamps.
    select suite_id into in_suite from public.plans
     where id = case when tg_op = 'DELETE' then old.plan_id else new.plan_id end;
  end if;

  insert into public.plan_changes (suite_id, changed_at)
  select s.id, now() from public.suites s where s.id = in_suite
  on conflict (suite_id) do update
    set changed_at = excluded.changed_at
    where plan_changes.changed_at is distinct from excluded.changed_at;

  return null;
end;
$$;

revoke all on function private.stamp_plan_change() from public, anon, authenticated;

create trigger plans_stamp_change
  after insert or update or delete on public.plans
  for each row execute function private.stamp_plan_change();

create trigger plan_people_stamp_change
  after insert or update or delete on public.plan_people
  for each row execute function private.stamp_plan_change();

-- ---------------------------------------------------------------------
-- 4. Leaving a suite (or being removed) takes my plans with me
--    The plans are locked first, so this waits its turn if the host is
--    changing one of them at that very moment.
-- ---------------------------------------------------------------------
create function private.drop_plans_on_leave()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.plans
    where suite_id = old.suite_id
      and id in (select plan_id from public.plan_people where user_id = old.user_id)
    order by id
    for update;

  delete from public.plans
   where suite_id = old.suite_id and host_id = old.user_id;

  delete from public.plan_people
   where user_id = old.user_id
     and plan_id in (select id from public.plans where suite_id = old.suite_id);

  return null;
end;
$$;

revoke all on function private.drop_plans_on_leave() from public, anon, authenticated;

create trigger suite_members_drop_plans
  after delete on public.suite_members
  for each row execute function private.drop_plans_on_leave();

-- ---------------------------------------------------------------------
-- 5. Two shared checks (private: only the functions below use them)
-- ---------------------------------------------------------------------

-- My suite, and hold my place in it until this save is done: if I'm
-- leaving at the same moment, one of the two waits for the other.
create function private.hold_my_suite()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  my_suite uuid;
begin
  select suite_id into my_suite
    from public.suite_members
   where user_id = auth.uid()
     for key share;
  if not found then raise exception 'not_in_suite'; end if;
  return my_suite;
end;
$$;

revoke all on function private.hold_my_suite() from public, anon, authenticated;

-- What "new plan" and "change it" both check. Gives back the tidied name.
create function private.check_plan(new_title text, zone text, people uuid[])
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  my_suite uuid := private.hold_my_suite();
  tidy text := regexp_replace(new_title, '^\s+|\s+$', '', 'g');
  found_n int;
begin
  if tidy is null or char_length(tidy) not between 1 and 40 then
    raise exception 'bad_title';
  end if;

  if zone is null or char_length(zone) > 64 or not private.is_time_zone(zone) then
    raise exception 'bad_time';
  end if;

  -- Count my suitemates on the list (and hold them in the suite, as above).
  -- Each is counted once and I'm never counted, so a repeat, a blank, me,
  -- or anyone from outside the suite makes the two numbers differ.
  perform 1 from public.suite_members
    where suite_id = my_suite
      and user_id = any (people)
      and user_id <> auth.uid()
    order by user_id
    for key share;
  get diagnostics found_n = row_count;
  if found_n = 0 or found_n is distinct from cardinality(people) then
    raise exception 'bad_people';
  end if;

  return tidy;
end;
$$;

revoke all on function private.check_plan(text, text, uuid[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. The four ways to change a plan
--    Errors use short codes the app turns into friendly copy:
--    not_in_suite, bad_title, bad_time, bad_people, too_many_plans,
--    not_your_plan, not_invited, plan_over, plan_moved, host_is_in,
--    bad_answer.
--    "Not your plan" and "not invited" are also the answer for a plan
--    that doesn't exist, so guessing ids tells you nothing.
-- ---------------------------------------------------------------------

create function public.create_plan(
  new_title   text,
  new_starts  timestamptz,
  new_ends    timestamptz,
  zone        text,
  people      uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_plans constant int := 20;
  me uuid := auth.uid();
  my_suite uuid;
  tidy text;
  new_id uuid;
begin
  -- One new plan at a time per person, so two at once can't both be number 20.
  perform 1 from public.profiles where id = me for no key update;

  my_suite := private.hold_my_suite();
  tidy := private.check_plan(new_title, zone, people);

  -- 5 minutes of slack for slow typing; 8 days covers "6 days ahead" in any time zone.
  if new_starts is null or new_ends is null
     or new_starts < now() - interval '5 minutes'
     or new_starts > now() + interval '8 days'
     or new_ends < new_starts + interval '30 minutes'
     or new_ends > new_starts + interval '6 hours' then
    raise exception 'bad_time';
  end if;

  -- Tidy up: plans here that ended over a week ago.
  delete from public.plans
   where suite_id = my_suite and ends_at < now() - interval '7 days';

  if (select count(*) from public.plans where host_id = me and ends_at > now()) >= max_plans then
    raise exception 'too_many_plans';
  end if;

  insert into public.plans (suite_id, host_id, title, starts_at, ends_at, time_zone)
  values (my_suite, me, tidy, new_starts, new_ends, zone)
  returning id into new_id;

  insert into public.plan_people (plan_id, user_id, answer)
  select new_id, me, 'in'
  union all
  select new_id, guest, null from unnest(people) as guest;

  return new_id;
end;
$$;

create function public.update_plan(
  plan        uuid,
  new_title   text,
  new_starts  timestamptz,
  new_ends    timestamptz,
  zone        text,
  people      uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  my_suite uuid := private.hold_my_suite();
  before_change public.plans;
  tidy text;
  moved boolean;
begin
  -- Whose plan is it? (A plan never changes host, so no lock needed yet.)
  if not exists (
    select 1 from public.plans where id = plan and suite_id = my_suite and host_id = me
  ) then
    raise exception 'not_your_plan';
  end if;

  tidy := private.check_plan(new_title, zone, people);

  -- "for update" = one change to this plan at a time. An answer sent at
  -- this moment waits here, then sees the new time.
  select * into before_change from public.plans
   where id = plan and suite_id = my_suite and host_id = me
     for update;
  if not found then raise exception 'not_your_plan'; end if;  -- cancelled just now
  if before_change.ends_at <= now() then raise exception 'plan_over'; end if;

  moved := new_starts is distinct from before_change.starts_at
        or new_ends   is distinct from before_change.ends_at;

  -- The start is only checked if it changed: a plan that already began can
  -- still be renamed or made longer. The end must still be ahead.
  if new_starts is null or new_ends is null
     or (new_starts <> before_change.starts_at
         and (new_starts < now() - interval '5 minutes'
              or new_starts > now() + interval '8 days'))
     or new_ends <= now()
     or new_ends < new_starts + interval '30 minutes'
     or new_ends > new_starts + interval '6 hours' then
    raise exception 'bad_time';
  end if;

  update public.plans
     set title = tidy, starts_at = new_starts, ends_at = new_ends, time_zone = zone
   where id = plan;

  delete from public.plan_people
   where plan_id = plan and user_id <> me and user_id <> all (people);

  -- A new time = everyone's asked again.
  if moved then
    update public.plan_people set answer = null
     where plan_id = plan and user_id <> me and answer is not null;
  end if;

  insert into public.plan_people (plan_id, user_id)
  select plan, guest from unnest(people) as guest
  on conflict (plan_id, user_id) do nothing;
end;
$$;

create function public.answer_plan(
  plan         uuid,
  new_answer   text,
  seen_starts  timestamptz,   -- the times my screen was showing
  seen_ends    timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  my_suite uuid := private.hold_my_suite();
  the_plan public.plans;
begin
  -- Lock the plan first, THEN look at it: if the host is changing it right
  -- now, this waits, and everything below sees the changed version.
  select * into the_plan from public.plans
   where id = plan and suite_id = my_suite
     for update;
  if not found or not exists (
    select 1 from public.plan_people where plan_id = plan and user_id = me
  ) then
    raise exception 'not_invited';
  end if;

  if new_answer is null or new_answer not in ('in', 'no') then
    raise exception 'bad_answer';
  end if;
  if the_plan.host_id = me then raise exception 'host_is_in'; end if;
  if the_plan.ends_at <= now() then raise exception 'plan_over'; end if;
  if seen_starts is distinct from the_plan.starts_at
     or seen_ends is distinct from the_plan.ends_at then
    raise exception 'plan_moved';
  end if;

  update public.plan_people set answer = new_answer
   where plan_id = plan and user_id = me and answer is distinct from new_answer;
end;
$$;

create function public.cancel_plan(plan uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  my_suite uuid := private.hold_my_suite();
begin
  delete from public.plans
   where id = plan and suite_id = my_suite and host_id = auth.uid();
  if not found then raise exception 'not_your_plan'; end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. "When are my suitemates busy?", for plans I'm NOT invited to
--    Only who and when, for people who are in. Sorted by person, so the
--    order doesn't group the people of one plan together.
-- ---------------------------------------------------------------------
create function public.suite_plan_busy()
returns table (user_id uuid, starts_at timestamptz, ends_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select pp.user_id, p.starts_at, p.ends_at
    from public.plans p
    join public.plan_people pp on pp.plan_id = p.id
   where p.suite_id = (select private.my_suite_id())
     and p.ends_at > now()
     and pp.answer = 'in'
     and p.id not in (select private.my_plan_ids())
   order by pp.user_id, p.starts_at;
$$;

-- ---------------------------------------------------------------------
-- 8. Who may call them: signed-in people only
-- ---------------------------------------------------------------------
revoke all on function public.create_plan(text, timestamptz, timestamptz, text, uuid[])       from public, anon;
revoke all on function public.update_plan(uuid, text, timestamptz, timestamptz, text, uuid[]) from public, anon;
revoke all on function public.answer_plan(uuid, text, timestamptz, timestamptz)               from public, anon;
revoke all on function public.cancel_plan(uuid)                                               from public, anon;
revoke all on function public.suite_plan_busy()                                               from public, anon;

grant execute on function public.create_plan(text, timestamptz, timestamptz, text, uuid[])       to authenticated;
grant execute on function public.update_plan(uuid, text, timestamptz, timestamptz, text, uuid[]) to authenticated;
grant execute on function public.answer_plan(uuid, text, timestamptz, timestamptz)               to authenticated;
grant execute on function public.cancel_plan(uuid)                                               to authenticated;
grant execute on function public.suite_plan_busy()                                               to authenticated;

-- ---------------------------------------------------------------------
-- 9. Live updates: share ONLY the stamp, never the plans
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table public.plan_changes;

commit;

-- Checks afterwards (read-only):
--
-- a) The rules: 3 rows, all SELECT.
--      select tablename, policyname, cmd from pg_policies
--       where tablename in ('plans', 'plan_people', 'plan_changes') order by 1;
--
-- b) Shared live: plan_changes is in the list, plans and plan_people aren't.
--      select tablename from pg_publication_tables where pubname = 'supabase_realtime';
