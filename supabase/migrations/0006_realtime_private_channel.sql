-- =====================================================================
-- den. — 0006_realtime_private_channel.sql   (security batch 1, 2026-12-06)
--
-- Security review, finding 7: Realtime was an open relay. Signed-out
-- strangers could join any PUBLIC channel and pass messages through
-- den-dev. The fix is to switch off "Allow public access to channels"
-- in the dashboard, so only PRIVATE channels work.
--
-- A private channel checks a rule on Realtime's own table,
-- realtime.messages, when you join. With no rule, NOBODY can join
-- (checked live 2026-12-06: "You do not have permissions to read from
-- this Channel topic"), and den.'s live updates would stop. This file
-- adds exactly one rule:
--
--   signed-in people may LISTEN on a channel named
--   "suite:<their own suite's id>:<anything>"
--
-- (The app names its channel "suite:<suite id>:<number>": src/lib/realtime.ts.)
--
-- What it does NOT allow:
--   - joining another suite's channel (the id in the name must be yours)
--   - SENDING anything (broadcast / presence): there's no INSERT rule,
--     so nobody can send. den. only listens to database changes.
-- Which rows you hear about is still decided by each table's own SELECT
-- rules from 0001 (your suite only), exactly as before.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Run this BEFORE switching off public access, and before the app
-- update that makes the channel private.
-- To undo:  drop policy "realtime: listen on my suite's channel" on realtime.messages;
-- =====================================================================

create policy "realtime: listen on my suite's channel"
  on realtime.messages for select to authenticated
  using (
    (select realtime.topic()) like 'suite:%'
    and split_part((select realtime.topic()), ':', 2) = (select private.my_suite_id())::text
  );

-- Check (read-only): should show this one rule, cmd = SELECT.
--   select policyname, cmd, roles from pg_policies
--    where schemaname = 'realtime' and tablename = 'messages';
