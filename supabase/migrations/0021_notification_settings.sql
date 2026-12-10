-- =====================================================================
-- den. — 0021_notification_settings.sql   (Push notifications, step B4, 2026-12-10)
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   -- 1. Put the sender back the way 0019 made it: paste 0019's whole
--   --    "create function public.claim_due_pings" block here, with
--   --    "create" changed to "create or replace". (Same name and shape, so
--   --    its grants stay as they are.)
--   drop trigger suite_members_forget_mutes on public.suite_members;
--   drop function private.forget_mutes_on_leave();
--   drop table public.ping_mutes;
--   drop table public.notification_prefs;
--   drop function private.in_quiet_hours(timestamptz, text, time, time, smallint[]);
--   drop function private.is_time_zone(text);
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- Settings → Notifications: each person decides which pings reach them.
-- Until now the sender pinged everyone in the suite (except the person
-- who changed, and anyone currently Sleeping). This adds:
--
-- 1. public.notification_prefs: MY switches, one row per person.
--    - NO ROW = ALL DEFAULTS. Nobody has a row until they change
--      something, so everyone who never opens the page keeps getting
--      pings exactly as before. The sender reads a missing row as the
--      defaults below (coalesce).
--    - pings_on            master "Status pings"            default on
--    - ping_home … ping_hang  one per status                 default on
--    - sleep_time          no pings while MY status is a
--                          current Sleeping                 default on
--    - quiet_on            quiet hours                      default off
--    - quiet_from / quiet_until   11:00 pm – 8:00 am
--    - quiet_nights        which nights: 0 = Sunday … 6 = Saturday (the
--                          same numbers as JavaScript's getDay() and
--                          Postgres's "dow"), default every night. A
--                          night is the day it STARTS on: Tue 11 pm →
--                          Wed 8 am counts as Tuesday.
--    - time_zone           my phone's time zone (IANA name, e.g.
--                          "America/Toronto"), from expo-localization.
--                          Quiet hours are read in MY zone, not the
--                          server's (UTC). Refreshed when the app opens.
--    Only I can read or write my row: a roommate can't even tell whether
--    I have one.
--
-- 2. public.ping_mutes: "don't ping me about X". One row per pair.
--    - Only the person who muted can ever see the row. The muted person
--      can't read it, can't find it by guessing, can't delete it, and
--      can't make one in the muter's name. It's not shared with Realtime.
--      Pings are the only thing it changes, and the muted person never
--      sees anyone else's pings. So they can't tell.
--    - You can only mute someone in your suite (and not yourself).
--    - Leaving a suite (or being removed) deletes every mute you made
--      and every mute of you: they only mean something between suitemates.
--
-- 3. private.in_quiet_hours(at, zone, from, until, nights): "is `at`
--    inside these quiet hours, in this time zone?" Works out the local
--    time + weekday in that zone, then:
--    - from < until (e.g. 1 pm – 5 pm): quiet if from ≤ time < until, on
--      a picked day.
--    - from > until (wraps past midnight, e.g. 11 pm – 8 am): quiet if
--      time ≥ from on a picked night, OR time < until and YESTERDAY was
--      a picked night (the night started then).
--    - The end is not included: at exactly 8:00 am pings flow again.
--    - Unknown zone / no zone: never quiet (safer to ping than to go
--      silent for a reason nobody can see).
--
-- 4. claim_due_pings (from 0019), same name, same inputs, same outputs,
--    so the send-pings Edge Function needs NO change and NO redeploy.
--    Only "who gets it" grows. A suitemate gets the ping only if ALL:
--      - not the person who changed (as before), has a phone saved
--      - master "Status pings" on
--      - that status's own switch on
--      - hasn't muted the person who changed
--      - NOT (Sleep time on AND their own status is a Sleeping that
--        hasn't run out)              ← was always-on before, now a setting
--      - NOT (quiet hours on AND it's inside them in THEIR time zone)
--    Skipped people are simply left out. Nothing is saved for later:
--    "skipped, not delayed".
--    Still `security definer` and still callable by service_role only
--    (the grants are re-stated below, just in case).
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS
-- (tests 318–406 are new). Run this BEFORE opening the new app version:
-- the Notifications page reads and writes these tables.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Helpers
-- ---------------------------------------------------------------------

-- "Does Postgres know this time zone?" Used by the table's check rule, so
-- junk like "Mars/Olympus" is refused when saved. (Marked immutable so it
-- may sit in a check rule; it only ever looks at a fixed date.)
create function private.is_time_zone(tz text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  perform '2000-01-01 00:00:00+00'::timestamptz at time zone tz;
  return true;
exception when others then
  return false;
end;
$$;

create function private.in_quiet_hours(
  at_time     timestamptz,
  tz          text,
  from_time   time,
  until_time  time,
  nights      smallint[]
)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  local_at   timestamp;
  local_time time;
  today      smallint;
  yesterday  smallint;
begin
  if at_time is null or tz is null or from_time is null or until_time is null
     or nights is null or from_time = until_time then
    return false;
  end if;

  local_at   := at_time at time zone tz;               -- what THEIR wall clock says
  local_time := local_at::time;
  today      := extract(dow from local_at)::smallint;  -- 0 = Sunday
  yesterday  := ((today + 6) % 7)::smallint;

  if from_time < until_time then                       -- same day, e.g. 1 pm – 5 pm
    return local_time >= from_time and local_time < until_time and today = any (nights);
  end if;

  -- Wraps past midnight, e.g. 11 pm – 8 am.
  return (local_time >= from_time and today = any (nights))       -- the evening part
      or (local_time < until_time and yesterday = any (nights));  -- the morning after
exception when others then
  return false;  -- a zone Postgres doesn't know: never quiet
end;
$$;

revoke all on function private.is_time_zone(text) from public, anon, authenticated;
-- The table's check rule runs as whoever is saving, so they must be able
-- to call it. Harmless: it only answers "is this a real zone name?".
grant execute on function private.is_time_zone(text) to authenticated;
revoke all on function private.in_quiet_hours(timestamptz, text, time, time, smallint[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. My switches
-- ---------------------------------------------------------------------
create table public.notification_prefs (
  user_id       uuid primary key references public.profiles (id) on delete cascade,
  pings_on      boolean not null default true,
  ping_home     boolean not null default true,
  ping_sleeping boolean not null default true,
  ping_studying boolean not null default true,
  ping_guests   boolean not null default true,
  ping_out      boolean not null default true,
  ping_hang     boolean not null default true,
  sleep_time    boolean not null default true,
  quiet_on      boolean not null default false,
  quiet_from    time not null default '23:00',
  quiet_until   time not null default '08:00',
  quiet_nights  smallint[] not null default '{0,1,2,3,4,5,6}',
  time_zone     text
                constraint notification_prefs_time_zone_known
                check (time_zone is null or (char_length(time_zone) <= 64 and private.is_time_zone(time_zone))),
  constraint notification_prefs_quiet_has_length check (quiet_from <> quiet_until),
  constraint notification_prefs_nights_are_days check (
    quiet_nights <@ '{0,1,2,3,4,5,6}'::smallint[]
    and array_position(quiet_nights, null) is null
    and cardinality(quiet_nights) <= 7
  )
);

alter table public.notification_prefs enable row level security;

-- Layer 1, columns: read all of my row, write every switch. Nobody may
-- change whose row it is (no update on user_id), and nobody deletes rows
-- (no delete: switching things back on is just an update).
revoke all on public.notification_prefs from public, anon, authenticated, service_role;
grant select on public.notification_prefs to authenticated;
grant insert (user_id, pings_on, ping_home, ping_sleeping, ping_studying, ping_guests, ping_out, ping_hang,
              sleep_time, quiet_on, quiet_from, quiet_until, quiet_nights, time_zone)
  on public.notification_prefs to authenticated;
grant update (pings_on, ping_home, ping_sleeping, ping_studying, ping_guests, ping_out, ping_hang,
              sleep_time, quiet_on, quiet_from, quiet_until, quiet_nights, time_zone)
  on public.notification_prefs to authenticated;

-- Layer 2, rows: only mine.
create policy "notification_prefs: read only my own"
  on public.notification_prefs for select to authenticated
  using (user_id = (select auth.uid()));

create policy "notification_prefs: create only my own"
  on public.notification_prefs for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "notification_prefs: change only my own"
  on public.notification_prefs for update to authenticated
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 3. Mutes
-- ---------------------------------------------------------------------
create table public.ping_mutes (
  user_id    uuid not null references public.profiles (id) on delete cascade,  -- who muted
  muted_id   uuid not null references public.profiles (id) on delete cascade,  -- who they muted
  created_at timestamptz not null default now(),
  primary key (user_id, muted_id),
  constraint ping_mutes_not_myself check (user_id <> muted_id)
);

-- "Everyone who muted X" (the sender asks this) and the leave clean-up.
create index ping_mutes_muted_id_idx on public.ping_mutes (muted_id);

alter table public.ping_mutes enable row level security;

revoke all on public.ping_mutes from public, anon, authenticated, service_role;
grant select                    on public.ping_mutes to authenticated;
grant insert (user_id, muted_id) on public.ping_mutes to authenticated;
grant delete                    on public.ping_mutes to authenticated;
-- No update: unmute = delete, mute = insert.

-- Every rule looks ONLY at user_id = me: rows where I'm the muted one
-- don't exist as far as I can tell.
create policy "ping_mutes: read only the mutes I made"
  on public.ping_mutes for select to authenticated
  using (user_id = (select auth.uid()));

create policy "ping_mutes: mute only my suitemates"
  on public.ping_mutes for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and muted_id <> (select auth.uid())
    and muted_id in (
      select m.user_id from public.suite_members m
       where m.suite_id = (select private.my_suite_id())
    )
  );

create policy "ping_mutes: unmute only my own mutes"
  on public.ping_mutes for delete to authenticated
  using (user_id = (select auth.uid()));

-- Leaving a suite (or being removed) forgets mutes both ways.
-- security definer: it deletes the OTHER people's mutes of the leaver,
-- which nobody but the muter could otherwise touch.
create function private.forget_mutes_on_leave()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.ping_mutes
   where user_id = old.user_id or muted_id = old.user_id;
  return null;
end;
$$;

revoke all on function private.forget_mutes_on_leave() from public, anon, authenticated;

create trigger suite_members_forget_mutes
  after delete on public.suite_members
  for each row execute function private.forget_mutes_on_leave();

-- ---------------------------------------------------------------------
-- 4. The sender, with everyone's settings
--    Identical to 0019 except the recipients list (marked NEW).
-- ---------------------------------------------------------------------
create or replace function public.claim_due_pings(max_rows integer default 50)
returns table (
  user_id     uuid,     -- whose ping (the person who changed)
  name        text,     -- their name, for "Jordan's asleep."
  status      text,     -- the status to announce
  skip_reason text,     -- null = send it; 'no_suite' / 'ran_out' / 'stale' = don't
  tokens      text[]    -- phones to send it to (empty when skipped)
)
language sql
security definer
set search_path = ''
as $$
  with due as (
    -- Read status/ends_at HERE, from the locked row: that's the newest
    -- version even if a status change landed a moment before the lock.
    select q.user_id, q.status, q.ends_at, q.send_after
      from public.ping_queue q
     where q.send_after <= now()
     order by q.send_after
     limit least(greatest(coalesce(claim_due_pings.max_rows, 50), 1), 200)
     for update skip locked
  ),
  checked as (
    select d.user_id, d.status, d.ends_at, p.name, m.suite_id,
           case
             when m.suite_id is null then 'no_suite'
             when d.ends_at is not null and d.ends_at <= now() then 'ran_out'
             when d.send_after < now() - interval '5 minutes' then 'stale'
           end as skip_reason
      from due d
      join public.profiles p on p.id = d.user_id
      left join public.suite_members m on m.user_id = d.user_id
  ),
  claimed as (
    update public.ping_queue q
       set send_after   = null,
           sent_status  = case when c.skip_reason is null then c.status end,
           sent_ends_at = case when c.skip_reason is null then c.ends_at end,
           updated_at   = now()
      from checked c
     where q.user_id = c.user_id
    returning q.user_id
  )
  select c.user_id, c.name, c.status, c.skip_reason,
         case when c.skip_reason is not null then '{}'::text[]
         else coalesce((
           select array_agg(t.token order by t.token)
             from public.suite_members r
             join public.push_tokens t on t.user_id = r.user_id
             left join public.notification_prefs np on np.user_id = r.user_id   -- NEW: no row = defaults
            where r.suite_id = c.suite_id
              and r.user_id <> c.user_id                -- never the person who changed
              -- NEW: master switch
              and coalesce(np.pings_on, true)
              -- NEW: this status's own switch
              and coalesce(case c.status
                             when 'home'     then np.ping_home
                             when 'sleeping' then np.ping_sleeping
                             when 'studying' then np.ping_studying
                             when 'guests'   then np.ping_guests
                             when 'out'      then np.ping_out
                             when 'hang'     then np.ping_hang
                           end, true)
              -- NEW: muted the person who changed
              and not exists (
                select 1 from public.ping_mutes mu
                 where mu.user_id = r.user_id
                   and mu.muted_id = c.user_id
              )
              -- "Sleep time" (was always on; NEW: now a setting, default on)
              and not (
                coalesce(np.sleep_time, true)
                and exists (
                  select 1 from public.statuses s
                   where s.user_id = r.user_id
                     and s.status = 'sleeping'
                     and (s.ends_at is null or s.ends_at > now())
                )
              )
              -- NEW: quiet hours, in THEIR time zone
              and not (
                coalesce(np.quiet_on, false)
                and private.in_quiet_hours(now(), np.time_zone, np.quiet_from, np.quiet_until, np.quiet_nights)
              )
         ), '{}'::text[])
         end
    from checked c
    join claimed k on k.user_id = c.user_id;
$$;

-- Still the sender's alone. (create or replace keeps 0019's grants; said
-- again so this file is right on its own.)
revoke all on function public.claim_due_pings(integer) from public, anon, authenticated;
grant execute on function public.claim_due_pings(integer) to service_role;

commit;

-- Checks afterwards (read-only):
--
-- a) Two new tables, RLS on, neither shared with Realtime:
--      select tablename, rowsecurity from pg_tables where tablename in ('notification_prefs', 'ping_mutes');
--      select tablename from pg_publication_tables where pubname = 'supabase_realtime';
--
-- b) The rules: notification_prefs SELECT / INSERT / UPDATE, ping_mutes SELECT / INSERT / DELETE.
--      select tablename, policyname, cmd from pg_policies where tablename in ('notification_prefs', 'ping_mutes');
