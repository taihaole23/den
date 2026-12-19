-- =====================================================================
-- den. — 0024_ping_cooldown.sql   (Push step B7, red-team fix #2, 2026-12-18)
--
-- ★ THE COOLDOWN: 2 MINUTES PER PERSON ★
-- It lives next to the other two timing numbers, in private.ping_timing:
--   cooldown_seconds = 120   after someone's ping is SENT, their next one
--                            waits until 2 min have passed.
-- To change it later, no migration needed: in the SQL Editor run e.g.
--   update private.ping_timing set cooldown_seconds = 180;
-- Allowed: 0–1800 s (0 = no cooldown; 30 min at most). It applies to the
-- next status change; a ping already waiting keeps its time.
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   -- 1. paste 0022's whole "create or replace function private.queue_status_ping" block here
--   -- 2. paste 0021's whole "create or replace function public.claim_due_pings" block here,
--   --    plus its two revoke / grant lines after it
--   alter table public.ping_queue drop column last_sent_at;
--   alter table private.ping_timing drop column cooldown_seconds;
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR (docs/push-security-review.md, finding 2)
-- The only brakes were the 10 s debounce and "skip a repeat of the last
-- ping". Flipping between two DIFFERENT statuses (Home → Out → Home …)
-- beat both: a new ping every ~11 s, ~300 buzzes an hour to every
-- roommate, from a script or a stolen phone.
--
-- HOW IT WORKS
-- 1. ping_queue.last_sent_at: when this person's last ping was actually
--    sent. claim_due_pings fills it in when it hands a ping to the sender
--    (not for skipped ones: no_suite / ran_out / stale were never heard).
-- 2. The queue trigger now waits until whichever comes LATER:
--      now + debounce (10 s)        "wait for them to settle"
--      last_sent_at + cooldown      "not so soon after the last one"
--    `greatest` ignores a null, so someone who has never been pinged
--    (or with cooldown 0) only waits the debounce, as before.
-- 3. Nothing is lost, only bunched. Changes during the cooldown keep
--    overwriting the ONE waiting row (0018), so when the cooldown ends the
--    suite gets one ping, for the LATEST status. Going back to the status
--    the suite last heard about cancels the waiting ping (0018's repeat
--    rule), so Home → Out → Home inside the cooldown sends nothing at all.
-- 4. A quiet change ("Let the suite know" off) still cancels what's
--    waiting, but does NOT reset the cooldown: a quiet change in between
--    can't be used to skip it.
--
-- Worst case now: one ping every 2 minutes = 30 an hour (was ~300).
-- Normal use never notices: who changes status twice in 2 minutes and
-- needs both pinged? The first one still arrives in ~10–15 s.
--
-- Who can see it: last_sent_at is a new column on ping_queue, which has
-- no grants for anyone since 0023 (the app and the sender alike); only
-- the trigger and claim_due_pings (both security definer) touch it.
-- cooldown_seconds is in private.ping_timing: admin (SQL Editor) only.
-- claim_due_pings keeps its name, inputs and outputs, so send-pings needs
-- no change for THIS file, and the function stays service_role only
-- (re-stated at the bottom).
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Needs 0018–0023 first. Then re-run supabase/tests/rls_check.sql: every
-- line must say PASS (420–441 are new; 420 is setup so 418 still sees
-- Erin's plain 20 s wait).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. The cooldown number, and the "last sent" time
-- ---------------------------------------------------------------------
-- ★ Here it is: 120 s.
alter table private.ping_timing
  add column cooldown_seconds integer not null default 120
  constraint ping_timing_cooldown_range check (cooldown_seconds between 0 and 1800);

alter table public.ping_queue
  add column last_sent_at timestamptz;   -- null = never pinged (or not since this migration)

-- ---------------------------------------------------------------------
-- 2. The queue trigger: wait for the cooldown too
--    (0022's function, unchanged except the marked lines)
-- ---------------------------------------------------------------------
create or replace function private.queue_status_ping()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  timing private.ping_timing%rowtype;   -- NEW: read the numbers once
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
  -- (last_sent_at is kept on purpose: the cooldown still counts.)
  if not new.let_suite_know then
    update public.ping_queue
       set send_after = null,
           sent_status = null,
           sent_ends_at = null,
           updated_at = now()
     where user_id = new.user_id;
    return null;
  end if;

  select * into timing from private.ping_timing;   -- NEW

  -- Loud change: (re)start the wait, unless it's a repeat of the last
  -- ping that's still true.
  insert into public.ping_queue as q (user_id, status, ends_at, send_after)
  values (new.user_id, new.status, new.ends_at,
          now() + make_interval(secs => timing.debounce_seconds))   -- first ever: no cooldown to wait for
  on conflict (user_id) do update
    set status     = excluded.status,
        ends_at    = excluded.ends_at,
        updated_at = now(),
        send_after = case
          when q.sent_status = excluded.status
           and (q.sent_ends_at is null or q.sent_ends_at > now())
          then null
          -- NEW: the later of "debounce from now" and "cooldown from the last ping"
          else greatest(excluded.send_after,
                        q.last_sent_at + make_interval(secs => timing.cooldown_seconds))
        end;

  return null;  -- an AFTER trigger's answer is ignored
end;
$$;

revoke all on function private.queue_status_ping() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. The sender remembers when it sent
--    (0021's function, unchanged except the line marked NEW)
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
           last_sent_at = case when c.skip_reason is null then now() else q.last_sent_at end,  -- NEW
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
             left join public.notification_prefs np on np.user_id = r.user_id   -- no row = defaults
            where r.suite_id = c.suite_id
              and r.user_id <> c.user_id                -- never the person who changed
              and coalesce(np.pings_on, true)           -- master switch
              and coalesce(case c.status                -- this status's own switch
                             when 'home'     then np.ping_home
                             when 'sleeping' then np.ping_sleeping
                             when 'studying' then np.ping_studying
                             when 'guests'   then np.ping_guests
                             when 'out'      then np.ping_out
                             when 'hang'     then np.ping_hang
                           end, true)
              and not exists (                          -- muted the person who changed
                select 1 from public.ping_mutes mu
                 where mu.user_id = r.user_id
                   and mu.muted_id = c.user_id
              )
              and not (                                 -- "Sleep time"
                coalesce(np.sleep_time, true)
                and exists (
                  select 1 from public.statuses s
                   where s.user_id = r.user_id
                     and s.status = 'sleeping'
                     and (s.ends_at is null or s.ends_at > now())
                )
              )
              and not (                                 -- quiet hours, in THEIR time zone
                coalesce(np.quiet_on, false)
                and private.in_quiet_hours(now(), np.time_zone, np.quiet_from, np.quiet_until, np.quiet_nights)
              )
         ), '{}'::text[])
         end
    from checked c
    join claimed k on k.user_id = c.user_id;
$$;

-- Still the sender's alone (create or replace keeps the grants; said again).
revoke all on function public.claim_due_pings(integer) from public, anon, authenticated;
grant execute on function public.claim_due_pings(integer) to service_role;

commit;

-- Checks afterwards (read-only):
--   select debounce_seconds, tick_seconds, cooldown_seconds from private.ping_timing;   → 10 | 5 | 120
--   select count(*) from information_schema.column_privileges
--    where table_name = 'ping_queue' and column_name = 'last_sent_at'
--      and grantee in ('anon', 'authenticated', 'service_role');                         → 0
