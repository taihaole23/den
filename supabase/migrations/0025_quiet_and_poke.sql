-- =====================================================================
-- den. — 0025_quiet_and_poke.sql   (Ping faces + Poke, 2026-12-18)
--
-- Three things:
--   1. private.is_quiet_now(person): "is this person quiet right now?",
--      in ONE place, used by status pings AND pokes, so the two can never
--      disagree. Quiet means either:
--        - Sleep time is on (the default) AND their status is Sleeping AND
--          it hasn't run out (a Sleeping that ran out counts as awake), or
--        - quiet hours are on (default off) AND it's inside them, on THEIR
--          wall clock (0021's private.in_quiet_hours).
--      No settings row = the defaults.
--   2. claim_due_pings (the status-ping sender's lookup) now uses it, and
--      also hands over the sender's photo path, so send-pings can attach
--      their face. What it decides is unchanged: a quiet person still gets
--      no status ping at all.
--   3. public.poke_targets(sender, target): the poke Edge Function's one
--      question to the database. "May `sender` poke `target`, and if so,
--      what's the sender's name and photo, is the target quiet, and which
--      phones?" Only the poke function can call it (service_role).
--
-- WHO CAN POKE WHOM
--   - Only two people in the SAME suite. Anything else (other suite, no
--     suite, a made-up id) is the same answer, 'not_same_suite', so it can't
--     be used to find out whether an account exists or where it lives.
--   - Not yourself ('self').
--   - If the target muted the sender: allowed (the sender can't tell), but
--     no phones come back, so nothing is sent.
--   - Quiet target: the poke still goes, but on the silent channel (the
--     poke function picks the channel from `quiet`).
--   - No cooldown, on purpose (owner's decision). Mute is the stop.
--
-- WHY claim_due_pings IS DROPPED AND RE-MADE
--   Postgres can't change what a function returns with "create or replace".
--   Same name, same input, same grants (service_role only, re-stated).
--   The old send-pings keeps working against it (it ignores the new
--   column), so the order is: run this, then redeploy send-pings.
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   drop function public.poke_targets(uuid, uuid);
--   drop function public.claim_due_pings(integer);
--   -- paste 0024's whole "create or replace function public.claim_due_pings"
--   -- block here, plus its two revoke / grant lines after it
--   drop function private.is_quiet_now(uuid);
--   commit;
--   (then redeploy the previous send-pings)
-- ---------------------------------------------------------------------
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Needs 0018–0024 first. Then re-run supabase/tests/rls_check.sql: every
-- line must say PASS (445–471 are new).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Is this person quiet right now?
-- ---------------------------------------------------------------------
create function private.is_quiet_now(uid uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((
    select
      (   coalesce(np.sleep_time, true)                       -- "Sleep time" (default on)
          and exists (
            select 1 from public.statuses s
             where s.user_id = is_quiet_now.uid
               and s.status = 'sleeping'
               and (s.ends_at is null or s.ends_at > now())     -- ran out = awake
          ))
      or (    coalesce(np.quiet_on, false)                    -- quiet hours (default off)
          and private.in_quiet_hours(now(), np.time_zone, np.quiet_from, np.quiet_until, np.quiet_nights))
      from (select 1) as one
      left join public.notification_prefs np on np.user_id = is_quiet_now.uid   -- no row = defaults
  ), false);
$$;

-- Only our own security definer functions use it (they run as the owner).
revoke all on function private.is_quiet_now(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. The status-ping lookup: shared quiet rule + the sender's photo
--    (0024's function, unchanged except the lines marked NEW)
-- ---------------------------------------------------------------------
drop function public.claim_due_pings(integer);

create function public.claim_due_pings(max_rows integer default 50)
returns table (
  user_id     uuid,     -- whose ping (the person who changed)
  name        text,     -- their name, for "Jordan's asleep."
  status      text,     -- the status to announce
  skip_reason text,     -- null = send it; 'no_suite' / 'ran_out' / 'stale' = don't
  tokens      text[],   -- phones to send it to (empty when skipped)
  avatar_path text      -- NEW: their photo in the avatars bucket (null = no photo)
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
    select d.user_id, d.status, d.ends_at, p.name, p.avatar_path, m.suite_id,   -- NEW: avatar_path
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
           last_sent_at = case when c.skip_reason is null then now() else q.last_sent_at end,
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
              and not private.is_quiet_now(r.user_id)   -- NEW: Sleep time + quiet hours, one place
         ), '{}'::text[])
         end,
         case when c.skip_reason is null then c.avatar_path end   -- NEW
    from checked c
    join claimed k on k.user_id = c.user_id;
$$;

-- Still the sender's alone.
revoke all on function public.claim_due_pings(integer) from public, anon, authenticated;
grant execute on function public.claim_due_pings(integer) to service_role;

-- ---------------------------------------------------------------------
-- 3. The poke lookup
-- ---------------------------------------------------------------------
create function public.poke_targets(sender uuid, target uuid)
returns table (
  refusal       text,     -- null = go ahead; 'self' / 'not_same_suite' = don't
  sender_name   text,     -- for "Erin poked you." (null when refused)
  sender_avatar text,     -- the sender's photo path (null = no photo, or refused)
  quiet         boolean,  -- true = use the silent channel
  tokens        text[]    -- the target's phones (empty: refused, muted, or no phone)
)
language sql
stable
security definer
set search_path = ''
as $$
  with verdict as (
    select case
             when poke_targets.sender = poke_targets.target then 'self'
             when not exists (
               select 1
                 from public.suite_members a
                 join public.suite_members b on b.suite_id = a.suite_id
                where a.user_id = poke_targets.sender
                  and b.user_id = poke_targets.target
             ) then 'not_same_suite'   -- also: no suite, unknown id, null
           end as refusal
  )
  select v.refusal,
         case when v.refusal is null then p.name end,
         case when v.refusal is null then p.avatar_path end,
         case when v.refusal is null then private.is_quiet_now(poke_targets.target) else false end,
         case
           when v.refusal is not null then '{}'::text[]
           when exists (                                 -- the target muted the sender
             select 1 from public.ping_mutes mu
              where mu.user_id = poke_targets.target
                and mu.muted_id = poke_targets.sender
           ) then '{}'::text[]
           else coalesce((
             select array_agg(t.token order by t.token)
               from public.push_tokens t
              where t.user_id = poke_targets.target
           ), '{}'::text[])
         end
    from verdict v
    left join public.profiles p on p.id = poke_targets.sender;
$$;

revoke all on function public.poke_targets(uuid, uuid) from public, anon, authenticated;
grant execute on function public.poke_targets(uuid, uuid) to service_role;

commit;
