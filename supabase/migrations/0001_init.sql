-- =====================================================================
-- den. — 0001_init.sql
-- The whole starting database: tables, rules, helpers, permissions.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste all → Run.
-- It's wrapped in begin/commit, so it either ALL works or NOTHING changes.
--
-- Two layers of security (see docs/backend-plan.md, section 3):
--   1. GRANT  = may signed-in users touch this table/column at all?
--   2. POLICY = ...and which ROWS? (Row Level Security)
-- Both must say yes. We grant nothing to `anon` (not signed in).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 0. A private schema for helpers. The API can't see this schema,
--    so the app can't call these functions directly.
-- ---------------------------------------------------------------------
create schema if not exists private;

-- ---------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------

-- One row per person. Same id as their login.
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 30),
  color       text not null check (color in ('lavender','mint','pink','grey','peach','butter','sky')),
  created_at  timestamptz not null default now()
);

-- One row per suite. `code` is made by create_suite(), never by the app.
create table public.suites (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  code        text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Who belongs to which suite. user_id is UNIQUE = one suite per person.
create table public.suite_members (
  suite_id    uuid not null references public.suites (id) on delete cascade,
  user_id     uuid not null unique references public.profiles (id) on delete cascade,
  role        text not null default 'member' check (role in ('owner','member')),
  joined_at   timestamptz not null default now(),
  primary key (suite_id, user_id)
);

-- At most one owner per suite (a "partial unique index").
create unique index suite_members_one_owner
  on public.suite_members (suite_id) where role = 'owner';

-- Each person's CURRENT status. One row each, overwritten on change.
create table public.statuses (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  status      text not null check (status in ('home','sleeping','studying','guests','out','hang')),
  ends_at     timestamptz,
  note        text check (char_length(note) <= 60),
  updated_at  timestamptz not null default now()
);

-- The shared shopping list. Every item belongs to exactly one suite.
create table public.shopping_items (
  id          uuid primary key default gen_random_uuid(),
  suite_id    uuid not null references public.suites (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  added_by    uuid default auth.uid() references public.profiles (id) on delete set null,
  done        boolean not null default false,
  done_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index shopping_items_suite_id_idx on public.shopping_items (suite_id);

-- Belt and braces: RLS is auto-on for new tables in this project,
-- but we say it explicitly so this file works anywhere.
alter table public.profiles       enable row level security;
alter table public.suites         enable row level security;
alter table public.suite_members  enable row level security;
alter table public.statuses       enable row level security;
alter table public.shopping_items enable row level security;

-- ---------------------------------------------------------------------
-- 2. HELPERS (private)
-- ---------------------------------------------------------------------

-- "Which suite am I in?" Returns null if none.
-- security definer: runs with the owner's rights so it can read
-- suite_members without that table's own policy calling it in a loop.
-- It only ever answers about auth.uid() (the signed-in person).
create function private.my_suite_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select suite_id from public.suite_members where user_id = (select auth.uid());
$$;

-- Makes a random 6-character invite code from 32 easy-to-read symbols
-- (no 0/O, no 1/I). Uses pgcrypto's secure random bytes, which Supabase
-- installs in the `extensions` schema. 256 / 32 = 8 exactly, so every
-- symbol is equally likely.
create function private.generate_suite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(6);
  result text := '';
begin
  for i in 0..5 loop
    result := result || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
  end loop;
  return result;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. TRIGGERS (code that runs automatically when rows change)
-- ---------------------------------------------------------------------

-- statuses.updated_at always = the moment it was last saved.
-- The app can't fake it (it has no permission to write that column).
create function private.touch_status_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger statuses_touch_updated_at
  before update on public.statuses
  for each row execute function private.touch_status_updated_at();

-- When someone leaves a suite (or their account is deleted):
--   - if they were the owner, the longest-standing member becomes owner
--   - if nobody is left, the suite (and its list) is deleted
create function private.handle_member_left()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'owner' then
    update public.suite_members
       set role = 'owner'
     where suite_id = old.suite_id
       and user_id = (
         select user_id from public.suite_members
          where suite_id = old.suite_id
          order by joined_at, user_id
          limit 1
       );
  end if;

  if not exists (select 1 from public.suite_members where suite_id = old.suite_id) then
    delete from public.suites where id = old.suite_id;
  end if;

  return null;
end;
$$;

create trigger suite_members_after_delete
  after delete on public.suite_members
  for each row execute function private.handle_member_left();

-- ---------------------------------------------------------------------
-- 4. THE TWO DOORS INTO A SUITE (functions the app calls by name)
--    Errors use short codes the app can turn into friendly copy:
--    not_signed_in, no_profile, already_in_suite, bad_code, suite_full
-- ---------------------------------------------------------------------

create function public.create_suite(suite_name text)
returns public.suites
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  new_suite public.suites;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from public.profiles where id = me) then
    raise exception 'no_profile';
  end if;
  if exists (select 1 from public.suite_members where user_id = me) then
    raise exception 'already_in_suite';
  end if;

  -- Try codes until one isn't taken (almost always the first try).
  loop
    begin
      insert into public.suites (name, code, created_by)
      values (btrim(suite_name), private.generate_suite_code(), me)
      returning * into new_suite;
      exit;
    exception when unique_violation then
      -- code clash: loop and try another
    end;
  end loop;

  insert into public.suite_members (suite_id, user_id, role)
  values (new_suite.id, me, 'owner');

  return new_suite;
end;
$$;

create function public.join_suite(invite_code text)
returns public.suites
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  target public.suites;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from public.profiles where id = me) then
    raise exception 'no_profile';
  end if;
  if exists (select 1 from public.suite_members where user_id = me) then
    raise exception 'already_in_suite';
  end if;

  -- "for update" locks the suite row, so two people joining at the
  -- same instant can't both squeeze in as person #9.
  select * into target
    from public.suites
   where code = upper(btrim(invite_code))
   for update;

  if not found then raise exception 'bad_code'; end if;

  if (select count(*) from public.suite_members where suite_id = target.id) >= 8 then
    raise exception 'suite_full';
  end if;

  insert into public.suite_members (suite_id, user_id, role)
  values (target.id, me, 'member');

  return target;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. FUNCTION PERMISSIONS
--    Postgres lets everyone run new functions by default. Undo that,
--    then allow only what's needed.
-- ---------------------------------------------------------------------
revoke all on function private.my_suite_id()              from public, anon;
revoke all on function private.generate_suite_code()      from public, anon, authenticated;
revoke all on function private.touch_status_updated_at()  from public, anon, authenticated;
revoke all on function private.handle_member_left()       from public, anon, authenticated;
revoke all on function public.create_suite(text)          from public, anon;
revoke all on function public.join_suite(text)            from public, anon;

-- Policies run as the signed-in user, so they need to be able to call this one.
grant usage   on schema private                  to authenticated;
grant execute on function private.my_suite_id()  to authenticated;

grant execute on function public.create_suite(text) to authenticated;
grant execute on function public.join_suite(text)   to authenticated;

-- ---------------------------------------------------------------------
-- 6. TABLE GRANTS (layer 1: which tables/columns at all)
--    Only `authenticated`. Nothing for `anon`.
-- ---------------------------------------------------------------------
-- Start from zero, whatever the project's default privileges are.
-- Revoking on a table also wipes any column-level grants, so this must
-- come BEFORE the grants below. After this, the grants are the only permissions.
revoke all on public.profiles       from public, anon, authenticated;
revoke all on public.suites         from public, anon, authenticated;
revoke all on public.suite_members  from public, anon, authenticated;
revoke all on public.statuses       from public, anon, authenticated;
revoke all on public.shopping_items from public, anon, authenticated;

grant usage on schema public to authenticated;

-- profiles
grant select                       on public.profiles to authenticated;
grant insert (id, name, color)     on public.profiles to authenticated;
grant update (name, color)         on public.profiles to authenticated;

-- suites (rows are only ever created by create_suite)
grant select                       on public.suites to authenticated;
grant update (name)                on public.suites to authenticated;

-- suite_members (rows only created by create_suite / join_suite)
grant select, delete               on public.suite_members to authenticated;

-- statuses (user_id is in the update list only so "upsert" works;
-- the policy's WITH CHECK stops anyone changing it to someone else)
grant select                                       on public.statuses to authenticated;
grant insert (user_id, status, ends_at, note)      on public.statuses to authenticated;
grant update (user_id, status, ends_at, note)      on public.statuses to authenticated;

-- shopping_items (no added_by in insert: it always defaults to you)
grant select                                          on public.shopping_items to authenticated;
grant insert (id, suite_id, name, done, done_at)      on public.shopping_items to authenticated;
grant update (name, done, done_at)                    on public.shopping_items to authenticated;
grant delete                                          on public.shopping_items to authenticated;

-- ---------------------------------------------------------------------
-- 7. RLS POLICIES (layer 2: which rows)
--    USING      = which existing rows you can see / touch
--    WITH CHECK = what a new or changed row must look like
--    (select ...) around function calls = computed once per query, not per row.
-- ---------------------------------------------------------------------

-- profiles ------------------------------------------------------------
create policy "profiles: read me and my suitemates"
  on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or id in (
      select user_id from public.suite_members
       where suite_id = (select private.my_suite_id())
    )
  );

create policy "profiles: create only my own"
  on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));

