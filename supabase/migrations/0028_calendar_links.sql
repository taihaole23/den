-- =====================================================================
-- den. — 0028_calendar_links.sql   (Calendar by link, step 2, 2026-12-22)
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   drop function public.calendar_links_to_read(uuid);
--   drop function public.add_calendar_link(uuid, text, text, text, text);
--   drop table public.calendar_links;
--   commit;
--
-- That deletes every saved link. Calendars and events stay, but linked
-- ones stop updating until the person removes them and adds them again.
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- iPhone roommates use den. as a website, which can't read the phone's
-- calendar. Instead they paste a calendar link once. den.'s server opens
-- that link later to check for changes, so it has to be saved somewhere.
-- (Nothing uses this yet: the server function is the next step.)
--
-- One new table:
--
--   calendar_links     one row per pasted link. It belongs to a row in
--                      calendar_sources, which holds the name, the colour
--                      and how it's shared, same as a phone calendar.
--
-- A link can open someone's whole calendar, so it's treated like a password:
--
--   - Nobody can read this table: not signed-out people, not roommates, and
--     not even the person who pasted the link.
--   - den.'s server can't touch the table directly either. It gets in only
--     through the two functions below, and only the server can call them.
--   - No link ever appears in an error message (those end up in logs), so
--     add_calendar_link checks it before the table's own rules would.
--
-- The other rules:
--
--   - At most 10 links per person, and not the same link twice.
--   - You must be in a suite to add one (like every calendar row).
--   - A new calendar starts as "Not shared".
--   - Deleting the calendar, or your account, deletes the link with it.
--
-- Changes nothing in the existing tables or their rows.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then run the NEW supabase/tests/rls_check.sql: every line must say PASS
-- (tests 523–553 are new).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. The table
-- ---------------------------------------------------------------------
create table public.calendar_links (
  user_id       uuid not null,
  -- "link:" + a random id. Phone calendars never start with "link:".
  calendar_key  text not null check (calendar_key like 'link:%'),
  url           text not null check (char_length(url) between 1 and 2000),
  created_at    timestamptz not null default now(),
  primary key (user_id, calendar_key),
  -- No calendar, no link: deleting the calendar deletes this row too.
  foreign key (user_id, calendar_key)
    references public.calendar_sources (user_id, calendar_key) on delete cascade
);

-- Not the same link twice. It compares fingerprints (md5) of the links,
-- because a 2,000-character link is long for an index.
create unique index calendar_links_no_repeats
  on public.calendar_links (user_id, md5(url));

-- ---------------------------------------------------------------------
-- 2. Locked: row security on with no rules, and no permissions at all
-- ---------------------------------------------------------------------
alter table public.calendar_links enable row level security;
revoke all on public.calendar_links from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. Adding a link (server only)
--    Saves the calendar (Not shared) and its link together, or neither.
--    Answers 'ok', 'no_suite', 'duplicate' or 'full'.
--    security definer: runs with the admin's rights, which is how it can
--    reach the locked table.
-- ---------------------------------------------------------------------
create function public.add_calendar_link(
  owner uuid, new_key text, new_name text, new_color text, new_url text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  max_links constant int := 10;
  n int;
begin
  -- Checked here because when the table refuses a row, Postgres puts the
  -- whole row, link included, in its error message.
  if (new_key like 'link:%' and char_length(new_url) between 1 and 2000) is not true then
    raise exception 'bad_link';
  end if;

  -- One add at a time per person (the same lock as limit_calendar_size), so
  -- two adds at the same moment can't both squeeze in as link 10.
  perform 1 from public.profiles where id = owner for no key update;

  if not exists (select 1 from public.suite_members where user_id = owner) then
    return 'no_suite';
  end if;

  -- Before "full", so re-adding a saved link says what's really wrong.
  if exists (select 1 from public.calendar_links
              where user_id = owner and md5(url) = md5(new_url)) then
    return 'duplicate';
  end if;

  select count(*) into n from public.calendar_links where user_id = owner;
  if n >= max_links then
    return 'full';
  end if;

  insert into public.calendar_sources (user_id, calendar_key, name, color, mode)
  values (owner, new_key, new_name, new_color, 'off');
  insert into public.calendar_links (user_id, calendar_key, url)
  values (owner, new_key, new_url);

  return 'ok';
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Which links to open for one person (server only)
--    Leaves out calendars set to "Not shared": no reason to open those.
-- ---------------------------------------------------------------------
create function public.calendar_links_to_read(owner uuid)
returns table (calendar_key text, url text)
language sql
stable
security definer
set search_path = ''
as $$
  select l.calendar_key, l.url
    from public.calendar_links l
    join public.calendar_sources s
      on s.user_id = l.user_id and s.calendar_key = l.calendar_key
   where l.user_id = owner
     and s.mode <> 'off'
   order by l.created_at, l.calendar_key;
$$;

-- Only the server (service_role) may call them. They believe whatever
-- `owner` they're given, so the app must never be able to.
revoke all on function public.add_calendar_link(uuid, text, text, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.calendar_links_to_read(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.add_calendar_link(uuid, text, text, text, text) to service_role;
grant execute on function public.calendar_links_to_read(uuid)                     to service_role;

commit;

-- Checks afterwards (read-only):
--
-- a) Row security is on, with no rules (should return: true, 0).
--      select relrowsecurity,
--             (select count(*) from pg_policies where tablename = 'calendar_links')
--        from pg_class where oid = 'public.calendar_links'::regclass;
--
-- b) Nobody has permissions on the table (should return 0 rows).
--      select grantee, privilege_type from information_schema.role_table_grants
--       where table_name = 'calendar_links'
--         and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role');
