-- =====================================================================
-- den. — 0023_revoke_sender_queue_grants.sql   (Push notifications, step B7, 2026-12-18)
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   begin;
--   grant select on public.ping_queue to service_role;
--   grant update (sent_status, sent_ends_at, send_after) on public.ping_queue to service_role;
--   commit;
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- 0018 let the sender (service_role, i.e. anything holding Supabase's
-- secret key) read ping_queue directly and update its three "I sent it"
-- columns. Then 0019 gave the sender two `security definer` functions
-- (claim_due_pings, forget_dead_push_tokens) and send-pings only ever
-- calls those. So the direct rights have been unused since B3b.
--
-- Unused rights are only useful to an attacker: if the secret key ever
-- leaked, they'd let someone read every queued status straight out of
-- the table. This takes them away. Afterwards the sender can touch
-- ping_queue ONLY through claim_due_pings, like push_tokens (0017),
-- notification_prefs and ping_mutes (0021).
--
-- `revoke all` on a table also takes back the column-level grants
-- (Postgres docs, REVOKE: "the corresponding column privileges (if any)
-- are automatically revoked on each column of the table, as well").
--
-- Nothing else changes: the trigger and the cron kick run as postgres
-- (the owner), and claim_due_pings runs with the owner's rights too.
-- send-pings needs NO redeploy.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS
-- (245 and 246 changed, 419 is new). Before this migration, 245 and 419
-- FAIL (the sender still gets in).
-- =====================================================================

begin;

revoke all on public.ping_queue from service_role;

commit;

-- Check afterwards (read-only): no rows = the sender has no direct rights left.
--   select privilege_type from information_schema.role_table_grants
--    where table_name = 'ping_queue' and grantee = 'service_role'
--   union all
--   select privilege_type from information_schema.role_column_grants
--    where table_name = 'ping_queue' and grantee = 'service_role';