create policy "profiles: edit only my own"
  on public.profiles for update to authenticated
  using      (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- suites --------------------------------------------------------------
create policy "suites: read only mine"
  on public.suites for select to authenticated
  using (id = (select private.my_suite_id()));

create policy "suites: rename only mine"
  on public.suites for update to authenticated
  using      (id = (select private.my_suite_id()))
  with check (id = (select private.my_suite_id()));

-- suite_members -------------------------------------------------------
create policy "suite_members: read my suite"
  on public.suite_members for select to authenticated
  using (suite_id = (select private.my_suite_id()));

create policy "suite_members: leave (delete only my own row)"
  on public.suite_members for delete to authenticated
  using (user_id = (select auth.uid()));

-- statuses ------------------------------------------------------------
create policy "statuses: read me and my suitemates"
  on public.statuses for select to authenticated
  using (
    user_id = (select auth.uid())
    or user_id in (
      select user_id from public.suite_members
       where suite_id = (select private.my_suite_id())
    )
  );

create policy "statuses: create only my own"
  on public.statuses for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "statuses: change only my own"
  on public.statuses for update to authenticated
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- shopping_items ------------------------------------------------------
create policy "shopping_items: read my suite's list"
  on public.shopping_items for select to authenticated
  using (suite_id = (select private.my_suite_id()));

create policy "shopping_items: add to my suite's list, as me"
  on public.shopping_items for insert to authenticated
  with check (
    suite_id = (select private.my_suite_id())
    and added_by = (select auth.uid())
  );

create policy "shopping_items: edit my suite's list"
  on public.shopping_items for update to authenticated
  using      (suite_id = (select private.my_suite_id()))
  with check (suite_id = (select private.my_suite_id()));

create policy "shopping_items: delete from my suite's list"
  on public.shopping_items for delete to authenticated
  using (suite_id = (select private.my_suite_id()));

commit;
