-- =====================================================================
-- den. — 0022_faster_pings.sql   (Push notifications, 2026-12-10)
--
-- ★ THE TWO NUMBERS THAT SET HOW FAST PINGS ARE ★
-- They live in ONE place: the one-row table private.ping_timing.
--   debounce_seconds = 10   wait this long after someone's LAST status
--                           change before pinging (quick flicks merge
--                           into one ping). Was 30 (0018).
--   tick_seconds     = 5    how often Supabase Cron checks "anything
--                           due?" (job 'send-pings'). Was 30 (0020).
-- So a ping lands about 10–15 s after someone settles on a status
-- (plus a second or two for Expo / Google), instead of 30–60 s.
--
-- To change them later, no migration needed: in the SQL Editor run e.g.
--   update private.ping_timing set debounce_seconds = 15;
--   update private.ping_timing set tick_seconds = 10;
-- Changing tick_seconds re-times the cron job by itself (trigger below).
-- Allowed: debounce 1–300 s, tick 1–59 s (Supabase Cron's "N seconds"
-- range: "You can use [1-59] seconds … to schedule sub-minute Jobs",
-- Postgres 15.1.1.61+, checked 2026-12-10).
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   select cron.alter_job(job_id := (select jobid from cron.job where jobname = 'send-pings'),
--                         schedule := '30 seconds');
--   -- then paste 0018's whole "create function private.queue_status_ping" block here,
--   -- with "create" changed to "create or replace" (it goes back to a fixed 30 s).
--   drop trigger ping_timing_reschedule on private.ping_timing;
--   drop function private.reschedule_send_pings();
--   drop table private.ping_timing;
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS DOES
-- 1. private.ping_timing: exactly one row (the `id` column can only be
--    true), with the two numbers. In `private`, with no grants: the app
--    can't read or change it. Only you, from the SQL Editor.
-- 2. A trigger on it: whenever tick_seconds is set, it tells Cron
--    (cron.alter_job, as in Supabase's Cron docs) to run 'send-pings'
--    every that-many seconds. Inserting the row below does it the first
--    time: '30 seconds' → '5 seconds'.
-- 3. private.queue_status_ping (0018's trigger function) again, with
--    one change: "now() + 30 seconds" becomes "now() + debounce_seconds
--    from the table". Everything else is word for word the same.
--
-- Why 10 s (not 0, not 30): still long enough to merge the quick flicks
-- people really do (tap Home, "oh wait", tap Studying: one ping for
-- Studying), but short enough that "Jordan's home." arrives while it's
-- still news. Why 5 s ticks: the tick is the other half of the wait, so
-- at 30 s it would cancel most of the gain. A tick that finds nothing due
-- is one tiny indexed lookup and no web request, so 17,280 ticks a day
-- cost almost nothing. The nightly clean-up (0020) still keeps 2 days of
-- run history (~35,000 small rows).
--
-- Nothing changes for the send-pings Edge Function: no redeploy.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Needs 0018 and 0020 first. Then re-run supabase/tests/rls_check.sql:
-- every line must say PASS (239, 244 and 306 now expect 10 s / 5 s;
-- 407–414 are new).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. The two numbers
-- ---------------------------------------------------------------------
create table private.ping_timing (
  id               boolean primary key default true check (id),  -- only ever one row
  debounce_seconds integer not null check (debounce_seconds between 1 and 300),
  tick_seconds     integer not null check (tick_seconds between 1 and 59)
);

-- 0001 lets signed-in people into the `private` schema (policies need
-- private.my_suite_id), so shut this table explicitly: no grants, and
-- RLS on with no policies (a second lock, like every other table; the
-- SQL Editor warns without it). Only postgres, the owner, gets in: the
-- triggers that read it run as postgres, and owners skip RLS.
alter table private.ping_timing enable row level security;
revoke all on private.ping_timing from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. Changing tick_seconds re-times the cron job
-- ---------------------------------------------------------------------
create function private.reschedule_send_pings()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  job bigint;
begin
  select jobid into job from cron.job where jobname = 'send-pings';
  if job is null then
    raise exception 'send_pings_job_missing: run 0020 first';
  end if;
  perform cron.alter_job(job_id := job, schedule := new.tick_seconds || ' seconds');
  return null;  -- an AFTER trigger's answer is ignored
end;
$$;

revoke all on function private.reschedule_send_pings() from public, anon, authenticated, service_role;

create trigger ping_timing_reschedule
  after insert or update of tick_seconds on private.ping_timing
  for each row execute function private.reschedule_send_pings();

-- ★ Here they are. (Fires the trigger: 'send-pings' now runs every 5 s.)
insert into private.ping_timing (debounce_seconds, tick_seconds) values (10, 5);

-- ---------------------------------------------------------------------
-- 3. The queue trigger reads its wait from the table
--    (0018's function, unchanged except the marked line)
-- ---------------------------------------------------------------------
create or replace function private.queue_status_ping()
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

  -- Loud change: (re)start the wait, unless it's a repeat of the last
  -- ping that's still true.
  insert into public.ping_queue as q (user_id, status, ends_at, send_after)
  values (new.user_id, new.status, new.ends_at,
          now() + make_interval(secs => (select t.debounce_seconds from private.ping_timing t)))  -- CHANGED (was 30 s)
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

-- (create or replace keeps 0018's "nobody calls it directly"; said again.)
revoke all on function private.queue_status_ping() from public, anon, authenticated;

commit;

-- Checks afterwards (read-only):
--   select * from private.ping_timing;                                  → 10 | 5
--   select schedule from cron.job where jobname = 'send-pings';        → 5 seconds
