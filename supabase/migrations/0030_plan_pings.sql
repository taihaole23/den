-- =====================================================================
-- den. — 0030_plan_pings.sql   (Plans, task 5, 2026-12-22)
--
-- TO UNDO (paste into the SQL Editor and run; plans themselves stay).
-- Do these two first: put the previous version of the app back (it reads
-- ping_plans), and deploy the previous send-pings.
--
--   begin;
--   -- The kick goes back to 0020's version FIRST: it must stop looking at
--   -- plan_pings before that table goes, or status pings would stop too.
--   create or replace function private.kick_send_pings()
--   returns void
--   language plpgsql
--   set search_path = ''
--   as $$
--   declare
--     base   text;
--     secret text;
--   begin
--     if not exists (select 1 from public.ping_queue where send_after <= now()) then
--       return;
--     end if;
--     select decrypted_secret into base   from vault.decrypted_secrets where name = 'project_url';
--     select decrypted_secret into secret from vault.decrypted_secrets where name = 'send_pings_secret';
--     if base is null or secret is null then
--       raise exception 'send_pings_not_set_up';
--     end if;
--     perform net.http_post(
--       url                  := rtrim(base, '/') || '/functions/v1/send-pings',
--       body                 := '{}'::jsonb,
--       headers              := jsonb_build_object(
--                                 'Content-Type', 'application/json',
--                                 'x-den-secret', secret),
--       timeout_milliseconds := 10000
--     );
--   end;
--   $$;
--   select cron.unschedule('plans-cleanup');
--   drop trigger plan_people_ping_asked    on public.plan_people;
--   drop trigger plan_people_ping_answered on public.plan_people;
--   drop trigger plan_people_drop_pings    on public.plan_people;
--   drop trigger plans_ping_moved          on public.plans;
--   drop trigger plans_ping_cancelled      on public.plans;
--   drop function private.ping_plan_asked();
--   drop function private.ping_plan_answered();
--   drop function private.drop_plan_pings();
--   drop function private.ping_plan_moved();
--   drop function private.ping_plan_cancelled();
--   drop function public.claim_due_plan_pings(integer);
--   drop table public.plan_pings;
--   alter table public.notification_prefs drop column ping_plans;
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- "Dinner tonight?" / "Eric's asking. 7:00 pm. You in?"
--
-- Same shape as status pings: the database writes a note ("tell Jordan
-- about this"), and the send-pings function picks the notes up every 5 s.
-- The app never sends a ping itself, so closing den. right after asking
-- can't lose one.
--
-- plan_pings is that pile of notes. One row = one ping to one person:
--
--   asked      someone was added to a plan      → them          now
--   moved      new start or end time            → every guest   after 10 s
--   answered   a guest said yes or no           → the host      after 10 s
--   cancelled  the host cancelled before it was
--              over                             → guests who
--                                                 didn't say no now
--
--   - The 10 s: change your mind, or drag the time twice, and the note is
--     replaced, so it's one ping, not three.
--   - Still waiting to be asked? A move adds nothing (the ask will say the
--     new time), and a cancel throws the ask away and says nothing.
--   - Only what people do in the app makes a ping. Deleting an account,
--     clean-ups and edits from the SQL Editor don't. (A host who leaves the
--     suite adds "cancelled" rows, but those are left out below.)
--
-- claim_due_plan_pings hands the due ones to send-pings and DELETES them
-- in the same step, so nothing is ever sent twice. Left out for good:
--   - the two people no longer share a suite
--   - the plan is gone, or the guest was taken off it (not for 'cancelled')
--   - asked / moved: the plan is over, or they've already answered. (One
--     that has only started still counts: you can be asked to join late.)
--   - answered: the answer was cleared since (the host moved the time)
--   - more than 30 minutes late
-- And no phones come back if the person muted whoever did it, or switched
-- "Plans" off (ping_plans, new here). The "Status pings" master switch is
-- about statuses only. Asleep or in quiet hours = `quiet`: it's still
-- delivered, on the silent channel, like a poke.
--
-- Also: a nightly clean-up. 0029 only deletes old plans when someone makes
-- a new one, so a suite that stops making plans would keep its last ones
-- forever. /privacy says about a week.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Needs 0029. Then re-run supabase/tests/rls_check.sql: every line must
-- say PASS (627 onwards are new). THEN deploy send-pings, then push the
-- app (it reads ping_plans).
-- Between this and the deploy, plan pings wait in the pile, and ones over
-- 30 minutes late are never sent.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. The "Plans" switch (on by default)
-- ---------------------------------------------------------------------
alter table public.notification_prefs add column ping_plans boolean not null default true;
-- Reading is allowed for the whole row already (0021); writing is per column.
grant insert (ping_plans) on public.notification_prefs to authenticated;
grant update (ping_plans) on public.notification_prefs to authenticated;

