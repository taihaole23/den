-- =====================================================================
-- den. — 0019_send_pings.sql   (Push notifications, step B3b part 1, 2026-12-10)
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   drop function public.claim_due_pings(integer);
--   drop function public.forget_dead_push_tokens(text[], timestamptz);
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- 0018 built the waiting room (ping_queue). This adds the two doors the
-- send-pings Edge Function uses. Both are for the sender ONLY (the
-- service_role, i.e. the function running with Supabase's secret key):
-- the app, signed in or not, can't call either.
--
-- 1. claim_due_pings(max_rows): "give me the pings that are due, and
--    make sure nobody else gets them too". In ONE statement it:
--    - picks rows whose send_after has passed (at most max_rows, oldest
--      first), and LOCKS them. `for update skip locked` = if another
--      run already holds a row, skip it instead of waiting. So two runs
--      that overlap never send the same ping twice.
--    - marks each one handled (send_after = null) and remembers what was
--      announced (sent_status / sent_ends_at), as 0018 expects: a quick
--      bounce back to the same status later is then skipped as a repeat.
--    - skips (sends nothing for) three kinds of rows, and FORGETS the
--      "last pinged" memory for them, because the suite never heard it:
--        no_suite: the person has left their suite since changing.
--        ran_out:  the status already ended before it could be sent.
--        stale:    it's been due for over 5 minutes (cron or the function
--                  was down, or a leftover from testing). Old news: a
--                  burst of "Jordan's home." from an hour ago helps nobody.
--    - returns, per claimed row: whose ping it is, their name, the
--      status, why it was skipped (or null), and the phone addresses
--      (push tokens) to send it to.
--    Who gets it: everyone else in the same suite, who has a phone saved,
--    and whose OWN status isn't Sleeping right now ("Sleep time", on for
--    everyone until B4 makes it a setting). A Sleeping status that has
--    already run out doesn't count: the app shows it greyed out, so
--    they're treated as awake.
--    "Let the suite know" needs no check here: a quiet change never
--    queues anything (0018's trigger).
--
--    Why mark it handled BEFORE it's sent (at most once): if Expo is
--    down, that ping is lost rather than retried later. A late "Jordan's
--    home." is worse than none (same idea as quiet hours: skipped, not
--    delayed), and it means a crash halfway can never double-send.
--
-- 2. forget_dead_push_tokens(dead, checked_before): Expo said these
--    phone addresses are dead (the app was uninstalled), so delete them.
--    Only rows not re-saved since `checked_before` (when the sender read
--    them): if that phone signed in again a moment ago, its fresh save
--    wins and it stays. Returns how many were deleted.
--
-- Both are `security definer`: they run with the database's own rights,
-- because push_tokens has no grants at all (0017) and the sender gets
-- none either. The sender can't read the whole token table or anyone's
-- profile: it only gets what these two functions hand it.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then 0020_send_pings_cron.sql (its own steps), then re-run
-- supabase/tests/rls_check.sql: every line must say PASS (tests 274–317
-- are new).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Claim what's due
-- ---------------------------------------------------------------------
create function public.claim_due_pings(max_rows integer default 50)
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
            where r.suite_id = c.suite_id
              and r.user_id <> c.user_id                -- never the person who changed
              and not exists (                          -- "Sleep time": not while I'm asleep
                select 1 from public.statuses s
                 where s.user_id = r.user_id
                   and s.status = 'sleeping'
                   and (s.ends_at is null or s.ends_at > now())
              )
         ), '{}'::text[])
         end
    from checked c
    join claimed k on k.user_id = c.user_id;
$$;

-- ---------------------------------------------------------------------
-- 2. Forget phones Expo says are gone
-- ---------------------------------------------------------------------
create function public.forget_dead_push_tokens(dead text[], checked_before timestamptz)
returns integer
language sql
security definer
set search_path = ''
as $$
  with gone as (
    delete from public.push_tokens
     where token = any (dead)
       and updated_at <= checked_before   -- re-saved since? then it's alive: keep it
    returning 1
  )
  select count(*)::integer from gone;
$$;

-- ---------------------------------------------------------------------
-- 3. Only the sender may call them
--    (Postgres lets PUBLIC run new functions by default, and Supabase also
--    grants anon/authenticated: take all of that away, then allow exactly
--    one role.)
-- ---------------------------------------------------------------------
revoke all on function public.claim_due_pings(integer)                   from public, anon, authenticated;
revoke all on function public.forget_dead_push_tokens(text[], timestamptz) from public, anon, authenticated;
grant execute on function public.claim_due_pings(integer)                   to service_role;
grant execute on function public.forget_dead_push_tokens(text[], timestamptz) to service_role;

commit;
