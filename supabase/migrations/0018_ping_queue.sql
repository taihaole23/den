-- =====================================================================
-- den. — 0018_ping_queue.sql   (Push notifications, step B3a, 2026-12-10)
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   drop trigger statuses_queue_ping on public.statuses;
--   drop function private.queue_status_ping();
--   drop table public.ping_queue;
--   grant select on public.statuses to authenticated;
--   alter table public.statuses drop column let_suite_know;
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- When you change your status with "Let the suite know" on, your
-- roommates should get a ping ("Jordan's asleep. Tiptoe mode."). But not
-- one ping per tap: change three times in ten seconds and they should hear
-- about the LAST one only. This step builds the waiting room for pings.
-- Nothing is SENT yet (that's step B3b: cron + the send-pings function).
--
-- 1. statuses.let_suite_know (default true): the toggle on the Change
--    status sheet, saved with each change. The app may WRITE it, but
--    nobody can READ it back, not even you: otherwise your roommates
--    could tell which changes you made quietly. The app never needs it
--    (the sheet's toggle starts on each time den. opens). So reading
--    statuses switches from "the whole table" to "every column except
--    this one". Realtime only sends columns the listener may read.
--    Gotcha: an UPSERT (insert ... on conflict do update) that sets
--    let_suite_know reads it back through EXCLUDED, which needs READ
--    permission, so it's refused. The app saves with a plain update (or
--    an insert the first time) instead (src/lib/status.ts, test 272).
--
-- 2. public.ping_queue: one row per person, overwritten on each change.
--    - status / ends_at: the status waiting to be announced.
--    - send_after: when it may be sent. Every new change pushes it to
--      "now + 30 s", so a burst of changes = one ping, 30 s after the
--      last one (the debounce). null = nothing waiting.
--    - sent_status / sent_ends_at: what the suite was last ACTUALLY
--      pinged about (filled in by the sender, B3b). Used to skip pings
--      that would repeat it: Studying → Home → Studying within 30 s ends
--      where it started, so nothing is sent.
--    - NO grants for anon / authenticated: the app can't read or write
--      it, not even its own row. Only the trigger below fills it.
--    - service_role (the sender, B3b) may only: read it, and update the
--      three "I sent it" columns (sent_status, sent_ends_at, send_after).
--      It can't add rows, delete rows, or change what a ping says.
--      (Since 2026-10-30 Supabase gives new tables no grants at all,
--      service_role included, so every grant here is on purpose.)
--
-- 3. The trigger (after each insert / update on statuses) queues a ping
--    only if ALL of these hold:
--    - The person changed it THEMSELF (auth.uid() = the row's owner).
--      An admin edit in the dashboard, or a script, never pings.
--    - The status itself changed (or it's their very first one). Same
--      status with a new end time ("keep going", the dev "Expire my
--      status in 1 minute" button) is not news.
--    - let_suite_know is true. If it's false, any ping still waiting is
--      CANCELLED and the "last pinged" memory is forgotten: otherwise
--      Home (loud) → Sleeping (quiet) would still announce "home" 30 s
--      later, and a later loud change back would wrongly look like a
--      repeat.
--    A status running out ("ran out") is never written to the database at
--    all (the phones grey it out once ends_at has passed), so it can't
--    ping.
--
--    Skipping repeats: if the new status equals sent_status, and that
--    pinged status hasn't run out yet (sent_ends_at is null or still in
--    the future), the waiting ping is cancelled (send_after = null).
--    Why check the end time: if "Studying until 3 pm" was pinged, ran out,
--    and at 8 pm you go Home → Studying, the suite last saw "ran out", so
--    "studying" is news again.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS
-- (tests 231–273 are new; it needs this migration first, or it stops
-- with an error).
-- Order doesn't matter much for the app: the current app version doesn't
-- send let_suite_know, and the new one needs this column to save at all,
-- so run this BEFORE opening the new app version.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. The toggle, saved with each status
-- ---------------------------------------------------------------------
alter table public.statuses
  add column let_suite_know boolean not null default true;

-- Same style as 0001: insert/update are granted column by column.
grant insert (let_suite_know) on public.statuses to authenticated;
grant update (let_suite_know) on public.statuses to authenticated;

-- Reading: every column EXCEPT let_suite_know. (0001 granted select on the
-- whole table, which would include any new column, so take that back.)
-- Any column added later stays unreadable until it's granted here too.
revoke select on public.statuses from authenticated;
grant select (user_id, status, ends_at, note, updated_at) on public.statuses to authenticated;

-- ---------------------------------------------------------------------
-- 2. The queue
-- ---------------------------------------------------------------------
create table public.ping_queue (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  status       text not null
               check (status in ('home','sleeping','studying','guests','out','hang')),
  ends_at      timestamptz,
  send_after   timestamptz,           -- null = nothing waiting
  sent_status  text
               check (sent_status in ('home','sleeping','studying','guests','out','hang')),
  sent_ends_at timestamptz,
  updated_at   timestamptz not null default now()
);

-- "Is anything due?" is asked every 30 s (B3b): only look at waiting rows.
create index ping_queue_due_idx on public.ping_queue (send_after)
  where send_after is not null;

-- RLS on with no policies + no grants = the app can't touch it.
alter table public.ping_queue enable row level security;
revoke all on public.ping_queue from public, anon, authenticated, service_role;

-- The sender: read everything, change only the "I sent it" columns.
-- (service_role skips RLS, so these grants are the whole fence.)
grant select on public.ping_queue to service_role;
grant update (sent_status, sent_ends_at, send_after) on public.ping_queue to service_role;

-- ---------------------------------------------------------------------
-- 3. The trigger
--    security definer: it writes ping_queue, which the person changing
--    their status has no rights to. It only ever acts on that one row's
--    owner, and only when they are the one signed in.
-- ---------------------------------------------------------------------
create function private.queue_status_ping()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Not changed by the person themself (admin, script): no ping.
  if (select auth.uid()) is distinct from new.user_id then
    return null;
  end if;

  -- Same status, new end time (keep going): not news.
  if tg_op = 'UPDATE' and new.status = old.status then
    return null;
  end if;

  -- Quiet change: cancel anything waiting, forget what was last pinged.
  if not new.let_suite_know then
    update public.ping_queue
       set send_after = null,
           sent_status = null,
           sent_ends_at = null,
           updated_at = now()
     where user_id = new.user_id;
    return null;
  end if;

  -- Loud change: (re)start the 30 s wait, unless it's a repeat of the
  -- last ping that's still true.
  insert into public.ping_queue as q (user_id, status, ends_at, send_after)
  values (new.user_id, new.status, new.ends_at, now() + interval '30 seconds')
  on conflict (user_id) do update
    set status     = excluded.status,
        ends_at    = excluded.ends_at,
        updated_at = now(),
        send_after = case
          when q.sent_status = excluded.status
           and (q.sent_ends_at is null or q.sent_ends_at > now())
          then null
          else excluded.send_after
        end;

  return null;  -- an AFTER trigger's answer is ignored
end;
$$;

-- Only ever runs as a trigger; nobody calls it directly.
revoke all on function private.queue_status_ping() from public, anon, authenticated;

create trigger statuses_queue_ping
  after insert or update on public.statuses
  for each row execute function private.queue_status_ping();

commit;
