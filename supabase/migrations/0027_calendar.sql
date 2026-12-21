-- =====================================================================
-- den. — 0027_calendar.sql   (Calendar import, task 3, 2026-12-20)
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   drop table public.calendar_events;         -- also drops its trigger + rules
--   drop table public.calendar_sources;
--   drop function private.limit_calendar_size();
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- Importing each person's phone calendar, so roommates see a real
-- "Tomorrow" list and "Free this week" grid. (The app doesn't send
-- anything here yet: that's calendar task 5.)
--
-- Two tables:
--
--   calendar_sources   one row per phone calendar ("Personal", "Classes"),
--                      with how much of it you share:
--                        off     not shared at all
--                        titles  shared with event names
--                        busy    shared as "Busy" only (no names leave the phone)
--                        team    shared, every event tagged Team
--                      ONLY YOU can see this list. Roommates never learn
--                      which calendars you have, or which you keep off.
--
--   calendar_events    one row per shared event. The phone writes the
--                      calendar's half (times, title, kind). Your edits in
--                      den. live in their own columns (title_override,
--                      kind_override), so a re-import never undoes them.
--
-- Why "removed" rows are kept (tombstones):
--   If you remove an event in den., the row stays with removed = true.
--   Otherwise the next import would see the event still on your phone and
--   bring it straight back. Roommates can't see removed rows. When the
--   event is deleted from the real calendar, the next import deletes the
--   row for good. "Hold to reset" deletes every row and starts fresh.
--
-- The rules, and how the database enforces them:
--
--   - You read, add, change and delete only your own rows (both tables).
--   - You add or change rows only while you're in a suite (like the map).
--     Deleting is always allowed, so you can clean up after leaving.
--   - Your CURRENT suitemates can read your events, but not removed ones,
--     and never your calendar list. Other suites and signed-out: nothing.
--     Leaving a suite keeps your rows; your ex-suitemates just stop seeing
--     them (the rule checks the suite live).
--   - Nobody can move a row to someone else (user_id can't be changed).
--   - At most 500 events per person (a trigger, like the shopping list).
--   - "Busy" calendars never send a title: that's the app's job (the
--     title is left empty before it's sent), not something hidden here.
--   - Deleting your account deletes all of it (on delete cascade).
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS
-- (tests 485–525 are new).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. The tables
-- ---------------------------------------------------------------------
create table public.calendar_sources (
  user_id       uuid not null references public.profiles (id) on delete cascade,
  -- The phone's own id for this calendar (not shown to anyone).
  calendar_key  text not null check (char_length(calendar_key) between 1 and 200),
  name          text not null check (char_length(name) <= 80),
  color         text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  mode          text not null default 'off' check (mode in ('off', 'titles', 'busy', 'team')),
  primary key (user_id, calendar_key)
);

create table public.calendar_events (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  calendar_key    text not null check (char_length(calendar_key) between 1 and 200),
  -- The phone's id for this one event (stays the same between imports).
  source_key      text not null check (char_length(source_key) between 1 and 200),
  starts_at       timestamptz not null,
  ends_at         timestamptz not null,
  title           text check (char_length(title) <= 80),          -- empty for "Busy" calendars
  kind            text not null check (kind in ('busy', 'free', 'team')),
  title_override  text check (char_length(title_override) <= 80), -- your rename in den.
  kind_override   text check (kind_override in ('busy', 'free', 'team')),
  removed         boolean not null default false,                -- the tombstone
  unique (user_id, source_key),
  constraint calendar_events_ends_after_start check (ends_at > starts_at)
);

alter table public.calendar_sources enable row level security;
alter table public.calendar_events  enable row level security;

-- ---------------------------------------------------------------------
-- 2. Permissions (layer 1: which columns at all)
--    user_id can be written on insert (it must be you, see the rules),
--    never on update. id comes from the database.
-- ---------------------------------------------------------------------
revoke all on public.calendar_sources from public, anon, authenticated;
grant select, delete                                   on public.calendar_sources to authenticated;
grant insert (user_id, calendar_key, name, color, mode) on public.calendar_sources to authenticated;
grant update (name, color, mode)                       on public.calendar_sources to authenticated;

revoke all on public.calendar_events from public, anon, authenticated;
grant select, delete on public.calendar_events to authenticated;
grant insert (user_id, calendar_key, source_key, starts_at, ends_at, title, kind,
              title_override, kind_override, removed)
  on public.calendar_events to authenticated;
grant update (calendar_key, source_key, starts_at, ends_at, title, kind,
              title_override, kind_override, removed)
  on public.calendar_events to authenticated;

-- ---------------------------------------------------------------------
-- 3. Rules (layer 2: which rows)
-- ---------------------------------------------------------------------

-- Calendar list: me only, for everything.
create policy "calendar_sources: read only my own"
  on public.calendar_sources for select to authenticated
  using (user_id = (select auth.uid()));

create policy "calendar_sources: add only my own, while in a suite"
  on public.calendar_sources for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select private.my_suite_id()) is not null
  );

create policy "calendar_sources: change only my own, while in a suite"
  on public.calendar_sources for update to authenticated
  using      (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (select private.my_suite_id()) is not null
  );

create policy "calendar_sources: delete only my own"
  on public.calendar_sources for delete to authenticated
  using (user_id = (select auth.uid()));

-- Events: me (all of mine, removed too) + my suitemates (not removed).
create policy "calendar_events: read mine, and my suitemates' shown ones"
  on public.calendar_events for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      not removed
      and user_id in (
        select user_id from public.suite_members
         where suite_id = (select private.my_suite_id())
      )
    )
  );

create policy "calendar_events: add only my own, while in a suite"
  on public.calendar_events for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select private.my_suite_id()) is not null
  );

create policy "calendar_events: change only my own, while in a suite"
  on public.calendar_events for update to authenticated
  using      (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (select private.my_suite_id()) is not null
  );

create policy "calendar_events: delete only my own"
  on public.calendar_events for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 4. At most 500 events per person
--    Runs before each new row (one run per row, so 501 in one request
--    is caught too: each run sees the ones before it).
--    security definer: so it can lock the person's profile row (below)
--    without the app needing any extra permission.
-- ---------------------------------------------------------------------
create function private.limit_calendar_size()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_events constant int := 500;
  n int;
begin
  -- Not mine (or I'm the admin): leave it alone. For a normal user the
  -- "add only my own" rule refuses the row right after this.
  if new.user_id is distinct from (select auth.uid()) then
    return new;
  end if;

  -- One add at a time per person, so two imports at the same moment
  -- can't both squeeze in as event 500. Lasts only until the save is done.
  perform 1 from public.profiles where id = new.user_id for no key update;

  select count(*) into n from public.calendar_events where user_id = new.user_id;
  if n >= max_events then
    raise exception 'calendar_full';
  end if;

  return new;
end;
$$;

-- Nobody calls it directly; only the trigger runs it.
revoke all on function private.limit_calendar_size() from public, anon, authenticated;

create trigger calendar_events_limit_size
  before insert on public.calendar_events
  for each row execute function private.limit_calendar_size();

commit;

-- Checks afterwards (read-only):
--
-- a) The rules: 4 per table (SELECT, INSERT, UPDATE, DELETE).
--      select tablename, policyname, cmd from pg_policies
--       where tablename in ('calendar_sources', 'calendar_events') order by 1, 3;
--
-- b) The cap's trigger (should return 1 row):
--      select tgname from pg_trigger where tgname = 'calendar_events_limit_size';