-- ---------------------------------------------------------------------
-- 2. The pile
-- ---------------------------------------------------------------------
create table public.plan_pings (
  kind        text not null check (kind in ('asked', 'moved', 'answered', 'cancelled')),
  plan_id     uuid not null,   -- no link to plans: "cancelled" outlives the plan
  to_user     uuid not null references public.profiles (id) on delete cascade,
  from_user   uuid not null references public.profiles (id) on delete cascade,
  -- Copies, for "cancelled". The others read the plan again when they're sent.
  title       text not null,
  starts_at   timestamptz not null,
  time_zone   text not null,
  send_after  timestamptz not null,
  primary key (plan_id, kind, to_user, from_user)   -- same again = replace
);
create index plan_pings_send_after_idx on public.plan_pings (send_after);
create index plan_pings_to_user_idx    on public.plan_pings (to_user);
create index plan_pings_from_user_idx  on public.plan_pings (from_user);

-- Nobody gets in, not even the sender: only the functions below, which
-- run as the owner. (RLS on with no rules is a second lock.)
alter table public.plan_pings enable row level security;
revoke all on public.plan_pings from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. Filling it
--    All security definer: they run inside the plan functions of 0029,
--    where auth.uid() is still the person who tapped.
-- ---------------------------------------------------------------------

-- Added to a plan → asked.
create function private.ping_plan_asked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.plan_pings as q (kind, plan_id, to_user, from_user, title, starts_at, time_zone, send_after)
  select 'asked', p.id, new.user_id, p.host_id, p.title, p.starts_at, p.time_zone, now()
    from public.plans p
   where p.id = new.plan_id
     and p.host_id <> new.user_id      -- the host's own row
     and p.host_id = auth.uid()
  on conflict (plan_id, kind, to_user, from_user) do update
    set title = excluded.title, starts_at = excluded.starts_at,
        time_zone = excluded.time_zone, send_after = excluded.send_after;
  return null;
end;
$$;

-- A new time → moved.
create function private.ping_plan_moved()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.host_id is distinct from auth.uid() then return null; end if;

  -- "for update": if the sender is taking an "asked" away right now, wait
  -- for it. Then it's gone, that person was told the OLD time, and they do
  -- need "moved".
  with waiting as (
    select a.to_user from public.plan_pings a
     where a.plan_id = new.id and a.kind = 'asked'
       for update
  )
  insert into public.plan_pings as q (kind, plan_id, to_user, from_user, title, starts_at, time_zone, send_after)
  select 'moved', new.id, pp.user_id, new.host_id, new.title, new.starts_at, new.time_zone, now() + interval '10 seconds'
    from public.plan_people pp
   where pp.plan_id = new.id
     and pp.user_id <> new.host_id
     and pp.user_id not in (select w.to_user from waiting w)
  on conflict (plan_id, kind, to_user, from_user) do update
    set title = excluded.title, starts_at = excluded.starts_at,
        time_zone = excluded.time_zone, send_after = excluded.send_after;
  return null;
end;
$$;

