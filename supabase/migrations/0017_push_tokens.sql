-- =====================================================================
-- den. — 0017_push_tokens.sql   (Push notifications, step B1, 2026-12-09)
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   drop function public.save_push_token(text);
--   drop function public.forget_push_token(text);
--   drop function public.forget_all_my_push_tokens();
--   drop table public.push_tokens;
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- A push token is the address a phone gets notifications at
-- ("ExponentPushToken[…]"). To ping a roommate, the server needs to know
-- which tokens belong to whom. This step only STORES them; nothing sends
-- pings yet (that's step B3).
--
-- 1. public.push_tokens: one row per phone.
--    - token is the key, so one phone = one row, whoever owns it now.
--    - user_id: whose phone it is. Deleting the account deletes its rows
--      (on delete cascade), so no stray tokens are left behind.
--    - updated_at: the last time that phone said "still me" (the app
--      saves its token every time it opens). Lets the sender clean up
--      phones that haven't been seen in months, later.
--    - NO grants at all: the app can't read or write this table
--      directly, not even its own rows. A token is like a mailing
--      address: nobody else needs to see it, and seeing your own is
--      useless. The Supabase dashboard (Table Editor) can still show it.
--
-- 2. The only ways in, all three for signed-in people only:
--    - save_push_token(token): "this phone is mine now".
--        * Refuses anything that doesn't look like an Expo token
--          (bad_token), so the table can't be used to store junk.
--        * If the token belonged to another account (a shared or
--          handed-down phone), it moves to you. That's on purpose: the
--          phone now shows YOUR suite, so it should get your pings.
--        * At most 10 phones per person: saving an 11th forgets your
--          oldest one. Plenty for real life; nobody can fill the table.
--    - forget_push_token(token): "stop pinging this phone" (normal sign
--      out). Only deletes it if it's yours.
--    - forget_all_my_push_tokens(): "stop pinging all my phones" (sign
--      out everywhere). Must run BEFORE the sign-out, while this phone is
--      still signed in: the other phones can't do it once they notice
--      they're signed out, because they no longer have a session.
--
-- New error word: bad_token. (not_signed_in already exists, 0001.)
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS
-- (tests 211–230 are new).
-- Run this BEFORE opening the new app version: it saves tokens on launch
-- (it fails quietly without this, but Sign out would say "That didn't
-- work" because forget_push_token wouldn't exist yet).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. The table
-- ---------------------------------------------------------------------
create table public.push_tokens (
  token      text primary key
             constraint push_token_looks_right
             check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{1,100}\]$'),
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- "All of Alice's phones" is asked a lot (sign out everywhere, sending).
create index push_tokens_user_id_idx on public.push_tokens (user_id);

-- RLS on with no policies, and no grants = nobody but the database itself.
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. The three ways in
--    security definer: they run with the database's own rights, because
--    nobody is allowed to touch the table directly. Each one only ever
--    acts on the signed-in person (auth.uid()).
-- ---------------------------------------------------------------------
create function public.save_push_token(new_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if new_token is null
     or new_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{1,100}\]$' then
    raise exception 'bad_token';
  end if;

  -- New phone → new row. Known phone → it's mine now, and "seen just now".
  insert into public.push_tokens (token, user_id)
  values (new_token, me)
  on conflict (token) do update
    set user_id = excluded.user_id,
        updated_at = now();

  -- Keep my 10 most recently seen phones, forget the rest.
  delete from public.push_tokens
   where user_id = me
     and token not in (
       select token from public.push_tokens
        where user_id = me
        order by updated_at desc
        limit 10
     );
end;
$$;

create function public.forget_push_token(old_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  -- Only if it's mine. Not finding it is fine: it's forgotten either way.
  delete from public.push_tokens where token = old_token and user_id = me;
end;
$$;

create function public.forget_all_my_push_tokens()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  delete from public.push_tokens where user_id = me;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Who may run what: signed-in people only, never anon.
-- ---------------------------------------------------------------------
revoke all on function public.save_push_token(text)        from public, anon;
revoke all on function public.forget_push_token(text)      from public, anon;
revoke all on function public.forget_all_my_push_tokens()  from public, anon;
grant execute on function public.save_push_token(text)       to authenticated;
grant execute on function public.forget_push_token(text)     to authenticated;
grant execute on function public.forget_all_my_push_tokens() to authenticated;

commit;
