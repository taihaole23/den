-- =====================================================================
-- den. — 0032_google_calendar.sql
-- Google Calendar on the website, step 1 of 3 (2026-12-25)
--
-- To undo it (disconnects everyone's Google Calendar on the website;
-- calendars and events stay):
--   begin;
--   drop function public.forget_google_access(uuid);
--   drop function public.google_access(uuid);
--   drop function public.save_google_access(uuid, text, text);
--   drop table public.google_calendar_access;
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- On Android, the phone keeps Google's permission to read your calendar.
-- A browser can't: its permission runs out after an hour. So den.'s server
-- keeps the long-lasting permission, and hands the browser a short pass
-- each time. The browser then asks Google itself: the server never sees
-- an event. (Nothing uses this yet: the server function is the next step.)
--
-- One new table:
--
--   google_calendar_access   one row per person who connected on the
--                            website: which Google account, and Google's
--                            permission, encrypted.
--
-- The permission is treated like a password:
--
--   - It's encrypted before it gets here, with a key that is NOT in the
--     database. A copy of the database (a backup, say) can't use it.
--   - Nobody can read this table: not signed-out people, not roommates,
--     not even the person it belongs to. den.'s server gets in only
--     through the three functions below, and only the server can call them.
--
-- The other rules:
--   - You must be in a suite to connect (like every calendar row).
--   - Connecting again replaces the old one.
--   - Deleting your account deletes it.
--
-- Changes nothing in the existing tables or their rows.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then run the NEW supabase/tests/rls_check.sql: every line must say PASS
-- (tests 686–708 are new).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. The table, locked: row security on with no rules, no permissions
-- ---------------------------------------------------------------------
create table public.google_calendar_access (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  email       text not null check (char_length(email) between 3 and 320),
  sealed      text not null check (char_length(sealed) between 1 and 4000), -- encrypted
  created_at  timestamptz not null default now()
);

alter table public.google_calendar_access enable row level security;
revoke all on public.google_calendar_access from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. Three functions, for the server only
--    security definer: they run with the admin's rights, which is how
--    they can reach the locked table.
-- ---------------------------------------------------------------------

-- Connect (or connect again). Answers 'ok' or 'no_suite'.
create function public.save_google_access(owner uuid, new_email text, new_sealed text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Checked here because when the table refuses a row, Postgres puts the
  -- whole row in its error message, and those end up in logs.
  if (char_length(new_email) between 3 and 320 and char_length(new_sealed) between 1 and 4000) is not true then
    raise exception 'bad_access';
  end if;

  if not exists (select 1 from public.suite_members where user_id = owner) then
    return 'no_suite';
  end if;

  insert into public.google_calendar_access (user_id, email, sealed)
  values (owner, new_email, new_sealed)
  on conflict (user_id) do update
    set email = excluded.email, sealed = excluded.sealed, created_at = now();
  return 'ok';
end;
$$;

-- What's saved for one person. No row = not connected.
create function public.google_access(owner uuid)
returns table (email text, sealed text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.email, a.sealed from public.google_calendar_access a where a.user_id = owner;
$$;

-- Disconnect. Hands back what was saved, so the server can also tell Google.
create function public.forget_google_access(owner uuid)
returns table (sealed text)
language sql
security definer
set search_path = ''
as $$
  delete from public.google_calendar_access a where a.user_id = owner returning a.sealed;
$$;

-- They believe whatever `owner` they're given, so the app must never be
-- able to call them.
revoke all on function public.save_google_access(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.google_access(uuid)                  from public, anon, authenticated, service_role;
revoke all on function public.forget_google_access(uuid)           from public, anon, authenticated, service_role;
grant execute on function public.save_google_access(uuid, text, text) to service_role;
grant execute on function public.google_access(uuid)                  to service_role;
grant execute on function public.forget_google_access(uuid)           to service_role;

commit;

-- Checks afterwards (read-only):
--
-- a) Row security is on, with no rules (should return: true, 0).
--      select relrowsecurity,
--             (select count(*) from pg_policies where tablename = 'google_calendar_access')
--        from pg_class where oid = 'public.google_calendar_access'::regclass;
--
-- b) Nobody has permissions on the table (should return 0 rows).
--      select grantee, privilege_type from information_schema.role_table_grants
--       where table_name = 'google_calendar_access'
--         and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role');