-- A guest answers → answered. (The host clearing answers isn't an answer.)
create function private.ping_plan_answered()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.answer is null or new.user_id is distinct from auth.uid() then return null; end if;

  insert into public.plan_pings as q (kind, plan_id, to_user, from_user, title, starts_at, time_zone, send_after)
  select 'answered', p.id, p.host_id, new.user_id, p.title, p.starts_at, p.time_zone, now() + interval '10 seconds'
    from public.plans p
   where p.id = new.plan_id
     and p.host_id <> new.user_id
  on conflict (plan_id, kind, to_user, from_user) do update
    set title = excluded.title, starts_at = excluded.starts_at,
        time_zone = excluded.time_zone, send_after = excluded.send_after;
  return null;
end;
$$;

-- Taken off a plan (or left the suite) → forget what was waiting about them.
create function private.drop_plan_pings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.plan_pings q
   where q.plan_id = old.plan_id
     and q.kind <> 'cancelled'
     and old.user_id in (q.to_user, q.from_user);
  return null;
end;
$$;

-- Cancelled. BEFORE the delete, while the guests and their answers are
-- still there to read.
create function private.ping_plan_cancelled()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  never_asked uuid[];
begin
  -- Nothing else about this plan is worth saying now. Remember who hadn't
  -- even been asked yet. (This waits if the sender is taking one right now.)
  with dropped as (
    delete from public.plan_pings q where q.plan_id = old.id returning q.kind, q.to_user
  )
  select coalesce(array_agg(d.to_user) filter (where d.kind = 'asked'), '{}')
    into never_asked from dropped d;

  if old.host_id = auth.uid() and old.ends_at > now() then
    insert into public.plan_pings (kind, plan_id, to_user, from_user, title, starts_at, time_zone, send_after)
    select 'cancelled', old.id, pp.user_id, old.host_id, old.title, old.starts_at, old.time_zone, now()
      from public.plan_people pp
     where pp.plan_id = old.id
       and pp.user_id <> old.host_id
       and pp.answer is distinct from 'no'
       and pp.user_id <> all (never_asked);
  end if;
  return old;   -- go ahead with the delete
end;
$$;

revoke all on function private.ping_plan_asked()     from public, anon, authenticated, service_role;
revoke all on function private.ping_plan_moved()     from public, anon, authenticated, service_role;
revoke all on function private.ping_plan_answered()  from public, anon, authenticated, service_role;
revoke all on function private.drop_plan_pings()     from public, anon, authenticated, service_role;
revoke all on function private.ping_plan_cancelled() from public, anon, authenticated, service_role;

create trigger plan_people_ping_asked
  after insert on public.plan_people
  for each row execute function private.ping_plan_asked();

create trigger plan_people_ping_answered
  after update of answer on public.plan_people
  for each row when (new.answer is distinct from old.answer)
  execute function private.ping_plan_answered();

create trigger plan_people_drop_pings
  after delete on public.plan_people
  for each row execute function private.drop_plan_pings();

create trigger plans_ping_moved
  after update of starts_at, ends_at on public.plans
  for each row when (new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at)
  execute function private.ping_plan_moved();

create trigger plans_ping_cancelled
  before delete on public.plans
  for each row execute function private.ping_plan_cancelled();

-- ---------------------------------------------------------------------
-- 4. Emptying it (send-pings only)
--    Two steps on purpose. First take the due rows. Only then, in a new
--    statement, read the plans: that way a move saved just before the rows
--    were taken is always seen, and nobody is asked for an old time.
-- ---------------------------------------------------------------------
create function public.claim_due_plan_pings(max_rows integer default 50)
returns table (
  kind        text,
  plan_id     uuid,
  from_user   uuid,         -- who did it
  from_name   text,
  from_avatar text,         -- their photo in the avatars bucket (null = none)
  title       text,         -- the plan's name now (as it was, if cancelled)
  starts_at   timestamptz,
  time_zone   text,
  answer      text,         -- 'in' / 'no', only for 'answered'
  quiet       boolean,      -- true = use the silent channel
  tokens      text[]        -- empty: muted, Plans switched off, or no phone
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  taken public.plan_pings[];
begin
  with due as (
    select q.plan_id, q.kind, q.to_user, q.from_user
      from public.plan_pings q
     where q.send_after <= now()
     order by q.send_after
     limit least(greatest(coalesce(max_rows, 50), 1), 200)
     for update skip locked            -- two runs at once never get the same row
  ),
  gone as (
    delete from public.plan_pings q
     using due d
     where q.plan_id = d.plan_id and q.kind = d.kind
       and q.to_user = d.to_user and q.from_user = d.from_user
    returning q
  )
  select array_agg(g.q) into taken from gone g;

  return query
  select t.kind, t.plan_id, t.from_user, who.name, who.avatar_path,
         coalesce(p.title, t.title),
         coalesce(p.starts_at, t.starts_at),
         coalesce(p.time_zone, t.time_zone),
         case when t.kind = 'answered' then guest.answer end,
         private.is_quiet_now(t.to_user),
         case
           when not coalesce(np.ping_plans, true) then '{}'::text[]     -- no row = on
           when exists (
             select 1 from public.ping_mutes mu
              where mu.user_id = t.to_user and mu.muted_id = t.from_user
           ) then '{}'::text[]
           else coalesce((
             select array_agg(pt.token order by pt.token)
               from public.push_tokens pt where pt.user_id = t.to_user
           ), '{}'::text[])
         end
    from unnest(taken) t
    join public.profiles who on who.id = t.from_user
    -- Still in one suite together?
    join public.suite_members a on a.user_id = t.from_user
    join public.suite_members b on b.user_id = t.to_user and b.suite_id = a.suite_id
    left join public.plans p on p.id = t.plan_id and p.suite_id = a.suite_id
    left join public.plan_people guest
           on guest.plan_id = p.id
          and guest.user_id = case when t.kind = 'answered' then t.from_user else t.to_user end
    left join public.notification_prefs np on np.user_id = t.to_user
   where t.send_after >= now() - interval '30 minutes'
     and case
           when t.kind = 'cancelled' then true
           when guest.user_id is null then false                   -- plan gone, or taken off it
           when t.kind = 'answered' then guest.answer is not null  -- cleared since: old news
           else p.ends_at > now() and guest.answer is null         -- asked / moved
         end
   order by t.send_after;
end;
$$;

revoke all on function public.claim_due_plan_pings(integer) from public, anon, authenticated;
grant execute on function public.claim_due_plan_pings(integer) to service_role;

-- ---------------------------------------------------------------------
-- 5. The kick (0020) now looks at both piles. Nothing else changed.
-- ---------------------------------------------------------------------
create or replace function private.kick_send_pings()
returns void
language plpgsql
set search_path = ''
as $$
declare
  base   text;
  secret text;
begin
  -- The cheap check, every 5 s: anything due?
  if not exists (select 1 from public.ping_queue where send_after <= now())
     and not exists (select 1 from public.plan_pings where send_after <= now()) then   -- NEW
    return;
  end if;

  select decrypted_secret into base   from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'send_pings_secret';
  if base is null or secret is null then
    raise exception 'send_pings_not_set_up';
  end if;

  perform net.http_post(
    url                  := rtrim(base, '/') || '/functions/v1/send-pings',
    body                 := '{}'::jsonb,
    headers              := jsonb_build_object(
                              'Content-Type', 'application/json',
                              'x-den-secret', secret),
    timeout_milliseconds := 10000
  );
end;
$$;

revoke all on function private.kick_send_pings() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 6. Every night at 4:20 (UTC): delete plans that ended over a week ago,
--    and any ping that never got sent (send-pings was down), since it
--    holds a plan's name.
-- ---------------------------------------------------------------------
select cron.schedule(
  'plans-cleanup',
  '20 4 * * *',
  $$delete from public.plans where ends_at < now() - interval '7 days';
    delete from public.plan_pings where send_after < now() - interval '1 day'$$
);

commit;

-- Checks afterwards (read-only):
--   select jobname, schedule from cron.job;                          → plans-cleanup is there
--   select count(*) from public.plan_pings;                          → 0
