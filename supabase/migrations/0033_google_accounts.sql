-- =====================================================================
-- den. — 0033_google_accounts.sql
-- Google Calendar: more than one account (2026-12-25)
--
-- To undo it (disconnects everyone's Google Calendar on the website; calendars and events stay):
--   begin;
--   drop function public.forget_google_access(uuid, text);
--   drop function public.google_access(uuid, text);
--   drop function public.save_google_access(uuid, text, text);
--   drop table public.google_calendar_access;
--   alter table public.calendar_sources drop column account;
--   commit;
--   …and then run 0032 again.
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- You can have a school and a personal Google account, each with its own list of calendars in den.
-- Until now den. assumed one account per person.
--
--   calendar_sources.account     new: which Google account a calendar came from (its email).
--                                Empty for the phone's own calendars and pasted links. Only you
--                                can see it, like the rest of your calendar list.
--   google_calendar_access       one row per person AND account (was: one per person), at most 5.
--   the three server functions   now say which account they mean.
--
-- Changes no existing calendar, event or setting. Google calendars already in the list get their
-- account filled in the next time the phone checks Google.
--
-- Run this BEFORE the new app or website goes out: they ask for the new column.
-- After it, deploy the google-calendar function again.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run. (Needs 0032 first.)
-- Then run the NEW supabase/tests/rls_check.sql: every line must say PASS (tests 686–716).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Which account a calendar came from
-- ---------------------------------------------------------------------
alter table public.calendar_sources
  add column account text check (char_length(account) between 3 and 320);
grant insert (account), update (account) on public.calendar_sources to authenticated;

-- ---------------------------------------------------------------------
-- 2. One saved permission per account
-- ---------------------------------------------------------------------
alter table public.google_calendar_access drop constraint google_calendar_access_pkey;
alter table public.google_calendar_access add primary key (user_id, email);

-- ---------------------------------------------------------------------
-- 3. The server's functions, now per account. Emails are kept in lower case.
-- ---------------------------------------------------------------------

-- Connect (or connect again). Answers 'ok', 'no_suite' or 'full'.
create or replace function public.save_google_access(owner uuid, new_email text, new_sealed text)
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

  if (select count(*) from public.google_calendar_access a
       where a.user_id = owner and a.email <> lower(new_email)) >= 5 then
    return 'full';
  end if;

  insert into public.google_calendar_access (user_id, email, sealed)
  values (owner, lower(new_email), new_sealed)
  on conflict (user_id, email) do update
    set sealed = excluded.sealed, created_at = now();
  return 'ok';
end;
$$;

drop function public.google_access(uuid);
drop function public.forget_google_access(uuid);

-- What's saved for one account. No row = not connected.
create function public.google_access(owner uuid, for_email text)
returns table (sealed text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.sealed from public.google_calendar_access a
   where a.user_id = owner and a.email = lower(for_email);
$$;

-- Disconnect one account, or all of them (for_email = null). Hands back what was saved, so the
-- server can also tell Google.
create function public.forget_google_access(owner uuid, for_email text)
returns table (sealed text)
language sql
security definer
set search_path = ''
as $$
  delete from public.google_calendar_access a
   where a.user_id = owner and (for_email is null or a.email = lower(for_email))
  returning a.sealed;
$$;

-- They believe whatever `owner` they're given, so the app must never be
-- able to call them. (save_google_access keeps the permissions 0032 gave it.)
revoke all on function public.google_access(uuid, text)        from public, anon, authenticated, service_role;
revoke all on function public.forget_google_access(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.google_access(uuid, text)        to service_role;
grant execute on function public.forget_google_access(uuid, text) to service_role;

commit;
