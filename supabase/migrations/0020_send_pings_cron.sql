-- =====================================================================
-- den. — 0020_send_pings_cron.sql   (Push notifications, step B3b part 2, 2026-12-10)
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   select cron.unschedule('send-pings');
--   select cron.unschedule('send-pings-history-cleanup');
--   drop function private.kick_send_pings();
--   delete from vault.secrets where name = 'send_pings_secret';
--   -- (project_url can stay: it isn't secret.)
--
-- To swap the secret for a new one later (if it ever leaks):
--   select vault.update_secret(
--     (select id from vault.secrets where name = 'send_pings_secret'),
--     encode(extensions.gen_random_bytes(32), 'hex'));
--   ...then copy the new value into the Edge Function secret SEND_PINGS_SECRET again.
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- Something has to notice "a ping is due" and wake up the send-pings
-- Edge Function. That's Supabase Cron (pg_cron): every 30 seconds it runs
-- private.kick_send_pings(), which:
--   - looks for a due row in ping_queue. None → stops. No web request,
--     no function run. That's almost every tick.
--   - otherwise calls send-pings over the web (pg_net), with our own
--     random secret in an `x-den-secret` header. The function refuses
--     any request without it.
--
-- Why our OWN secret, not Supabase's secret API key (which their docs
-- use): pg_net keeps each request, headers included, in a table
-- (net.http_request_queue) until it's sent, and any role that can log in
-- to the database could read it there. Leaking the secret API key = the
-- whole database. Leaking this one = someone can ask send-pings to "send
-- what's due now", which it would do soon anyway. (TECH-NOTES section 8,
-- "Cron → function auth".)
--
-- Where things are kept: Supabase Vault (encrypted inside the database).
--   - project_url        your project's address. YOU add this first (step 0).
--   - send_pings_secret  made right here, 64 random characters. Nobody
--                        types it; you copy it once into the Edge Function
--                        secret SEND_PINGS_SECRET (Dashboard → Edge
--                        Functions → Secrets). Never paste it anywhere else.
--
-- Also: a daily clean-up of the cron history for these two jobs.
-- Supabase doesn't clear cron.job_run_details by itself, and 30-second
-- ticks add ~2,900 rows a day.
--
-- How to run:
--   0. Once, in the SQL Editor, with YOUR project address (Settings → API /
--      Data API → Project URL; it's not secret):
--        select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
--   1. Then this whole file → Run. It stops with "project_url_missing"
--      if step 0 didn't happen.
--   Needs 0019 first. Postgres 15.1.1.61 or newer for '30 seconds'
--   (Settings → Infrastructure shows the version).
-- =====================================================================

-- The two extensions (no-ops if they're already on). Schemas as in
-- Supabase's docs: pg_cron in pg_catalog, pg_net in extensions (it makes
-- its own `net` schema either way).
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

begin;

-- ---------------------------------------------------------------------
-- 1. The secrets
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'project_url') then
    raise exception 'project_url_missing: run step 0 at the top of this file first';
  end if;

  -- Made once. Running this file again keeps the existing one.
  if not exists (select 1 from vault.secrets where name = 'send_pings_secret') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'send_pings_secret',
      'x-den-secret header: cron → send-pings Edge Function (0020)');
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. The kick
--    Runs as postgres (cron jobs do), so no security definer needed, and
--    nobody else may call it.
-- ---------------------------------------------------------------------
create or replace function private.kick_send_pings()
returns void
language plpgsql
set search_path = ''
as $$
declare
  base   text;
  secret text;
begin
  -- The cheap check, every 30 s: anything due? (uses 0018's index)
  if not exists (select 1 from public.ping_queue where send_after <= now()) then
    return;
  end if;

  select decrypted_secret into base   from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'send_pings_secret';
  if base is null or secret is null then
    raise exception 'send_pings_not_set_up';
  end if;

  -- Queued now, actually sent by pg_net just after this commits.
  -- 10 s: plenty for one run (it's usually under 2 s). If it takes longer,
  -- pg_net stops waiting, but nothing is lost or sent twice: rows are
  -- claimed inside the function.
  perform net.http_post(
    url                  := rtrim(base, '/') || '/functions/v1/send-pings',
    body                 := '{}'::jsonb,
    headers              := jsonb_build_object(
                              'Content-Type', 'application/json',
                              'x-den-secret', secret),
    timeout_milliseconds := 10000
  );
end;
$$;

revoke all on function private.kick_send_pings() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. The schedules (same name again = replaced, so re-running is safe)
-- ---------------------------------------------------------------------
select cron.schedule('send-pings', '30 seconds', 'select private.kick_send_pings()');

-- Every night at 4:10 (UTC): forget these jobs' run history older than 2 days.
select cron.schedule(
  'send-pings-history-cleanup',
  '10 4 * * *',
  $$delete from cron.job_run_details
     where jobid in (select jobid from cron.job
                      where jobname in ('send-pings', 'send-pings-history-cleanup'))
       and end_time < now() - interval '2 days'$$
);

commit;
