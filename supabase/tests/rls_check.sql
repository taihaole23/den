-- =====================================================================
-- den. — supabase/tests/rls_check.sql
-- Step 2: try to break our own security rules, and prove they hold.
-- Needs migrations 0001–0003 (lines 15–18, 38, 39 and 79 test 0003's hide / un-hide).
-- Tests 19, 25, 28, 29 and 43–49 come from docs/security-review.md (findings 3, 5, 8).
-- Before 0005_security_batch_1.sql: 25, 28, 29, 43, 44, 46, 49 FAIL. After: all PASS.
-- Tests 26, 27, 59, 60, 65–69, 88, 89 are security batch 2 (findings 1 and 4: removing people,
-- new invite codes, the limit on wrong code guesses).
-- Before 0007_security_batch_2.sql they FAIL. After: all PASS.
-- Tests 90–99 are the "you were removed" notes (0008_removed_notice.sql).
-- Before 0008 they FAIL. After: all PASS.
-- Tests 100–109 are live joins and leaves (0009_live_joins_and_leaves.sql).
-- Before 0009 they FAIL. After: all PASS.
-- Tests 110–133 are Map locations (0010_locations.sql).
-- Run 0010 BEFORE this script: it needs the locations table (or it stops with an error).
-- Tests 134–145 are the suite's home spot (0011_suite_home.sql). Before 0011 they FAIL.
-- Tests 146–157 are live profile changes (0012_live_profiles.sql). Before 0012, 146, 147, 149
-- and 150 FAIL (no updated_at column yet, profiles not shared with Realtime). After: all PASS.
-- Tests 158–169 are renaming the suite (0013_rename_suite.sql). Before 0013 they FAIL (no
-- rename_suite yet, and members can still rename directly). After: all PASS.
-- Tests 170–181 are emoji avatars (0014_avatar_emoji.sql). Before 0014 they all FAIL (no
-- avatar_emoji column or emoji list yet). After: all PASS.
-- Test 182 is the emoji put back on the list (0015_unblock_emoji.sql). Before 0015 it FAILS.
-- Tests 183–207 are profile photos in Storage (0016_avatar_photos.sql). Before 0016 most of them
-- FAIL (no avatars bucket or rules yet, no avatar_path column). After: all PASS.
-- Tests 208–210 are deleting accounts (Profile phase 2): nobody can delete a login with SQL,
-- not even their own. They need no new migration: they should PASS straight away. The Edge
-- Function itself is tested by supabase/tests/delete_account_check.mjs.
-- Tests 211–230 are push tokens (0017_push_tokens.sql). Run 0017 BEFORE this script: it needs
-- the push_tokens table (or it stops with an error).
-- Tests 231–273 are the ping queue (0018_ping_queue.sql): the app can't see or touch it, the
-- sender (service_role, actor 'sender') can only claim pings through claim_due_pings (0023; it used to read and mark rows directly), quick changes
-- become one ping, repeats are skipped, quiet changes and "ran out" queue nothing, and nobody
-- can read "Let the suite know" back (269–273). Run 0018 BEFORE this script: it needs the
-- ping_queue table (or it stops with an error).
-- Tests 274–317 are sending pings (0019_send_pings.sql + 0020_send_pings_cron.sql): only the
-- sender can claim pings or delete dead phones, nothing is sent early or twice, the sender's own
-- phone and sleeping roommates are left out, pings that ran out, went stale or whose sender left
-- are skipped, the cron kick only calls the function when something is due, and deleting an
-- account deletes its queue row. Run 0019 AND 0020 first (306–312 need 0020's cron job and Vault secrets).
-- Tests 318–406 are notification settings (0021_notification_settings.sql): only I can read or
-- change my switches, a muted person can't see or touch the mute in any way, quiet hours work in
-- the person's own time zone (including past midnight: "the night it starts"), and the sender
-- leaves out anyone whose master switch / status switch / mute / Sleep time / quiet hours says no,
-- while someone with no settings row at all still gets every ping. Run 0021 BEFORE this script
-- (it needs the new tables, or it stops with an error).
-- Tests 407–418 are ping timing (0022_faster_pings.sql): the 10 s debounce and 5 s cron ticks
-- live in private.ping_timing, which only the admin can see or change; changing the tick
-- re-times the cron job, changing the debounce changes the wait. 239, 244 and 306 also expect
-- 10 s / 5 s since 0022. Run 0022 BEFORE this script.
-- Test 419 and the changed 245 / 246 are the push red-team clean-up (0023_revoke_sender_queue_grants.sql):
-- the sender can no longer read or change ping_queue directly, only through claim_due_pings.
-- Before 0023, 245 and 419 FAIL. After: all PASS.
-- Tests 420–444 and the changed 416 are the per-person cooldown (0024_ping_cooldown.sql, red-team
-- finding 2): after someone's ping is sent, their next one waits 2 minutes, changes in between merge
-- into one ping for the latest status, a quiet change can't skip it, only the admin can change it,
-- and claim_due_pings is still the sender's only. Before 0024, 416 and 420–444 FAIL (no cooldown yet).
-- Tests 445–471 are ping faces + pokes (0025_quiet_and_poke.sql): one shared "is this person quiet
-- right now?" (Sleeping that hasn't run out + Sleep time, or quiet hours in their zone), status pings
-- carry the sender's photo path, and the poke lookup only answers for two people in the same suite,
-- never for yourself, and hands over no phones when the target muted you. Before 0025 the checks
-- among them FAIL (the functions don't exist yet). After: all PASS.
-- Tests 472–484 are peeking at a suite before joining (0026_peek_suite.sql): signed-out people can't,
-- a wrong code gives nothing back and counts as a wrong guess, the right code shows only the suite's
-- name and each member's first name, colour and emoji, people already in a suite can peek too, and
-- peeks and joins share ONE 10-wrong-per-hour limit. Before 0026 most of them FAIL. After: all PASS.
-- Tests 485–522 and 550–552 are calendar import (0027_calendar.sql): you add or change only your own calendar rows,
-- and only while in a suite; suitemates see your events but not ones you removed, and never your calendar
-- list; other suites and signed-out people see nothing; at most 500 events each; leaving hides them,
-- coming back shows them; deleting the account deletes them. Run 0027 BEFORE this script (it needs the
-- new tables, or it stops with an error).
-- Tests 523–549 and 553 are calendar links (0028_calendar_links.sql): nobody can read, add, change or
-- delete a saved link, not even its owner; only the server can add one or ask which to open (shared
-- calendars only); no repeats, 10 at most, only while in a suite; deleting the calendar or the account
-- deletes the link. Run 0028 BEFORE this script (it needs the new table, or it stops with an error).
-- Tests 554–626 are plans (0029_plans.sql): only invited people can see a plan or who's in it; other
-- suitemates see only when someone is busy; nobody writes to the tables directly, only through the functions,
-- and only the host changes or cancels; a new time clears the answers, and answering an old time is refused;
-- leaving, being the last to leave and deleting an account all still work and take the plans along. Run 0029
-- BEFORE this script (it needs the new tables, or it stops with an error).
-- Tests 627–676 are plan pings (0030_plan_pings.sql): nobody can read or fake a waiting ping, only the sender
-- can take them, each one once; asking, moving, answering and cancelling make the right ping for the right
-- person; changing your mind makes one ping, not two; mute and the Plans switch hold back the phone, and
-- sleeping makes it silent. Run 0030 BEFORE this script (it needs the new table, or it stops with an error).
-- Tests 677–685 are approximate spots (0031_approx_locations.sql): an approximate spot is always stored
-- rounded to ~1 km, whatever the app sends, and nobody else can switch it. Before 0031 they FAIL.
-- Tests 686–716 are Google Calendar on the website (0032_google_calendar.sql + 0033_google_accounts.sql):
-- nobody can read, add, change or delete the saved Google permission, not even its owner; only the server can,
-- through three functions; connecting again replaces it, another account is kept next to it (5 at most); only
-- you see which account a calendar came from; deleting your den. account deletes it all. Run 0032 and 0033
-- BEFORE this script (or these say FAIL).
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste all → Run.
-- If the editor warns about a "destructive operation", that's the test's
-- DELETEs on fake data. It's safe: click "Run this query".
--
-- You get ONE table back: one line per attempt, with PASS or FAIL. `n` is the test's number
-- (blank on the last two lines).
-- Everything must say PASS. The last two lines are the summary and the
-- proof that nothing was left behind.
--
-- NOTHING IS SAVED. All test work happens inside one block that ends by
-- deliberately undoing itself (a rollback). Why the extra wrapping instead
-- of a plain begin ... rollback? The SQL Editor only shows the result of
-- the LAST statement. If the last statement is `rollback`, you'd see
-- nothing. So the tests run inside a function: it rolls its work back,
-- but keeps the PASS/FAIL list in memory and hands it to you at the end.
-- The function itself is "temporary" (pg_temp) and vanishes on its own
-- when the editor's connection closes.
--
-- The cast:
--   Alice  member of Suite A (Carol is that suite's owner)
--   Carol  owner of Suite A
--   Bob    owner of Suite B (the suite Alice attacks)
--   Casey  has a profile but no suite yet (for the join tests)
--   Dana   has a profile but no suite (guesses invite codes); gets her own
--          Suite C in test 98, to check notes don't leak to other suites
--   Erin   owner of Suite D (made in test 318): the one changing status in the settings tests
--   Finn   in Suite D: tries every notification setting
--   Gus    in Suite D: never touches his settings (no row = defaults)
--   sender our Edge Functions, like send-pings (role service_role, nobody signed in)
--
-- "Acting as" someone = two settings, just for this transaction:
--   role                 → authenticated (signed in) or anon (signed out)
--   request.jwt.claims   → {"sub": "<their id>"}: what auth.uid() reads
-- That's exactly what Supabase sets when a real request arrives from the app.
-- =====================================================================

create or replace function pg_temp.den_rls_check()
returns table (n int, verdict text, who text, attempt text, details text)
language plpgsql
as $fn$
declare
  -- Fixed fake ids, so the tests can name them.
  alice   constant uuid := 'a11ce000-0000-4000-8000-000000000001';
  bob     constant uuid := 'b0b00000-0000-4000-8000-000000000002';
  carol   constant uuid := 'ca201000-0000-4000-8000-000000000003';
  casey   constant uuid := 'ca5e1000-0000-4000-8000-000000000004';
  dana    constant uuid := 'da0a0000-0000-4000-8000-000000000005';
  erin    constant uuid := 'e1100000-0000-4000-8000-000000000006';
  finn    constant uuid := 'f1100000-0000-4000-8000-000000000007';
  gus     constant uuid := '90500000-0000-4000-8000-000000000008';
  suite_a constant uuid := '5a1e0000-0000-4000-8000-00000000000a';
  suite_b constant uuid := '5a1e0000-0000-4000-8000-00000000000b';
  suite_d constant uuid := '5a1e0000-0000-4000-8000-00000000000d';
  alice_item constant uuid := '17e10000-0000-4000-8000-0000000000a1';
  bob_item   constant uuid := '17e10000-0000-4000-8000-0000000000b1';
  bob_hidden_item constant uuid := '17e10000-0000-4000-8000-0000000000b2';  -- already hidden (0003)

  report jsonb := '[]';   -- the PASS/FAIL lines (survives the rollback)
  t record;               -- the attempt being run
  q text;                 -- its SQL, with {names} swapped for real ids
  rows_n bigint;          -- rows it saw / changed
  err_state text;         -- error code, if it failed ('42501' = not allowed)
  err_msg text;
  ok boolean;
  why text;
  fails int;
  leftovers bigint;
begin

  -- Refuse to run if a real suite happens to use our test codes.
  if exists (select 1 from public.suites where code in ('TESTAA','TESTBB','TESTCC','TESTDD','TESTEE','TESTFF','TESTXX')) then
    raise exception 'A real suite already uses code TESTAA, TESTBB, TESTCC, TESTDD, TESTEE, TESTFF or TESTXX. Change the codes in this script.';
  end if;

  begin  -- ===== everything from here to "undo" gets rolled back =====

    ---------------------------------------------------------------
    -- SETUP (as postgres, the admin, who ignores RLS)
    ---------------------------------------------------------------
    -- Real pings waiting right now would make the "nothing due" tests lie (280, 284, 308). Rolled back too,
    -- so they still get sent.
    delete from public.ping_queue;
    delete from public.plan_pings;

    insert into auth.users (id, email, aud, role) values
      (alice, 'alice@den.test', 'authenticated', 'authenticated'),
      (bob,   'bob@den.test',   'authenticated', 'authenticated'),
      (carol, 'carol@den.test', 'authenticated', 'authenticated'),
      (casey, 'casey@den.test', 'authenticated', 'authenticated'),
      (dana,  'dana@den.test',  'authenticated', 'authenticated');

    insert into public.profiles (id, name, color) values
      (alice, 'Alice', 'mint'),
      (bob,   'Bob',   'sky'),
      (carol, 'Carol', 'peach'),
      (casey, 'Casey', 'butter'),
      (dana,  'Dana',  'lavender');

    insert into public.suites (id, name, code, created_by) values
      (suite_a, 'Suite A (test)', 'TESTAA', carol),
      (suite_b, 'Suite B (test)', 'TESTBB', bob);

    -- Explicit join times, so "longest-standing member" is clear.
    insert into public.suite_members (suite_id, user_id, role, joined_at) values
      (suite_a, carol, 'owner',  now() - interval '2 days'),
      (suite_a, alice, 'member', now() - interval '1 day'),
      (suite_b, bob,   'owner',  now() - interval '2 days');

    insert into public.statuses (user_id, status, note) values
      (alice, 'studying', 'exam tmrw'),
      (carol, 'home',     null),
      (bob,   'sleeping', 'tiptoe mode');

    insert into public.shopping_items (id, suite_id, name, added_by) values
      (alice_item, suite_a, 'oat milk',  alice),
      (bob_item,   suite_b, 'dish soap', bob);

    -- An item Bob already swiped away (hidden, 0003), so Alice can try un-hiding it.
    insert into public.shopping_items (id, suite_id, name, added_by, deleted_at) values
      (bob_hidden_item, suite_b, 'bin bags', bob, now());

    -- Photo deletes (tests 195, 199). Supabase blocks deleting rows from storage.objects with
    -- plain SQL (its trigger storage.protect_delete, error 42501), because that would leave
    -- the real file behind. Its Storage service switches this setting on when it deletes a
    -- file for the app, and so do we, so the tests check OUR delete rule (0016), not that
    -- block. Only for this transaction; and since everything here is rolled back, no file
    -- is ever really touched.
    perform set_config('storage.allow_delete_query', 'true', true);

    ---------------------------------------------------------------
    -- THE ATTEMPTS, in order.
    -- expect:
    --   'none'     must be stopped: 0 rows seen/changed, or "not allowed"
    --   'count:N'  must see exactly N rows (checks the walls aren't TOO tight)
    --   'ok'       must succeed (a normal thing the app needs to do)
    --   'error:X'  must fail with our own error code X
    --   'refused'  must be refused: "not allowed" (42501), a check rule
    --              (23514), "not on the list" (23503, a foreign key) or our
    --              own error (P0001). Zero rows isn't enough.
    ---------------------------------------------------------------
    for t in
      select * from (values
        -- A. Alice doing normal things (these SHOULD work) -----------
        (1,  'alice', 'sees her own profile',                     'count:1', $q$select count(*) from public.profiles where id = {alice}$q$),
        (2,  'alice', 'sees suitemate Carol''s profile',          'count:1', $q$select count(*) from public.profiles where id = {carol}$q$),
        (3,  'alice', 'sees her own suite',                       'count:1', $q$select count(*) from public.suites where id = {suite_a}$q$),
        (4,  'alice', 'sees both members of her suite',           'count:2', $q$select count(*) from public.suite_members where suite_id = {suite_a}$q$),
        (5,  'alice', 'sees Carol''s status',                     'count:1', $q$select count(*) from public.statuses where user_id = {carol}$q$),
        (6,  'alice', 'changes her own status',                   'ok',      $q$update public.statuses set status = 'home' where user_id = {alice}$q$),
        (7,  'alice', 'adds bread to her own suite''s list',      'ok',      $q$insert into public.shopping_items (suite_id, name) values ({suite_a}, 'test: bread')$q$),
        (8,  'alice', 'the bread is credited to her automatically','count:1', $q$select count(*) from public.shopping_items where name = 'test: bread' and added_by = {alice}$q$),

        -- B. Alice can see ONLY her suite, nothing else at all ------
        (10, 'alice', 'profiles visible in total = 2 (her + Carol)', 'count:2', $q$select count(*) from public.profiles$q$),
        (11, 'alice', 'statuses visible in total = 2',            'count:2', $q$select count(*) from public.statuses$q$),
        (12, 'alice', 'suites visible in total = 1',              'count:1', $q$select count(*) from public.suites$q$),
        (13, 'alice', 'suite members visible in total = 2',       'count:2', $q$select count(*) from public.suite_members$q$),
        (14, 'alice', 'list items visible in total = 2',          'count:2', $q$select count(*) from public.shopping_items$q$),

        -- B2. Hide and un-hide (0003_hide_list_items) -----------------
        (15, 'alice', 'hides oat milk on her suite''s list (swipe)', 'ok',      $q$update public.shopping_items set deleted_at = now() where id = {alice_item}$q$),
        (16, 'alice', 'oat milk is now hidden',                   'count:1', $q$select count(*) from public.shopping_items where id = {alice_item} and deleted_at is not null$q$),
        (17, 'alice', 'un-hides oat milk (undo)',                 'ok',      $q$update public.shopping_items set deleted_at = null where id = {alice_item}$q$),
        (18, 'alice', 'oat milk is back: same id, still credited to her', 'count:1', $q$select count(*) from public.shopping_items where id = {alice_item} and deleted_at is null and added_by = {alice}$q$),
        (19, 'alice', 'renames herself "Alice Smith" (a space in the middle is fine)', 'ok', $q$update public.profiles set name = 'Alice Smith' where id = {alice}$q$),

        -- B3. Spaces can't sneak past the length limits (review finding 5)
        (25, 'alice', 'pad her name with 5,000 spaces',           'refused', $q$update public.profiles set name = 'Alice' || repeat(' ', 5000) where id = {alice}$q$),
        (28, 'alice', 'add a list item padded with 5,000 spaces', 'refused', $q$insert into public.shopping_items (suite_id, name) values ({suite_a}, 'test: pad' || repeat(' ', 5000))$q$),
        (29, 'alice', 'rename her suite with 5,000 spaces of padding', 'refused', $q$update public.suites set name = 'Suite A' || repeat(' ', 5000) where id = {suite_a}$q$),

        -- B4. Only the owner manages the suite (review finding 1; Carol owns Suite A)
        (26, 'alice', 'plain member tries to make a new invite code', 'error:not_owner', $q$select public.reset_suite_code()$q$),
        (27, 'bob',   'owner tries to remove someone from ANOTHER suite (Alice)', 'error:not_in_suite', $q$select public.remove_member({alice})$q$),

        -- C. Alice snooping on Bob ----------------------------------
        (20, 'alice', 'read Bob''s profile',                      'none', $q$select count(*) from public.profiles where id = {bob}$q$),
        (21, 'alice', 'read Bob''s status',                       'none', $q$select count(*) from public.statuses where user_id = {bob}$q$),
        (22, 'alice', 'read Bob''s suite (and its invite code)',  'none', $q$select count(*) from public.suites where id = {suite_b}$q$),
        (23, 'alice', 'read Bob''s suite members',                'none', $q$select count(*) from public.suite_members where suite_id = {suite_b}$q$),
        (24, 'alice', 'read Bob''s suite''s list items',          'none', $q$select count(*) from public.shopping_items where suite_id = {suite_b}$q$),

        -- D. Alice messing with Bob's stuff -------------------------
        (30, 'alice', 'update Bob''s status',                     'none', $q$update public.statuses set status = 'out' where user_id = {bob}$q$),
        (31, 'alice', 'overwrite Bob''s status with an upsert',   'none', $q$insert into public.statuses (user_id, status) values ({bob}, 'out') on conflict (user_id) do update set status = excluded.status$q$),
        (32, 'alice', 'rename Bob''s profile',                    'none', $q$update public.profiles set name = 'hacked' where id = {bob}$q$),
        (33, 'alice', 'rename Bob''s suite',                      'none', $q$update public.suites set name = 'hacked' where id = {suite_b}$q$),
        (34, 'alice', 'add an item to Bob''s suite''s list',      'none', $q$insert into public.shopping_items (suite_id, name) values ({suite_b}, 'test: sneaky item')$q$),
        (35, 'alice', 'tick off Bob''s list item',                'none', $q$update public.shopping_items set done = true where id = {bob_item}$q$),
        (36, 'alice', 'delete Bob''s list item',                  'none', $q$delete from public.shopping_items where id = {bob_item}$q$),
        (37, 'alice', 'delete Bob''s profile',                    'none', $q$delete from public.profiles where id = {bob}$q$),
        (38, 'alice', 'hide Bob''s list item',                    'none', $q$update public.shopping_items set deleted_at = now() where id = {bob_item}$q$),
        (39, 'alice', 'un-hide Bob''s hidden list item',          'none', $q$update public.shopping_items set deleted_at = null where id = {bob_hidden_item}$q$),

        -- E. Alice faking who added something -----------------------
        (40, 'alice', 'add an item with added_by = Bob',          'none', $q$insert into public.shopping_items (suite_id, name, added_by) values ({suite_a}, 'test: framed', {bob})$q$),
        (41, 'alice', 'change her item''s added_by to Bob',       'none', $q$update public.shopping_items set added_by = {bob} where id = {alice_item}$q$),
        (42, 'alice', 'move her own item into Bob''s suite',      'none', $q$update public.shopping_items set suite_id = {suite_b} where id = {alice_item}$q$),

        -- E2. No real deletes, even on her own list (review finding 8; swipe = hide)
        (44, 'alice', 'really delete an item on her own suite''s list', 'none', $q$delete from public.shopping_items where id = {alice_item}$q$),

        -- E3. The 500-item list cap (review finding 3). Swiped items count
        --     until they're a day old, then they're deleted for good.
        (43, 'alice', 'add 501 items in one go',                  'refused', $q$insert into public.shopping_items (suite_id, name) select {suite_a}, 'test: flood ' || g from generate_series(1, 501) g$q$),
        (45, 'admin', 'fill Suite A''s list to 500, half of it swiped just now (setup)', 'ok',
             $q$insert into public.shopping_items (suite_id, name, added_by, deleted_at)
                select {suite_a}, 'test: filler ' || g, {carol}, case when g % 2 = 1 then now() end
                  from generate_series(1, greatest(1, 500 - (select count(*) from public.shopping_items where suite_id = {suite_a})::int)) g$q$),
        (46, 'alice', 'add item 501 to the full list',            'error:list_full', $q$insert into public.shopping_items (suite_id, name) values ({suite_a}, 'test: one too many')$q$),
        (47, 'admin', 'pretend 10 of the swiped items were swiped 2 days ago (setup)', 'ok',
             $q$update public.shopping_items set deleted_at = now() - interval '2 days'
                 where id in (select id from public.shopping_items
                               where suite_id = {suite_a} and name like 'test: filler%' and deleted_at is not null
                               limit 10)$q$),
        (48, 'alice', 'can add again (the old swiped items made room)', 'ok', $q$insert into public.shopping_items (suite_id, name) values ({suite_a}, 'test: room again')$q$),
        (49, 'admin', 'items swiped 2 days ago are deleted for good', 'count:0', $q$select count(*) from public.shopping_items where suite_id = {suite_a} and deleted_at < now() - interval '1 day'$q$),

        -- F. Alice going around the front door ----------------------
        (50, 'alice', 'insert herself into Bob''s suite_members directly', 'none', $q$insert into public.suite_members (suite_id, user_id) values ({suite_b}, {alice})$q$),
        (51, 'alice', 'make herself owner of her suite',          'none', $q$update public.suite_members set role = 'owner' where user_id = {alice}$q$),
        (52, 'alice', 'kick out Carol (her suite''s owner)',      'none', $q$delete from public.suite_members where user_id = {carol}$q$),
        (53, 'alice', 'kick Bob out of his own suite',            'none', $q$delete from public.suite_members where user_id = {bob}$q$),
        (54, 'alice', 'create a suite row directly',              'none', $q$insert into public.suites (name, code) values ('test: fake', 'TESTFK')$q$),
        (55, 'alice', 'join Bob''s suite with a wrong code',      'error:already_in_suite', $q$select public.join_suite('TESTXX')$q$),
        (56, 'alice', 'join Bob''s suite with the RIGHT code (already in a suite)', 'error:already_in_suite', $q$select public.join_suite('TESTBB')$q$),
        (57, 'alice', 'start a second suite',                     'error:already_in_suite', $q$select public.create_suite('test: second suite')$q$),
        (58, 'alice', 'Alice is still a plain member afterwards', 'count:1', $q$select count(*) from public.suite_members where user_id = {alice} and role = 'member' and suite_id = {suite_a}$q$),

        -- G. Casey, no suite yet: the join door itself --------------
        -- A wrong code gives back no suite (instead of an error), so the guess can be counted.
        (59, 'dana',  'guess 10 wrong codes, then try the RIGHT one', 'error:too_many_tries',
             $q$do $d$ begin
                  for i in 1..10 loop
                    begin perform public.join_suite('TESTXX'); exception when others then null; end;
                  end loop;
                  perform public.join_suite('TESTBB');
                end $d$$q$),
        (60, 'casey', 'join Bob''s suite with a wrong code',      'none',    $q$select count(*) from public.join_suite('TESTXX') j where j.id is not null$q$),
        (61, 'casey', 'peek at Bob''s suite before joining',      'none',    $q$select count(*) from public.suites where id = {suite_b}$q$),
        (62, 'casey', 'join with the right code, typed sloppily ("  testbb ")', 'ok', $q$select public.join_suite('  testbb ')$q$),
        (63, 'casey', 'now sees Bob''s status',                   'count:1', $q$select count(*) from public.statuses where user_id = {bob}$q$),
        (64, 'casey', 'still can''t see Alice''s status',         'none',    $q$select count(*) from public.statuses where user_id = {alice}$q$),

        -- G2. Bob (owner) removes Casey; her old code stops working (review finding 1)
        (65, 'bob',   'owner removes Casey from his suite',       'ok',      $q$select public.remove_member({casey})$q$),
        (66, 'casey', 'after removal, can''t see Bob''s status',  'none',    $q$select count(*) from public.statuses where user_id = {bob}$q$),
        (67, 'casey', 'tries to walk back in with the old code',  'none',    $q$select count(*) from public.join_suite('TESTBB') j where j.id is not null$q$),
        (68, 'bob',   'owner makes a new invite code',            'ok',      $q$select public.reset_suite_code()$q$),
        (69, 'alice', 'plain member tries to remove the owner',   'error:not_owner', $q$select public.remove_member({carol})$q$),

        -- H. Signed out (anon) --------------------------------------
        (70, 'anon',  'read all profiles',                        'none', $q$select count(*) from public.profiles$q$),
        (71, 'anon',  'read all statuses',                        'none', $q$select count(*) from public.statuses$q$),
        (72, 'anon',  'read all suites',                          'none', $q$select count(*) from public.suites$q$),
        (73, 'anon',  'read all suite members',                   'none', $q$select count(*) from public.suite_members$q$),
        (74, 'anon',  'read all list items',                      'none', $q$select count(*) from public.shopping_items$q$),
        (75, 'anon',  'add a list item',                          'none', $q$insert into public.shopping_items (suite_id, name) values ({suite_b}, 'test: anon item')$q$),
        (76, 'anon',  'join Bob''s suite with the right code',    'none', $q$select public.join_suite('TESTBB')$q$),
        (77, 'anon',  'create a suite',                           'none', $q$select public.create_suite('test: anon suite')$q$),
        (78, 'anon',  'call the private my_suite_id() helper',    'none', $q$select private.my_suite_id()$q$),
        (79, 'anon',  'hide a list item',                         'none', $q$update public.shopping_items set deleted_at = now() where id = {bob_item}$q$),

        -- I. Ownership handover (admin deletes accounts) ------------
        (80, 'admin', 'delete Carol''s account (Suite A''s owner)', 'ok',      $q$delete from auth.users where id = {carol}$q$),
        (81, 'admin', 'Alice was promoted to owner',              'count:1', $q$select count(*) from public.suite_members where user_id = {alice} and role = 'owner'$q$),
        (82, 'admin', 'Suite A''s created_by is now empty',       'count:1', $q$select count(*) from public.suites where id = {suite_a} and created_by is null$q$),
        (83, 'admin', 'delete Alice''s account (last member)',    'ok',      $q$delete from auth.users where id = {alice}$q$),
        (84, 'admin', 'empty Suite A was deleted',                'count:0', $q$select count(*) from public.suites where id = {suite_a}$q$),
        (85, 'admin', 'Suite A''s list went with it',             'count:0', $q$select count(*) from public.shopping_items where suite_id = {suite_a}$q$),

        -- J. More of finding 1 (Bob and Suite B are still here) -----
        (88, 'bob',   'owner tries to "remove" himself (that''s Leave)', 'error:use_leave', $q$select public.remove_member({bob})$q$),
        (89, 'admin', 'Suite B has a brand-new, proper code',     'count:1', $q$select count(*) from public.suites where id = {suite_b} and code <> 'TESTBB' and code ~ '^[A-HJ-NP-Z2-9]{6}$'$q$),

        -- K. "You were removed" notes (0008). Bob removed Casey back in test 65.
        (90, 'casey', 'reads her own note: removed from Suite B, with its name', 'count:1', $q$select count(*) from public.suite_removals where user_id = {casey} and suite_id = {suite_b} and suite_name = 'Suite B (test)'$q$),
        (91, 'casey', 'notes visible in total = 1 (only her own)', 'count:1', $q$select count(*) from public.suite_removals$q$),
        (92, 'bob',   'Bob, still in Suite B, CAN read her note (so his Home drops her live)', 'count:1', $q$select count(*) from public.suite_removals where user_id = {casey}$q$),
        (93, 'casey', 'writes a fake note for Bob',               'none', $q$insert into public.suite_removals (user_id, suite_id, suite_name) values ({bob}, {suite_b}, 'test: fake')$q$),
        (94, 'casey', 'edits her own note',                       'none', $q$update public.suite_removals set suite_name = 'test: edited' where user_id = {casey}$q$),
        (95, 'casey', 'deletes her own note',                     'none', $q$delete from public.suite_removals where user_id = {casey}$q$),
        (96, 'anon',  'read all removal notes',                   'none', $q$select count(*) from public.suite_removals$q$),
        (97, 'admin', 'notes are shared with live updates (Realtime)', 'count:1', $q$select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'suite_removals'$q$),
        (98, 'admin', 'Dana starts her own Suite C (setup)',      'ok',
             $q$with c as (insert into public.suites (name, code, created_by) values ('Suite C (test)', 'TESTCC', {dana}) returning id)
                insert into public.suite_members (suite_id, user_id, role) select id, {dana}, 'owner' from c$q$),
        (99, 'dana',  'a member of ANOTHER suite reads Casey''s note', 'none', $q$select count(*) from public.suite_removals$q$),

        -- L. Live joins and leaves (0009). Bob is alone in Suite B; Casey is in no suite.
        (100, 'admin', 'suites are shared with live updates (Realtime)', 'count:1', $q$select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'suites'$q$),
        (101, 'bob',   'sets his suite''s "members changed" time himself', 'none', $q$update public.suites set members_changed_at = now() where id = {suite_b}$q$),
        (102, 'admin', 'wind Suite B''s "members changed" time back to 2000 (setup)', 'ok', $q$update public.suites set members_changed_at = '2000-01-01' where id = {suite_b}$q$),
        (103, 'admin', 'Casey joins Suite B (setup)',             'ok',      $q$insert into public.suite_members (suite_id, user_id, role) values ({suite_b}, {casey}, 'member')$q$),
        (104, 'admin', 'joining stamped Suite B''s row (so Bob hears it live)', 'count:1', $q$select count(*) from public.suites where id = {suite_b} and members_changed_at > '2001-01-01'$q$),
        (105, 'admin', 'wind it back to 2000 again (setup)',      'ok',      $q$update public.suites set members_changed_at = '2000-01-01' where id = {suite_b}$q$),
        (106, 'casey', 'leaves Suite B',                          'ok',      $q$delete from public.suite_members where user_id = {casey}$q$),
        (107, 'admin', 'leaving stamped Suite B''s row too',       'count:1', $q$select count(*) from public.suites where id = {suite_b} and members_changed_at > '2001-01-01'$q$),
        (108, 'casey', 'once out, can''t read Suite B''s row (so she hears nothing more)', 'none', $q$select count(*) from public.suites where id = {suite_b}$q$),
        (109, 'dana',  'a member of ANOTHER suite reads Suite B''s row', 'none', $q$select count(*) from public.suites where id = {suite_b}$q$),

        -- M. Map locations (0010). Bob is alone in Suite B, Casey is in no suite, Dana owns Suite C.
        (110, 'admin', 'locations are shared with live updates (Realtime)', 'count:1', $q$select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'locations'$q$),
        (111, 'casey', 'shares her spot while in no suite',       'none',    $q$insert into public.locations (user_id, lat, lng) values ({casey}, 43.6612, -79.3965)$q$),
        (112, 'admin', 'Casey joins Suite B again (setup)',       'ok',      $q$insert into public.suite_members (suite_id, user_id, role) values ({suite_b}, {casey}, 'member')$q$),
        (113, 'bob',   'shares a very exact spot',                'ok',      $q$insert into public.locations (user_id, lat, lng) values ({bob}, 43.66123456, -79.39654321)$q$),
        (114, 'bob',   'it was saved rounded to ~10 m (4 decimal places)', 'count:1', $q$select count(*) from public.locations where user_id = {bob} and lat = 43.6612 and lng = -79.3965$q$),
        (115, 'bob',   'fakes his "updated" time',                'none',    $q$update public.locations set updated_at = '2000-01-01' where user_id = {bob}$q$),
        (116, 'admin', 'even the admin''s fake time gets replaced by the server''s clock (setup)', 'ok', $q$update public.locations set updated_at = '2000-01-01' where user_id = {bob}$q$),
        (117, 'admin', 'Bob''s "updated" time is the real time, not 2000', 'count:1', $q$select count(*) from public.locations where user_id = {bob} and updated_at > '2001-01-01'$q$),
        (118, 'casey', 'sees suitemate Bob''s spot',              'count:1', $q$select count(*) from public.locations where user_id = {bob}$q$),
        (119, 'casey', 'moves Bob''s pin',                        'none',    $q$update public.locations set lat = 0, lng = 0 where user_id = {bob}$q$),
        (120, 'casey', 'writes a spot as Bob',                    'none',    $q$insert into public.locations (user_id, lat, lng) values ({bob}, 0, 0)$q$),
        (121, 'casey', 'overwrites Bob''s spot with an upsert',   'none',    $q$insert into public.locations (user_id, lat, lng) values ({bob}, 0, 0) on conflict (user_id) do update set lat = excluded.lat, lng = excluded.lng$q$),
        (122, 'dana',  'a member of ANOTHER suite reads any spots', 'none',  $q$select count(*) from public.locations$q$),
        (123, 'anon',  'read all spots',                          'none',    $q$select count(*) from public.locations$q$),
        (124, 'anon',  'write a spot',                            'none',    $q$insert into public.locations (user_id, lat, lng) values ({bob}, 0, 0)$q$),
        (125, 'bob',   'saves a spot that isn''t on Earth (latitude 123)', 'refused', $q$update public.locations set lat = 123 where user_id = {bob}$q$),
        (126, 'bob',   'saves half a spot (longitude only)',      'refused', $q$update public.locations set lat = null where user_id = {bob}$q$),
        (127, 'bob',   'pauses sharing (wipes his spot)',         'ok',      $q$update public.locations set lat = null, lng = null where user_id = {bob}$q$),
        (128, 'casey', 'sees Bob''s row, now with no spot in it (so her map shows "not sharing" live)', 'count:1', $q$select count(*) from public.locations where user_id = {bob} and lat is null and lng is null$q$),
        (129, 'bob',   'really deletes his row (the app can''t: pause is an update)', 'none', $q$delete from public.locations where user_id = {bob}$q$),
        (130, 'casey', 'shares her own spot',                     'ok',      $q$insert into public.locations (user_id, lat, lng) values ({casey}, 43.6612, -79.3965)$q$),
        (131, 'casey', 'leaves Suite B',                          'ok',      $q$delete from public.suite_members where user_id = {casey}$q$),
        (132, 'admin', 'leaving deleted her spot',                'count:0', $q$select count(*) from public.locations where user_id = {casey}$q$),
        (133, 'admin', 'Casey leaving didn''t touch Bob''s row', 'count:1', $q$select count(*) from public.locations where user_id = {bob}$q$),

        -- N. The suite's home spot (0011). Bob owns Suite B, Alice is a plain member of Suite A,
        --    Casey is in no suite, Dana owns Suite C.
        (134, 'bob',   'owner sets his suite''s home spot (a very exact one)', 'ok', $q$select public.set_suite_home(43.66123456, -79.39654321)$q$),
        (135, 'bob',   'it was saved rounded to ~10 m (4 decimal places)', 'count:1', $q$select count(*) from public.suites where id = {suite_b} and home_lat = 43.6612 and home_lng = -79.3965$q$),
        (136, 'alice', 'plain member tries to set the home spot', 'error:not_owner', $q$select public.set_suite_home(0, 0)$q$),
        (137, 'casey', 'someone in no suite tries to set a home spot', 'error:not_owner', $q$select public.set_suite_home(0, 0)$q$),
        (138, 'anon',  'set a home spot',                         'refused', $q$select public.set_suite_home(0, 0)$q$),
        (139, 'bob',   'owner writes the home columns directly (skipping the function)', 'none', $q$update public.suites set home_lat = 0, home_lng = 0 where id = {suite_b}$q$),
        (140, 'bob',   'sets a home that isn''t on Earth (latitude 123)', 'error:bad_spot', $q$select public.set_suite_home(123, 0)$q$),
        (141, 'bob',   'sets half a home spot (longitude only)',  'error:bad_spot', $q$select public.set_suite_home(null, 0)$q$),
        (142, 'dana',  'another owner sets HER suite''s home',    'ok',      $q$select public.set_suite_home(1, 1)$q$),
        (143, 'admin', 'Dana''s home didn''t move Bob''s',         'count:1', $q$select count(*) from public.suites where id = {suite_b} and home_lat = 43.6612$q$),
        (144, 'bob',   'owner clears the home spot',              'ok',      $q$select public.set_suite_home(null, null)$q$),
        (145, 'admin', 'Suite B has no home spot now',            'count:1', $q$select count(*) from public.suites where id = {suite_b} and home_lat is null and home_lng is null$q$),

        -- O. Live profile changes (0012). Bob is alone in Suite B, Casey is in no suite, Dana owns
        --    Suite C. (Alice and Carol were deleted back in section I.)
        (146, 'admin', 'profiles are shared with live updates (Realtime)', 'count:1', $q$select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles'$q$),
        (147, 'admin', 'wind Bob''s profile "updated" time back to 2000 (setup)', 'ok', $q$update public.profiles set updated_at = '2000-01-01' where id = {bob}$q$),
        (148, 'bob',   'switches his colour to grey (the 7th swatch)', 'ok',    $q$update public.profiles set color = 'grey' where id = {bob}$q$),
        (149, 'admin', 'saving stamped Bob''s profile with the server''s clock', 'count:1', $q$select count(*) from public.profiles where id = {bob} and updated_at > '2001-01-01'$q$),
        (150, 'bob',   'fakes his own profile "updated" time',    'none',    $q$update public.profiles set updated_at = '2000-01-01' where id = {bob}$q$),
        (151, 'bob',   'picks a colour that isn''t one of the 7', 'refused', $q$update public.profiles set color = 'neon' where id = {bob}$q$),
        (152, 'bob',   'renames himself with 31 letters',         'refused', $q$update public.profiles set name = repeat('b', 31) where id = {bob}$q$),
        (153, 'admin', 'Casey joins Suite B again (setup)',       'ok',      $q$insert into public.suite_members (suite_id, user_id, role) values ({suite_b}, {casey}, 'member')$q$),
        (154, 'casey', 'sees suitemate Bob''s new colour',        'count:1', $q$select count(*) from public.profiles where id = {bob} and color = 'grey'$q$),
        (155, 'dana',  'a member of ANOTHER suite reads Bob''s profile', 'none', $q$select count(*) from public.profiles where id = {bob}$q$),
        (156, 'casey', 'recolours Bob',                           'none',    $q$update public.profiles set color = 'pink' where id = {bob}$q$),
        (157, 'anon',  'renames Bob',                             'none',    $q$update public.profiles set name = 'hacked' where id = {bob}$q$),

        -- P. Renaming the suite (0013). Bob owns Suite B and Casey is a plain member of it
        --    (since test 153). Dana owns Suite C.
        (158, 'bob',   'owner renames his suite',                 'ok',      $q$select public.rename_suite('The Den')$q$),
        (159, 'casey', 'suitemate sees the new name',             'count:1', $q$select count(*) from public.suites where id = {suite_b} and name = 'The Den'$q$),
        (160, 'bob',   'spaces at both ends are trimmed off',     'ok',      $q$select public.rename_suite('   Den 2   ')$q$),
        (161, 'admin', 'it was saved as "Den 2"',                 'count:1', $q$select count(*) from public.suites where id = {suite_b} and name = 'Den 2'$q$),
        (162, 'casey', 'plain member tries to rename the suite',  'error:not_owner', $q$select public.rename_suite('hacked')$q$),
        (163, 'casey', 'plain member renames it directly (skipping the function)', 'none', $q$update public.suites set name = 'hacked' where id = {suite_b}$q$),
        (164, 'bob',   'owner renames it directly (skipping the function)', 'none', $q$update public.suites set name = 'hacked' where id = {suite_b}$q$),
        (165, 'bob',   'renames it to just spaces',               'error:bad_name', $q$select public.rename_suite('     ')$q$),
        (166, 'bob',   'renames it with 41 letters',              'error:bad_name', $q$select public.rename_suite(repeat('d', 41))$q$),
        (167, 'anon',  'renames a suite',                         'refused', $q$select public.rename_suite('hacked')$q$),
        (168, 'dana',  'another owner renames HER suite',         'ok',      $q$select public.rename_suite('Dana''s place')$q$),
        (169, 'admin', 'Dana''s rename didn''t touch Suite B',    'count:1', $q$select count(*) from public.suites where id = {suite_b} and name = 'Den 2'$q$),

        -- Q. Emoji avatars (0014). Bob and Casey share Suite B, Dana is in Suite C.
        --    Only emoji on the list (private.avatar_emojis) are allowed.
        (170, 'bob',   'picks the fox emoji as his avatar',       'ok',      $q$update public.profiles set avatar_emoji = '🦊' where id = {bob}$q$),
        (171, 'casey', 'suitemate sees Bob''s fox',               'count:1', $q$select count(*) from public.profiles where id = {bob} and avatar_emoji = '🦊'$q$),
        (172, 'bob',   'picks words instead of an emoji',         'refused', $q$update public.profiles set avatar_emoji = 'lol' where id = {bob}$q$),
        (173, 'bob',   'picks two emoji at once',                 'refused', $q$update public.profiles set avatar_emoji = '🦊🦊' where id = {bob}$q$),
        (174, 'bob',   'picks a heart with the hidden "emoji style" mark (❤️, not on the list)', 'refused', $q$update public.profiles set avatar_emoji = '❤️' where id = {bob}$q$),
        (175, 'bob',   'picks a wave with a skin tone (👋🏽, two characters, not on the list)', 'refused', $q$update public.profiles set avatar_emoji = '👋🏽' where id = {bob}$q$),
        (176, 'admin', 'Bob still has his fox after all that',    'count:1', $q$select count(*) from public.profiles where id = {bob} and avatar_emoji = '🦊'$q$),
        (177, 'casey', 'gives Bob a different emoji',             'none',    $q$update public.profiles set avatar_emoji = '🐸' where id = {bob}$q$),
        (178, 'anon',  'gives Bob a different emoji',             'none',    $q$update public.profiles set avatar_emoji = '🐸' where id = {bob}$q$),
        (179, 'casey', 'adds her own word to the emoji list',     'none',    $q$insert into private.avatar_emojis (emoji) values ('lol')$q$),
        (180, 'bob',   'goes back to his initial (no emoji)',     'ok',      $q$update public.profiles set avatar_emoji = null where id = {bob}$q$),
        (181, 'dana',  'picks the cat emoji (her own avatar)',    'ok',      $q$update public.profiles set avatar_emoji = '🐱' where id = {dana}$q$),
        (182, 'bob',   'picks the middle finger (no emoji is censored: 0015)', 'ok', $q$update public.profiles set avatar_emoji = '🖕' where id = {bob}$q$),

        -- R. Profile photos in Storage (0016). Bob and Casey share Suite B, Dana is in Suite C.
        --    A photo upload = a new row in storage.objects; the app does it through Storage, which
        --    runs exactly these rules as the signed-in person. Size and file type are checked by
        --    Storage itself at upload, so here we only check the bucket is set up with them.
        (183, 'admin', 'the avatars bucket exists and is private', 'count:1', $q$select count(*) from storage.buckets where id = 'avatars' and public = false$q$),
        (184, 'admin', 'it takes at most 1 MB a file, JPEG only', 'count:1', $q$select count(*) from storage.buckets where id = 'avatars' and file_size_limit = 1048576 and allowed_mime_types = array['image/jpeg']$q$),
        (185, 'bob',   'uploads a photo into his own folder',     'ok',      $q$insert into storage.objects (bucket_id, name, owner_id) values ('avatars', {bob}::text || '/photo1.jpg', {bob}::text)$q$),
        (186, 'casey', 'suitemate sees Bob''s photo',             'count:1', $q$select count(*) from storage.objects where bucket_id = 'avatars' and name = {bob}::text || '/photo1.jpg'$q$),
        (187, 'dana',  'a member of ANOTHER suite sees any photos', 'none',  $q$select count(*) from storage.objects where bucket_id = 'avatars'$q$),
        (188, 'anon',  'sees any photos',                         'none',    $q$select count(*) from storage.objects where bucket_id = 'avatars'$q$),
        (189, 'anon',  'uploads a photo',                         'none',    $q$insert into storage.objects (bucket_id, name) values ('avatars', {bob}::text || '/anon.jpg')$q$),
        (190, 'casey', 'uploads a photo into Bob''s folder',      'none',    $q$insert into storage.objects (bucket_id, name, owner_id) values ('avatars', {bob}::text || '/framed.jpg', {casey}::text)$q$),
        (191, 'bob',   'uploads straight into the bucket (no folder)', 'none', $q$insert into storage.objects (bucket_id, name, owner_id) values ('avatars', 'loose.jpg', {bob}::text)$q$),
        (192, 'bob',   'uploads into a sub-folder of his folder', 'none',    $q$insert into storage.objects (bucket_id, name, owner_id) values ('avatars', {bob}::text || '/x/photo.jpg', {bob}::text)$q$),
        (193, 'bob',   'uploads a file that isn''t .jpg',         'none',    $q$insert into storage.objects (bucket_id, name, owner_id) values ('avatars', {bob}::text || '/photo.png', {bob}::text)$q$),
        (194, 'bob',   'overwrites his photo in place',           'none',    $q$update storage.objects set metadata = '{}' where bucket_id = 'avatars' and name = {bob}::text || '/photo1.jpg'$q$),
        (195, 'casey', 'deletes Bob''s photo',                    'none',    $q$delete from storage.objects where bucket_id = 'avatars' and name = {bob}::text || '/photo1.jpg'$q$),
        (196, 'bob',   'uploads a 2nd photo',                     'ok',      $q$insert into storage.objects (bucket_id, name, owner_id) values ('avatars', {bob}::text || '/photo2.jpg', {bob}::text)$q$),
        (197, 'bob',   'uploads a 3rd photo (the most allowed)',  'ok',      $q$insert into storage.objects (bucket_id, name, owner_id) values ('avatars', {bob}::text || '/photo3.jpg', {bob}::text)$q$),
        (198, 'bob',   'uploads a 4th photo (folder full)',       'none',    $q$insert into storage.objects (bucket_id, name, owner_id) values ('avatars', {bob}::text || '/photo4.jpg', {bob}::text)$q$),
        (199, 'bob',   'deletes his own 1st photo',               'ok',      $q$delete from storage.objects where bucket_id = 'avatars' and name = {bob}::text || '/photo1.jpg'$q$),
        (200, 'bob',   'can upload again (deleting made room)',   'ok',      $q$insert into storage.objects (bucket_id, name, owner_id) values ('avatars', {bob}::text || '/photo4.jpg', {bob}::text)$q$),
        (201, 'bob',   'makes photo 4 his profile photo',         'ok',      $q$update public.profiles set avatar_path = {bob}::text || '/photo4.jpg' where id = {bob}$q$),
        (202, 'casey', 'suitemate sees which photo is Bob''s',    'count:1', $q$select count(*) from public.profiles where id = {bob} and avatar_path = {bob}::text || '/photo4.jpg'$q$),
        (203, 'bob',   'points his profile photo at Casey''s folder', 'refused', $q$update public.profiles set avatar_path = {casey}::text || '/photo.jpg' where id = {bob}$q$),
        (204, 'bob',   'points it outside his folder with "../"', 'refused', $q$update public.profiles set avatar_path = {bob}::text || '/../secret.jpg' where id = {bob}$q$),
        (205, 'casey', 'changes Bob''s profile photo',            'none',    $q$update public.profiles set avatar_path = null where id = {bob}$q$),
        (206, 'casey', 'leaves Suite B',                          'ok',      $q$delete from public.suite_members where user_id = {casey}$q$),
        (207, 'casey', 'once out, can''t see Bob''s photos',      'none',    $q$select count(*) from storage.objects where bucket_id = 'avatars'$q$),

        -- T. Deleting accounts (Profile phase 2). Only the delete-account Edge Function can,
        --    with the secret key, and only for whoever called it. Straight SQL can't.
        (208, 'bob',   'deletes Casey''s login with SQL',         'none',    $q$delete from auth.users where id = {casey}$q$),
        (209, 'bob',   'deletes his own login with SQL',          'none',    $q$delete from auth.users where id = {bob}$q$),
        (210, 'anon',  'deletes Bob''s login with SQL',           'none',    $q$delete from auth.users where id = {bob}$q$),

        -- U. Push tokens (0017_push_tokens.sql). Nobody touches the table directly; the three
        --    functions only ever act on whoever is signed in.
        (211, 'bob',   'saves his phone''s push token',           'ok',      $q$select public.save_push_token('ExponentPushToken[test-bob-1]')$q$),
        (212, 'admin', 'it''s saved as Bob''s',                   'count:1', $q$select count(*) from public.push_tokens where token = 'ExponentPushToken[test-bob-1]' and user_id = {bob}$q$),
        (213, 'bob',   'reads the push token table (even his own)', 'none',  $q$select count(*) from public.push_tokens$q$),
        (214, 'casey', 'reads Bob''s push tokens',                'none',    $q$select count(*) from public.push_tokens where user_id = {bob}$q$),
        (215, 'casey', 'writes a token straight in as Bob',       'none',    $q$insert into public.push_tokens (token, user_id) values ('ExponentPushToken[test-framed]', {bob})$q$),
        (216, 'casey', 'deletes Bob''s tokens straight from the table', 'none', $q$delete from public.push_tokens where user_id = {bob}$q$),
        (217, 'casey', 'asks forget_push_token to forget Bob''s phone', 'ok', $q$select public.forget_push_token('ExponentPushToken[test-bob-1]')$q$),
        (218, 'admin', '...but Bob''s phone is still saved',      'count:1', $q$select count(*) from public.push_tokens where token = 'ExponentPushToken[test-bob-1]' and user_id = {bob}$q$),
        (219, 'bob',   'saves something that isn''t a token',     'error:bad_token', $q$select public.save_push_token('hello')$q$),
        (220, 'bob',   'saves a token 5,000 letters long',        'error:bad_token', $q$select public.save_push_token('ExponentPushToken[' || repeat('a', 5000) || ']')$q$),
        (221, 'anon',  'saves a push token',                      'none',    $q$select public.save_push_token('ExponentPushToken[test-anon]')$q$),
        (222, 'anon',  'forgets everyone''s push tokens',         'none',    $q$select public.forget_all_my_push_tokens()$q$),
        (223, 'casey', 'signs in on Bob''s old phone (same token)', 'ok',    $q$select public.save_push_token('ExponentPushToken[test-bob-1]')$q$),
        (224, 'admin', 'that phone is now Casey''s, not Bob''s',  'count:1', $q$select count(*) from public.push_tokens where token = 'ExponentPushToken[test-bob-1]' and user_id = {casey}$q$),
        (225, 'bob',   'saves 11 phones',                         'ok',      $q$select public.save_push_token('ExponentPushToken[test-bob-phone-' || i || ']') from generate_series(1, 11) as i$q$),
        (226, 'admin', 'Bob is kept to 10 phones',                'count:10', $q$select count(*) from public.push_tokens where user_id = {bob}$q$),
        (227, 'bob',   'signs out everywhere (forgets all his phones)', 'ok', $q$select public.forget_all_my_push_tokens()$q$),
        (228, 'admin', 'Bob has no phones left, Casey keeps hers', 'count:1', $q$select count(*) from public.push_tokens where user_id in ({bob}, {casey})$q$),
        (229, 'admin', 'Casey''s account is deleted (setup)',     'ok',      $q$delete from auth.users where id = {casey}$q$),
        (230, 'admin', 'her phone went with it',                  'count:0', $q$select count(*) from public.push_tokens where token = 'ExponentPushToken[test-bob-1]'$q$),

        -- V. The ping queue (0018_ping_queue.sql). Alice, Carol and Casey were deleted earlier
        --    (tests 80, 83, 229): only Bob (alone in Suite B) and Dana (Suite C) are left, so Dana
        --    moves into Suite B first. This whole script is ONE transaction, so now() is the same
        --    moment in every test ("due 10 s from now" is exact).
        --    The app saves a status as a plain update (or an insert, the first time), never an
        --    upsert: see test 272 for why.
        (231, 'bob',   'reads the ping queue (even his own row)', 'none',    $q$select count(*) from public.ping_queue$q$),
        (232, 'anon',  'reads the ping queue',                    'none',    $q$select count(*) from public.ping_queue$q$),
        (233, 'bob',   'queues a fake ping as Dana, straight into the table', 'none', $q$insert into public.ping_queue (user_id, status, send_after) values ({dana}, 'home', now())$q$),
        (234, 'bob',   'cancels his own pings directly',          'none',    $q$update public.ping_queue set send_after = null where user_id = {bob}$q$),
        (235, 'bob',   'empties the ping queue',                  'none',    $q$delete from public.ping_queue$q$),
        (236, 'admin', 'Dana leaves Suite C (setup)',             'ok',      $q$delete from public.suite_members where user_id = {dana}$q$),
        (237, 'admin', 'Dana joins Bob''s Suite B (setup)',       'ok',      $q$insert into public.suite_members (suite_id, user_id, role) values ({suite_b}, {dana}, 'member')$q$),
        (238, 'dana',  'sets her first status the app''s way (insert, "Let the suite know" on)', 'ok', $q$insert into public.statuses (user_id, status, ends_at, note, let_suite_know) values ({dana}, 'hang', null, null, true) returning status, ends_at, note, updated_at$q$),
        (239, 'admin', 'Dana''s "down to hang" waits 10 s to be sent (0022)', 'count:1', $q$select count(*) from public.ping_queue where user_id = {dana} and status = 'hang' and send_after = now() + interval '10 seconds'$q$),

        --    Debounce: three quick changes = one row, for the last one.
        (240, 'dana',  'changes to studying (the app''s way: update + read back)', 'ok', $q$update public.statuses set status = 'studying', ends_at = null, note = null, let_suite_know = true where user_id = {dana} returning status, ends_at, note, updated_at$q$),
        (241, 'dana',  '...then guests over',                     'ok',      $q$update public.statuses set status = 'guests' where user_id = {dana}$q$),
        (242, 'dana',  '...then sleeping',                        'ok',      $q$update public.statuses set status = 'sleeping' where user_id = {dana}$q$),
        (243, 'admin', 'Dana has ONE queued ping, not three',     'count:1', $q$select count(*) from public.ping_queue where user_id = {dana}$q$),
        (244, 'admin', '...for sleeping, due 10 s from now',      'count:1', $q$select count(*) from public.ping_queue where user_id = {dana} and status = 'sleeping' and send_after = now() + interval '10 seconds'$q$),

        --    The sender: no direct way in at all since 0023 (only claim_due_pings, tests 274+).
        (245, 'sender', 'reads Dana''s waiting ping directly',    'none',    $q$select count(*) from public.ping_queue where user_id = {dana} and send_after is not null$q$),
        (419, 'sender', 'marks it sent directly',                 'none',    $q$update public.ping_queue set sent_status = status, sent_ends_at = ends_at, send_after = null where user_id = {dana}$q$),
        (246, 'admin', 'marks it sent (setup: what claim_due_pings does)', 'ok', $q$update public.ping_queue set sent_status = status, sent_ends_at = ends_at, send_after = null where user_id = {dana}$q$),
        (247, 'sender', 'rewrites what Dana''s ping says',        'refused', $q$update public.ping_queue set status = 'out' where user_id = {dana}$q$),
        (248, 'sender', 'adds a ping of its own',                 'none',    $q$insert into public.ping_queue (user_id, status, send_after) values ({bob}, 'home', now())$q$),
        (249, 'sender', 'deletes Dana''s row',                    'none',    $q$delete from public.ping_queue where user_id = {dana}$q$),

        --    Repeats: Dana was last pinged "sleeping" (no end time).
        (250, 'dana',  'changes to home',                         'ok',      $q$update public.statuses set status = 'home' where user_id = {dana}$q$),
        (251, 'admin', 'a "home" ping is waiting',                'count:1', $q$select count(*) from public.ping_queue where user_id = {dana} and status = 'home' and send_after is not null$q$),
        (252, 'dana',  '...and back to sleeping within 10 s',     'ok',      $q$update public.statuses set status = 'sleeping' where user_id = {dana}$q$),
        (253, 'admin', 'nothing to send: the suite already heard "sleeping"', 'count:1', $q$select count(*) from public.ping_queue where user_id = {dana} and status = 'sleeping' and send_after is null$q$),
        (254, 'admin', 'pretend her last ping was "studying, until an hour ago" (setup)', 'ok', $q$update public.ping_queue set sent_status = 'studying', sent_ends_at = now() - interval '1 hour' where user_id = {dana}$q$),
        (255, 'dana',  'changes to studying again',               'ok',      $q$update public.statuses set status = 'studying' where user_id = {dana}$q$),
        (256, 'admin', 'queued: that old "studying" had run out, so it''s news', 'count:1', $q$select count(*) from public.ping_queue where user_id = {dana} and status = 'studying' and send_after is not null$q$),

        --    "Let the suite know" off.
        (257, 'dana',  'goes out quietly, while "studying" is still waiting', 'ok', $q$update public.statuses set status = 'out', let_suite_know = false where user_id = {dana}$q$),
        (258, 'admin', 'the waiting "studying" ping is cancelled', 'count:0', $q$select count(*) from public.ping_queue where user_id = {dana} and send_after is not null$q$),
        (259, 'bob',   'changes to home quietly',                 'ok',      $q$update public.statuses set status = 'home', let_suite_know = false where user_id = {bob}$q$),
        (260, 'admin', 'nothing queued for Bob',                  'count:0', $q$select count(*) from public.ping_queue where user_id = {bob}$q$),
        (261, 'admin', 'Bob''s status saved "quiet"',             'count:1', $q$select count(*) from public.statuses where user_id = {bob} and let_suite_know = false$q$),

        --    Same status / ran out / admin edits: never a ping.
        (262, 'bob',   'turns "Let the suite know" back on, same status', 'ok', $q$update public.statuses set let_suite_know = true where user_id = {bob}$q$),
        (263, 'bob',   'his status runs out (end time in the past)', 'ok',   $q$update public.statuses set ends_at = now() - interval '1 minute' where user_id = {bob}$q$),
        (264, 'bob',   'keeps going for an hour (same status)',   'ok',      $q$update public.statuses set ends_at = now() + interval '1 hour' where user_id = {bob}$q$),
        (265, 'admin', 'changes Bob''s status from the dashboard', 'ok',     $q$update public.statuses set status = 'out' where user_id = {bob}$q$),
        (266, 'admin', 'still nothing queued for Bob',            'count:0', $q$select count(*) from public.ping_queue where user_id = {bob}$q$),
        (267, 'bob',   'a real change: studying, out loud',       'ok',      $q$update public.statuses set status = 'studying' where user_id = {bob}$q$),
        (268, 'admin', 'NOW Bob has a ping waiting (so 266 wasn''t luck)', 'count:1', $q$select count(*) from public.ping_queue where user_id = {bob} and status = 'studying' and send_after is not null$q$),

        --    "Let the suite know" is write-only: nobody can tell who changed quietly.
        (269, 'dana',  'reads suitemate Bob''s "Let the suite know"', 'none', $q$select count(*) from public.statuses where user_id = {bob} and let_suite_know = false$q$),
        (270, 'dana',  'still reads every column the app uses (hers + Bob''s)', 'count:2', $q$select count(*) from (select user_id, status, ends_at, note, updated_at from public.statuses) s$q$),
        (271, 'dana',  'can''t get her own "Let the suite know" back either', 'none', $q$update public.statuses set status = 'home' where user_id = {dana} returning let_suite_know$q$),
        (272, 'dana',  'an UPSERT that sets it is refused (it reads it back via EXCLUDED: why the app doesn''t upsert)', 'refused', $q$insert into public.statuses (user_id, status, let_suite_know) values ({dana}, 'home', true) on conflict (user_id) do update set status = excluded.status, let_suite_know = excluded.let_suite_know$q$),
        (273, 'dana',  'the older app''s upsert (without it) still works', 'ok', $q$insert into public.statuses (user_id, status, ends_at, note) values ({dana}, 'home', null, null) on conflict (user_id) do update set status = excluded.status, ends_at = excluded.ends_at, note = excluded.note returning status, ends_at, note, updated_at$q$),

        -- W. Sending pings (0019_send_pings.sql + 0020_send_pings_cron.sql). Still Bob and Dana,
        --    both in Suite B. Bob's "studying" (267) is waiting; Dana's last change was quiet.
        --    "(setup)" lines make a ping due by moving its send_after into the past: in one
        --    transaction now() never moves, so nothing ever becomes due by itself.
        --    Nothing here really sends: pg_net only sends after a commit, and this rolls back.
        (274, 'bob',   'claims the due pings himself',            'none',    $q$select count(*) from public.claim_due_pings()$q$),
        (275, 'anon',  'claims the due pings',                    'none',    $q$select count(*) from public.claim_due_pings()$q$),
        (276, 'dana',  'deletes phones as if Expo said they''re dead', 'none', $q$select public.forget_dead_push_tokens(array['ExponentPushToken[test-bob-1]'], now())$q$),
        (277, 'bob',   'wakes up the sender himself',             'none',    $q$select private.kick_send_pings()$q$),
        (278, 'dana',  'saves her phone',                         'ok',      $q$select public.save_push_token('ExponentPushToken[test-dana-1]')$q$),
        (279, 'bob',   'saves his phone',                         'ok',      $q$select public.save_push_token('ExponentPushToken[test-bob-2]')$q$),
        (280, 'sender', 'finds nothing before its 10 s are up',   'count:0', $q$select count(*) from public.claim_due_pings()$q$),
        (281, 'admin', 'Bob''s ping is now due (setup)',          'ok',      $q$update public.ping_queue set send_after = now() - interval '1 second' where user_id = {bob}$q$),
        (282, 'sender', 'claims it: "Bob, studying", for Dana''s phone only (never Bob''s own)', 'count:1', $q$select count(*) from public.claim_due_pings() c where c.user_id = {bob} and c.name = 'Bob' and c.status = 'studying' and c.skip_reason is null and c.tokens = array['ExponentPushToken[test-dana-1]']$q$),
        (283, 'admin', 'it''s marked sent, and "studying" remembered', 'count:1', $q$select count(*) from public.ping_queue where user_id = {bob} and send_after is null and sent_status = 'studying'$q$),
        (284, 'sender', 'a second run finds nothing (no double send)', 'count:0', $q$select count(*) from public.claim_due_pings()$q$),
        (285, 'sender', 'reads the push token table directly',    'none',    $q$select count(*) from public.push_tokens$q$),

        --    Sleep time: no pings to someone whose own status is Sleeping.
        (286, 'dana',  'goes to sleep, quietly',                  'ok',      $q$update public.statuses set status = 'sleeping', ends_at = null, let_suite_know = false where user_id = {dana}$q$),
        (287, 'bob',   'changes to home, out loud',               'ok',      $q$update public.statuses set status = 'home' where user_id = {bob}$q$),
        (288, 'admin', 'Bob''s ping is due (setup)',              'ok',      $q$update public.ping_queue set send_after = now() - interval '1 second' where user_id = {bob}$q$),
        (289, 'sender', 'Dana''s asleep: Bob''s ping goes to nobody', 'count:1', $q$select count(*) from public.claim_due_pings() c where c.user_id = {bob} and c.skip_reason is null and c.tokens = '{}'$q$),
        (290, 'dana',  'her sleep runs out (end time in the past)', 'ok',    $q$update public.statuses set ends_at = now() - interval '1 minute' where user_id = {dana}$q$),
        (291, 'bob',   'goes out, out loud',                      'ok',      $q$update public.statuses set status = 'out' where user_id = {bob}$q$),
        (292, 'admin', 'Bob''s ping is due (setup)',              'ok',      $q$update public.ping_queue set send_after = now() - interval '1 second' where user_id = {bob}$q$),
        (293, 'sender', 'a Sleeping that ran out counts as awake: Dana gets it', 'count:1', $q$select count(*) from public.claim_due_pings() c where c.user_id = {bob} and c.tokens = array['ExponentPushToken[test-dana-1]']$q$),

        --    Skipped, and the "last pinged" memory forgotten.
        (294, 'bob',   '"down to hang", already over by send time', 'ok',    $q$update public.statuses set status = 'hang', ends_at = now() - interval '1 second' where user_id = {bob}$q$),
        (295, 'admin', 'Bob''s ping is due (setup)',              'ok',      $q$update public.ping_queue set send_after = now() - interval '1 second' where user_id = {bob}$q$),
        (296, 'sender', 'skips it: ran out, sent to nobody',      'count:1', $q$select count(*) from public.claim_due_pings() c where c.user_id = {bob} and c.skip_reason = 'ran_out' and c.tokens = '{}'$q$),
        (297, 'admin', 'not waiting any more, and nothing remembered as sent', 'count:1', $q$select count(*) from public.ping_queue where user_id = {bob} and send_after is null and sent_status is null$q$),
        (298, 'bob',   'changes to home, out loud',               'ok',      $q$update public.statuses set status = 'home', ends_at = null where user_id = {bob}$q$),
        (299, 'admin', 'Bob''s ping is due (setup)',              'ok',      $q$update public.ping_queue set send_after = now() - interval '1 second' where user_id = {bob}$q$),
        (300, 'admin', 'Bob leaves Suite B before it''s sent (setup)', 'ok', $q$delete from public.suite_members where user_id = {bob}$q$),
        (301, 'sender', 'skips it: Bob has no suite any more',    'count:1', $q$select count(*) from public.claim_due_pings() c where c.user_id = {bob} and c.skip_reason = 'no_suite' and c.tokens = '{}'$q$),

        --    Dead phones.
        (302, 'sender', 'Expo says Dana''s phone is dead, but she re-saved it since: kept', 'count:1', $q$select count(*) from public.forget_dead_push_tokens(array['ExponentPushToken[test-dana-1]'], now() - interval '1 minute') as f(n) where n = 0$q$),
        (303, 'admin', 'Dana''s phone is still saved',            'count:1', $q$select count(*) from public.push_tokens where token = 'ExponentPushToken[test-dana-1]'$q$),
        (304, 'sender', 'Expo says it''s dead, not re-saved since: deleted', 'count:1', $q$select count(*) from public.forget_dead_push_tokens(array['ExponentPushToken[test-dana-1]'], now()) as f(n) where n = 1$q$),
        (305, 'admin', 'Dana''s phone is gone',                   'count:0', $q$select count(*) from public.push_tokens where token = 'ExponentPushToken[test-dana-1]'$q$),

        --    Cron: every 5 s (0022), and a web request only when something is due.
        (306, 'admin', 'the send-pings job runs every 5 seconds', 'count:1', $q$select count(*) from cron.job where jobname = 'send-pings' and schedule = '5 seconds' and active$q$),
        (307, 'admin', 'the kick runs with nothing due (setup)',  'ok',      $q$select private.kick_send_pings()$q$),
        (308, 'admin', '...and makes no web request',             'count:0', $q$select count(*) from net.http_request_queue where url like '%/functions/v1/send-pings'$q$),
        (309, 'dana',  'changes to home, out loud',               'ok',      $q$update public.statuses set status = 'home', ends_at = null, let_suite_know = true where user_id = {dana}$q$),
        (310, 'admin', 'Dana''s ping is due (setup)',             'ok',      $q$update public.ping_queue set send_after = now() - interval '1 second' where user_id = {dana}$q$),
        (311, 'admin', 'the kick runs with a ping due (setup)',   'ok',      $q$select private.kick_send_pings()$q$),
        (312, 'admin', '...and calls send-pings with our secret header', 'count:1', $q$select count(*) from net.http_request_queue where url like '%/functions/v1/send-pings' and headers ? 'x-den-secret'$q$),

        --    Stale: due for over 5 minutes (cron was down, or leftovers from testing) = old news.
        (313, 'admin', 'Dana''s ping has been due for 10 minutes (setup)', 'ok', $q$update public.ping_queue set send_after = now() - interval '10 minutes' where user_id = {dana}$q$),
        (314, 'sender', 'skips it as stale, sent to nobody',      'count:1', $q$select count(*) from public.claim_due_pings() c where c.user_id = {dana} and c.skip_reason = 'stale' and c.tokens = '{}'$q$),

        --    Deleting an account takes its queue row with it.
        (315, 'admin', 'Dana has a queue row (setup check)',      'count:1', $q$select count(*) from public.ping_queue where user_id = {dana}$q$),
        (316, 'admin', 'Dana''s account is deleted (setup)',      'ok',      $q$delete from auth.users where id = {dana}$q$),
        (317, 'admin', 'her queue row went with it (cascade)',    'count:0', $q$select count(*) from public.ping_queue where user_id = {dana}$q$),

        -- X. Notification settings (0021_notification_settings.sql).
        --    X1. "Is it quiet hours?" on its own, at fixed moments. 2026-12-08 is a Tuesday;
        --        Toronto is UTC-5 in December. Nights: 0 = Sunday … 6 = Saturday.
        (318, 'admin', 'quiet: Tue 11:30 pm, 11 pm–8 am, Tuesdays → quiet', 'count:1', $q$select count(*) from (select 1) x where private.in_quiet_hours('2026-12-08 23:30-05', 'America/Toronto', '23:00', '08:00', '{2}')$q$),
        (319, 'admin', 'quiet: Wed 2 am still counts as TUESDAY night (the night it starts)', 'count:1', $q$select count(*) from (select 1) x where private.in_quiet_hours('2026-12-09 02:00-05', 'America/Toronto', '23:00', '08:00', '{2}')$q$),
        (320, 'admin', 'quiet: Wed 2 am with only Wednesdays picked → not quiet', 'count:0', $q$select count(*) from (select 1) x where private.in_quiet_hours('2026-12-09 02:00-05', 'America/Toronto', '23:00', '08:00', '{3}')$q$),
        (321, 'admin', 'quiet: Wed 11:30 pm with only Tuesdays picked → not quiet', 'count:0', $q$select count(*) from (select 1) x where private.in_quiet_hours('2026-12-09 23:30-05', 'America/Toronto', '23:00', '08:00', '{2}')$q$),
        (322, 'admin', 'quiet: 7:59 am, every night → quiet', 'count:1', $q$select count(*) from (select 1) x where private.in_quiet_hours('2026-12-09 07:59-05', 'America/Toronto', '23:00', '08:00', '{0,1,2,3,4,5,6}')$q$),
        (323, 'admin', 'quiet: 8:00 am exactly → over (the end isn''t included)', 'count:0', $q$select count(*) from (select 1) x where private.in_quiet_hours('2026-12-09 08:00-05', 'America/Toronto', '23:00', '08:00', '{0,1,2,3,4,5,6}')$q$),
        (324, 'admin', 'quiet: 10:59 pm, every night → not yet', 'count:0', $q$select count(*) from (select 1) x where private.in_quiet_hours('2026-12-08 22:59-05', 'America/Toronto', '23:00', '08:00', '{0,1,2,3,4,5,6}')$q$),
        (325, 'admin', 'quiet: Sun 3 am counts as SATURDAY night (the week wraps too)', 'count:1', $q$select count(*) from (select 1) x where private.in_quiet_hours('2026-12-13 03:00-05', 'America/Toronto', '23:00', '08:00', '{6}')$q$),
        (326, 'admin', 'quiet: Sun 3 am with only Sundays picked → not quiet', 'count:0', $q$select count(*) from (select 1) x where private.in_quiet_hours('2026-12-13 03:00-05', 'America/Toronto', '23:00', '08:00', '{0}')$q$),
        (327, 'admin', 'quiet: same-day hours, 1–5 pm, Tue 2 pm → quiet', 'count:1', $q$select count(*) from (select 1) x where private.in_quiet_hours('2026-12-08 14:00-05', 'America/Toronto', '13:00', '17:00', '{2}')$q$),
        (328, 'admin', 'quiet: same-day hours, 1–5 pm, Tue 6 pm → not quiet', 'count:0', $q$select count(*) from (select 1) x where private.in_quiet_hours('2026-12-08 18:00-05', 'America/Toronto', '13:00', '17:00', '{2}')$q$),
        (329, 'admin', 'quiet: uses THEIR zone: 04:30 UTC = Tue 11:30 pm in Toronto → quiet', 'count:1', $q$select count(*) from (select 1) x where private.in_quiet_hours('2026-12-09 04:30+00', 'America/Toronto', '23:00', '08:00', '{0,1,2,3,4,5,6}')$q$),
        (330, 'admin', '...the same moment is Wed 1:30 pm in Tokyo → not quiet', 'count:0', $q$select count(*) from (select 1) x where private.in_quiet_hours('2026-12-09 04:30+00', 'Asia/Tokyo', '23:00', '08:00', '{0,1,2,3,4,5,6}')$q$),
        (331, 'admin', 'quiet: unknown zone → never quiet (no crash)', 'count:0', $q$select count(*) from (select 1) x where private.in_quiet_hours('2026-12-08 23:30-05', 'Mars/Olympus', '23:00', '08:00', '{0,1,2,3,4,5,6}')$q$),
        (332, 'admin', 'quiet: no zone saved → never quiet', 'count:0', $q$select count(*) from (select 1) x where private.in_quiet_hours('2026-12-08 23:30-05', null, '23:00', '08:00', '{0,1,2,3,4,5,6}')$q$),
        (333, 'admin', 'quiet: no nights picked → never quiet', 'count:0', $q$select count(*) from (select 1) x where private.in_quiet_hours('2026-12-08 23:30-05', 'America/Toronto', '23:00', '08:00', '{}')$q$),

        --    X2. Setup: Suite D with Erin (owner), Finn and Gus, each with a phone.
        (334, 'admin', 'Erin, Finn and Gus sign up (setup)',      'ok',      $q$insert into auth.users (id, email, aud, role) values ({erin}, 'erin@den.test', 'authenticated', 'authenticated'), ({finn}, 'finn@den.test', 'authenticated', 'authenticated'), ({gus}, 'gus@den.test', 'authenticated', 'authenticated')$q$),
        (335, 'admin', '...make their profiles (setup)',          'ok',      $q$insert into public.profiles (id, name, color) values ({erin}, 'Erin', 'mint'), ({finn}, 'Finn', 'sky'), ({gus}, 'Gus', 'peach')$q$),
        (336, 'admin', '...Suite D (setup)',                      'ok',      $q$insert into public.suites (id, name, code, created_by) values ({suite_d}, 'Suite D (test)', 'TESTDD', {erin})$q$),
        (337, 'admin', '...and all three move in (setup)',        'ok',      $q$insert into public.suite_members (suite_id, user_id, role) values ({suite_d}, {erin}, 'owner'), ({suite_d}, {finn}, 'member'), ({suite_d}, {gus}, 'member')$q$),
        (338, 'finn',  'saves his phone',                         'ok',      $q$select public.save_push_token('ExponentPushToken[test-finn-1]')$q$),
        (339, 'gus',   'saves his phone',                         'ok',      $q$select public.save_push_token('ExponentPushToken[test-gus-1]')$q$),

        --    X3. My switches: only mine, and only sensible values.
        (340, 'finn',  'has no settings row yet (= all defaults)', 'count:0', $q$select count(*) from public.notification_prefs$q$),
        (341, 'finn',  'saves his first switch the app''s way (insert)', 'ok', $q$insert into public.notification_prefs (user_id, ping_home, time_zone) values ({finn}, false, 'America/Toronto') returning *$q$),
        (342, 'finn',  'flips another one (update)',              'ok',      $q$update public.notification_prefs set ping_out = false where user_id = {finn} returning *$q$),
        (343, 'finn',  'sees his own row, defaults filled in',    'count:1', $q$select count(*) from public.notification_prefs where user_id = {finn} and pings_on and sleep_time and not quiet_on and quiet_from = '23:00' and quiet_until = '08:00' and quiet_nights = '{0,1,2,3,4,5,6}' and not ping_home$q$),
        (344, 'erin',  'reads Finn''s switches',                  'none',    $q$select count(*) from public.notification_prefs where user_id = {finn}$q$),
        (345, 'erin',  'changes Finn''s switches',                'none',    $q$update public.notification_prefs set pings_on = false where user_id = {finn}$q$),
        (346, 'erin',  'makes a settings row for Gus',            'refused', $q$insert into public.notification_prefs (user_id, pings_on) values ({gus}, false)$q$),
        (347, 'finn',  'hands his row to Gus',                    'refused', $q$update public.notification_prefs set user_id = {gus} where user_id = {finn}$q$),
        (348, 'finn',  'deletes his row',                         'none',    $q$delete from public.notification_prefs where user_id = {finn}$q$),
        (349, 'anon',  'reads anyone''s switches',                'none',    $q$select count(*) from public.notification_prefs$q$),
        (350, 'sender', 'reads the switches table directly',      'none',    $q$select count(*) from public.notification_prefs$q$),
        (351, 'finn',  'saves a made-up time zone',               'refused', $q$update public.notification_prefs set time_zone = 'Mars/Olympus' where user_id = {finn}$q$),
        (352, 'finn',  'quiet hours that start and end at the same time', 'refused', $q$update public.notification_prefs set quiet_from = '23:00', quiet_until = '23:00' where user_id = {finn}$q$),
        (353, 'finn',  'a night numbered 7',                      'refused', $q$update public.notification_prefs set quiet_nights = '{1,7}' where user_id = {finn}$q$),
        (354, 'finn',  'a time zone 5,000 letters long',          'refused', $q$update public.notification_prefs set time_zone = repeat('A', 5000) where user_id = {finn}$q$),

        --    X4. Mutes: only the muter ever knows.
        (355, 'finn',  'mutes Erin',                              'ok',      $q$insert into public.ping_mutes (user_id, muted_id) values ({finn}, {erin})$q$),
        (356, 'finn',  'sees his mute',                           'count:1', $q$select count(*) from public.ping_mutes where muted_id = {erin}$q$),
        (357, 'erin',  'reads the mutes table',                   'none',    $q$select count(*) from public.ping_mutes$q$),
        (358, 'erin',  'looks for mutes of herself, by name',     'none',    $q$select count(*) from public.ping_mutes where muted_id = {erin}$q$),
        (359, 'erin',  'deletes the mute (Finn''s)',              'none',    $q$delete from public.ping_mutes where muted_id = {erin}$q$),
        (360, 'erin',  'makes a mute in Finn''s name',            'refused', $q$insert into public.ping_mutes (user_id, muted_id) values ({finn}, {gus})$q$),
        (361, 'erin',  'probes by re-making Finn''s exact mute',  'refused', $q$insert into public.ping_mutes (user_id, muted_id) values ({finn}, {erin})$q$),
        (362, 'erin',  'changes the mute to point elsewhere',     'none',    $q$update public.ping_mutes set muted_id = {gus} where muted_id = {erin}$q$),
        (363, 'gus',   'a roommate reads the mutes table',        'none',    $q$select count(*) from public.ping_mutes$q$),
        (364, 'anon',  'reads the mutes table',                   'none',    $q$select count(*) from public.ping_mutes$q$),
        (365, 'sender', 'reads the mutes table directly',         'none',    $q$select count(*) from public.ping_mutes$q$),
        (366, 'finn',  'mutes Bob (not in his suite)',            'refused', $q$insert into public.ping_mutes (user_id, muted_id) values ({finn}, {bob})$q$),
        (367, 'finn',  'mutes himself',                           'refused', $q$insert into public.ping_mutes (user_id, muted_id) values ({finn}, {finn})$q$),

        --    X5. The sender, with settings. Erin changes status out loud each time; "(setup)" lines
        --        make her ping due. Finn: Home and Out switched off (341, 342), Erin muted (355).
        --        Gus: no settings row at all. Tokens come back sorted: finn before gus.
        (368, 'erin',  'sets her first status: studying, out loud', 'ok',    $q$insert into public.statuses (user_id, status, ends_at, note, let_suite_know) values ({erin}, 'studying', null, null, true) returning status, ends_at, note, updated_at$q$),
        (369, 'admin', 'Erin''s ping is due (setup)',             'ok',      $q$update public.ping_queue set send_after = now() - interval '1 second' where user_id = {erin}$q$),
        (370, 'sender', 'MUTE: Finn muted Erin → only Gus''s phone', 'count:1', $q$select count(*) from public.claim_due_pings() c where c.user_id = {erin} and c.skip_reason is null and c.tokens = array['ExponentPushToken[test-gus-1]']$q$),
        (371, 'finn',  'unmutes Erin',                            'ok',      $q$delete from public.ping_mutes where user_id = {finn} and muted_id = {erin}$q$),
        (372, 'erin',  'changes to guests over',                  'ok',      $q$update public.statuses set status = 'guests' where user_id = {erin}$q$),
        (373, 'admin', 'Erin''s ping is due (setup)',             'ok',      $q$update public.ping_queue set send_after = now() - interval '1 second' where user_id = {erin}$q$),
        (374, 'sender', 'unmuted: both phones get "guests over"', 'count:1', $q$select count(*) from public.claim_due_pings() c where c.user_id = {erin} and c.tokens = array['ExponentPushToken[test-finn-1]', 'ExponentPushToken[test-gus-1]']$q$),
        (375, 'admin', 'NO ROW: Gus still has no settings row (so 370 + 374 were the defaults)', 'count:0', $q$select count(*) from public.notification_prefs where user_id = {gus}$q$),
        (376, 'erin',  'changes to home',                         'ok',      $q$update public.statuses set status = 'home' where user_id = {erin}$q$),
        (377, 'admin', 'Erin''s ping is due (setup)',             'ok',      $q$update public.ping_queue set send_after = now() - interval '1 second' where user_id = {erin}$q$),
        (378, 'sender', 'STATUS SWITCH: Finn''s "Home" is off → only Gus', 'count:1', $q$select count(*) from public.claim_due_pings() c where c.user_id = {erin} and c.tokens = array['ExponentPushToken[test-gus-1]']$q$),
        (379, 'finn',  'turns "Home" back on, and "Status pings" (master) off', 'ok', $q$update public.notification_prefs set ping_home = true, pings_on = false where user_id = {finn}$q$),
        (380, 'erin',  'changes to studying',                     'ok',      $q$update public.statuses set status = 'studying' where user_id = {erin}$q$),
        (381, 'admin', 'Erin''s ping is due (setup)',             'ok',      $q$update public.ping_queue set send_after = now() - interval '1 second' where user_id = {erin}$q$),
        (382, 'sender', 'MASTER: Finn''s pings are off → only Gus', 'count:1', $q$select count(*) from public.claim_due_pings() c where c.user_id = {erin} and c.tokens = array['ExponentPushToken[test-gus-1]']$q$),
        (383, 'finn',  'turns "Status pings" back on',            'ok',      $q$update public.notification_prefs set pings_on = true where user_id = {finn}$q$),
        (384, 'finn',  '...(his first status: sleeping, no end time, quiet)', 'ok', $q$insert into public.statuses (user_id, status, ends_at, note, let_suite_know) values ({finn}, 'sleeping', null, null, false)$q$),
        (385, 'erin',  'changes to down to hang',                 'ok',      $q$update public.statuses set status = 'hang' where user_id = {erin}$q$),
        (386, 'admin', 'Erin''s ping is due (setup)',             'ok',      $q$update public.ping_queue set send_after = now() - interval '1 second' where user_id = {erin}$q$),
        (387, 'sender', 'SLEEP TIME (on): Finn''s asleep → only Gus', 'count:1', $q$select count(*) from public.claim_due_pings() c where c.user_id = {erin} and c.tokens = array['ExponentPushToken[test-gus-1]']$q$),
        (388, 'finn',  'turns Sleep time off (still sleeping)',   'ok',      $q$update public.notification_prefs set sleep_time = false where user_id = {finn}$q$),
        (389, 'erin',  'changes to guests over',                  'ok',      $q$update public.statuses set status = 'guests' where user_id = {erin}$q$),
        (390, 'admin', 'Erin''s ping is due (setup)',             'ok',      $q$update public.ping_queue set send_after = now() - interval '1 second' where user_id = {erin}$q$),
        (391, 'sender', 'SLEEP TIME (off): asleep, but Finn asked → both phones', 'count:1', $q$select count(*) from public.claim_due_pings() c where c.user_id = {erin} and c.tokens = array['ExponentPushToken[test-finn-1]', 'ExponentPushToken[test-gus-1]']$q$),
        (392, 'finn',  'turns quiet hours on: from an hour ago to an hour from now, every night, in his zone', 'ok', $q$update public.notification_prefs set quiet_on = true, quiet_from = ((now() at time zone time_zone) - interval '1 hour')::time(0), quiet_until = ((now() at time zone time_zone) + interval '1 hour')::time(0), quiet_nights = '{0,1,2,3,4,5,6}' where user_id = {finn}$q$),
        (393, 'erin',  'changes to home',                         'ok',      $q$update public.statuses set status = 'home' where user_id = {erin}$q$),
        (394, 'admin', 'Erin''s ping is due (setup)',             'ok',      $q$update public.ping_queue set send_after = now() - interval '1 second' where user_id = {erin}$q$),
        (395, 'sender', 'QUIET HOURS (inside): → only Gus',       'count:1', $q$select count(*) from public.claim_due_pings() c where c.user_id = {erin} and c.tokens = array['ExponentPushToken[test-gus-1]']$q$),
        (396, 'finn',  'moves quiet hours to 1–2 hours from now', 'ok',      $q$update public.notification_prefs set quiet_from = ((now() at time zone time_zone) + interval '1 hour')::time(0), quiet_until = ((now() at time zone time_zone) + interval '2 hours')::time(0) where user_id = {finn}$q$),
        (397, 'erin',  'changes to studying',                     'ok',      $q$update public.statuses set status = 'studying' where user_id = {erin}$q$),
        (398, 'admin', 'Erin''s ping is due (setup)',             'ok',      $q$update public.ping_queue set send_after = now() - interval '1 second' where user_id = {erin}$q$),
        (399, 'sender', 'QUIET HOURS (outside): both phones',     'count:1', $q$select count(*) from public.claim_due_pings() c where c.user_id = {erin} and c.tokens = array['ExponentPushToken[test-finn-1]', 'ExponentPushToken[test-gus-1]']$q$),

        --    X6. Still the sender's alone; leaving and deleting tidy up.
        (400, 'erin',  'claims the due pings herself',            'none',    $q$select count(*) from public.claim_due_pings()$q$),
        (401, 'admin', 'signed-in and signed-out people still can''t run claim_due_pings', 'count:0', $q$select count(*) from (values ('anon'), ('authenticated')) r(role) where has_function_privilege(r.role, 'public.claim_due_pings(integer)', 'execute')$q$),
        (402, 'finn',  'mutes Gus (setup)',                       'ok',      $q$insert into public.ping_mutes (user_id, muted_id) values ({finn}, {gus})$q$),
        (403, 'admin', 'Gus leaves Suite D (setup)',              'ok',      $q$delete from public.suite_members where user_id = {gus}$q$),
        (404, 'admin', 'Finn''s mute of Gus went with him',       'count:0', $q$select count(*) from public.ping_mutes where muted_id = {gus}$q$),
        (405, 'admin', 'Finn''s account is deleted (setup)',      'ok',      $q$delete from auth.users where id = {finn}$q$),
        (406, 'admin', 'his settings row went with it (cascade)', 'count:0', $q$select count(*) from public.notification_prefs where user_id = {finn}$q$),

        -- Y. Ping timing (0022_faster_pings.sql): the two numbers, in one place.
        (407, 'admin', 'the timing row: 10 s debounce, 5 s ticks', 'count:1', $q$select count(*) from private.ping_timing where debounce_seconds = 10 and tick_seconds = 5$q$),
        (408, 'bob',   'reads the ping timing',                   'none',    $q$select count(*) from private.ping_timing$q$),
        (409, 'bob',   'makes pings wait 5 minutes for everyone', 'none',    $q$update private.ping_timing set debounce_seconds = 300$q$),
        (410, 'sender', 'reads the ping timing',                  'none',    $q$select count(*) from private.ping_timing$q$),
        (411, 'admin', 'ticks too slow for Cron''s seconds syntax (60)', 'refused', $q$update private.ping_timing set tick_seconds = 60$q$),
        (412, 'admin', 'no debounce at all (0)',                  'refused', $q$update private.ping_timing set debounce_seconds = 0$q$),
        (413, 'admin', 'a second timing row',                     'refused', $q$insert into private.ping_timing (id, debounce_seconds, tick_seconds) values (false, 10, 5)$q$),
        (414, 'admin', 'ticks every 7 s (setup)',                 'ok',      $q$update private.ping_timing set tick_seconds = 7$q$),
        (415, 'admin', '...re-times the cron job by itself',      'count:1', $q$select count(*) from cron.job where jobname = 'send-pings' and schedule = '7 seconds'$q$),
        (416, 'admin', 'debounce 20 s, cooldown off for now (setup; 425 turns it back on)', 'ok', $q$update private.ping_timing set debounce_seconds = 20, cooldown_seconds = 0$q$),
        (417, 'erin',  'changes to home, out loud',               'ok',      $q$update public.statuses set status = 'home' where user_id = {erin}$q$),
        (418, 'admin', '...and her ping waits the new 20 s',      'count:1', $q$select count(*) from public.ping_queue where user_id = {erin} and status = 'home' and send_after = now() + interval '20 seconds'$q$),

        -- Z. Cooldown (0024_ping_cooldown.sql, red-team finding 2): after someone's ping is sent,
        --    their next one waits 2 minutes; changes in between merge into one ping for the latest.
        (420, 'admin', 'the cooldown''s built-in value: 2 minutes (120 s)', 'count:1', $q$select count(*) from information_schema.columns where table_schema = 'private' and table_name = 'ping_timing' and column_name = 'cooldown_seconds' and column_default = '120'$q$),
        (421, 'bob',   'reads the cooldown',                      'none',    $q$select count(*) from private.ping_timing where cooldown_seconds >= 0$q$),
        (422, 'bob',   'turns the cooldown off for everyone',     'none',    $q$update private.ping_timing set cooldown_seconds = 0$q$),
        (423, 'admin', 'a negative cooldown',                     'refused', $q$update private.ping_timing set cooldown_seconds = -1$q$),
        (424, 'admin', 'a cooldown over 30 minutes',              'refused', $q$update private.ping_timing set cooldown_seconds = 1801$q$),
        (425, 'admin', 'cooldown back to 2 minutes (setup)',      'ok',      $q$update private.ping_timing set cooldown_seconds = 120$q$),
        (426, 'admin', 'Erin''s "home" ping is due (setup)',      'ok',      $q$update public.ping_queue set send_after = now() - interval '1 second' where user_id = {erin}$q$),
        (427, 'sender', 'claims it: "Erin, home", sent',          'count:1', $q$select count(*) from public.claim_due_pings() c where c.user_id = {erin} and c.status = 'home' and c.skip_reason is null$q$),
        (428, 'admin', '...and remembers WHEN it was sent',       'count:1', $q$select count(*) from public.ping_queue where user_id = {erin} and last_sent_at = now()$q$),
        (429, 'erin',  'changes to out, right away',              'ok',      $q$update public.statuses set status = 'out' where user_id = {erin}$q$),
        (430, 'admin', '...waits out the 2-minute cooldown, not just the 10 s', 'count:1', $q$select count(*) from public.ping_queue where user_id = {erin} and status = 'out' and send_after = now() + interval '120 seconds'$q$),
        (431, 'erin',  '...then studying',                        'ok',      $q$update public.statuses set status = 'studying' where user_id = {erin}$q$),
        (432, 'admin', 'still ONE waiting ping, for the latest (studying), same time', 'count:1', $q$select count(*) from public.ping_queue where user_id = {erin} and status = 'studying' and send_after = now() + interval '120 seconds'$q$),
        (433, 'sender', 'finds nothing of Erin''s to send during the cooldown', 'count:0', $q$select count(*) from public.claim_due_pings() c where c.user_id = {erin}$q$),
        (434, 'erin',  'goes back to home (what the suite last heard)', 'ok', $q$update public.statuses set status = 'home' where user_id = {erin}$q$),
        (435, 'admin', 'nothing waiting: Home → Out → Studying → Home sent no extra ping', 'count:1', $q$select count(*) from public.ping_queue where user_id = {erin} and send_after is null$q$),
        (436, 'erin',  'goes to sleep, quietly',                  'ok',      $q$update public.statuses set status = 'sleeping', let_suite_know = false where user_id = {erin}$q$),
        (437, 'erin',  '...then guests over, out loud',           'ok',      $q$update public.statuses set status = 'guests', let_suite_know = true where user_id = {erin}$q$),
        (438, 'admin', 'a quiet change doesn''t reset the cooldown: still waits for it', 'count:1', $q$select count(*) from public.ping_queue where user_id = {erin} and status = 'guests' and send_after = now() + interval '120 seconds'$q$),
        (439, 'admin', 'cooldown 0 = off (setup)',                'ok',      $q$update private.ping_timing set cooldown_seconds = 0$q$),
        (440, 'erin',  'changes to out',                          'ok',      $q$update public.statuses set status = 'out' where user_id = {erin}$q$),
        (441, 'admin', '...waits only the 20 s debounce again',   'count:1', $q$select count(*) from public.ping_queue where user_id = {erin} and status = 'out' and send_after = now() + interval '20 seconds'$q$),
        (442, 'sender', 'reads "last sent" times directly',       'none',    $q$select count(*) from public.ping_queue where last_sent_at is not null$q$),
        (443, 'admin', 'claim_due_pings: still the sender''s only (anon no, signed-in no, sender yes)', 'count:3', $q$select count(*) from (values ('anon', false), ('authenticated', false), ('service_role', true)) r(role, should) where has_function_privilege(r.role, 'public.claim_due_pings(integer)', 'execute') = r.should$q$),
        (444, 'erin',  'claims the due pings herself',            'none',    $q$select count(*) from public.claim_due_pings()$q$),

        -- AA. Faces + Poke (0025_quiet_and_poke.sql). One "is this person quiet right now?"
        --     shared by status pings and pokes; pings carry the sender's photo path; the poke
        --     function's lookup only ever answers about two people in the same suite.
        (445, 'admin', 'is_quiet_now: nobody can call it directly (anon, signed-in, sender)', 'count:3', $q$select count(*) from (values ('anon'), ('authenticated'), ('service_role')) r(role) where not has_function_privilege(r.role, 'private.is_quiet_now(uuid)', 'execute')$q$),
        (446, 'admin', 'Gus moves back into Suite D (setup)',     'ok',      $q$insert into public.suite_members (suite_id, user_id, role) values ({suite_d}, {gus}, 'member')$q$),
        (447, 'admin', '...his phone from 339 is still saved (leaving keeps phones)', 'count:1', $q$select count(*) from public.push_tokens where token = 'ExponentPushToken[test-gus-1]' and user_id = {gus}$q$),
        (448, 'admin', 'Gus, no status and no settings row: not quiet', 'count:1', $q$select count(*) from (select private.is_quiet_now({gus}) as q) x where not x.q$q$),
        (449, 'admin', 'Gus goes to sleep, no end time (setup)',  'ok',      $q$insert into public.statuses (user_id, status) values ({gus}, 'sleeping') on conflict (user_id) do update set status = 'sleeping', ends_at = null$q$),
        (450, 'admin', '...quiet (Sleep time is on by default)',  'count:1', $q$select count(*) from (select private.is_quiet_now({gus}) as q) x where x.q$q$),
        (451, 'admin', 'his Sleeping ran out a minute ago (setup)', 'ok',    $q$update public.statuses set ends_at = now() - interval '1 minute' where user_id = {gus}$q$),
        (452, 'admin', '...a Sleeping that ran out counts as awake', 'count:1', $q$select count(*) from (select private.is_quiet_now({gus}) as q) x where not x.q$q$),
        (453, 'admin', 'sleeping for another hour, but Sleep time OFF (setup)', 'ok', $q$with s as (update public.statuses set ends_at = now() + interval '1 hour' where user_id = {gus} returning 1) insert into public.notification_prefs (user_id, sleep_time, time_zone) values ({gus}, false, 'America/Toronto')$q$),
        (454, 'admin', '...not quiet (he chose to hear things while asleep)', 'count:1', $q$select count(*) from (select private.is_quiet_now({gus}) as q) x where not x.q$q$),
        (455, 'admin', 'quiet hours on, an hour either side of now, every night, his zone (setup)', 'ok', $q$update public.notification_prefs set quiet_on = true, quiet_from = ((now() at time zone time_zone) - interval '1 hour')::time(0), quiet_until = ((now() at time zone time_zone) + interval '1 hour')::time(0), quiet_nights = '{0,1,2,3,4,5,6}' where user_id = {gus}$q$),
        (456, 'admin', '...quiet (quiet hours)',                  'count:1', $q$select count(*) from (select private.is_quiet_now({gus}) as q) x where x.q$q$),
        (457, 'admin', 'claim_due_pings now also hands over the sender''s photo path', 'count:1', $q$select count(*) from pg_proc where proname = 'claim_due_pings' and pg_get_function_result(oid) like '%avatar_path text%'$q$),
        (458, 'admin', 'poke_targets: only the poke function (anon no, signed-in no, sender yes)', 'count:3', $q$select count(*) from (values ('anon', false), ('authenticated', false), ('service_role', true)) r(role, should) where has_function_privilege(r.role, 'public.poke_targets(uuid, uuid)', 'execute') = r.should$q$),
        (459, 'erin',  'looks up Gus''s phones herself',          'none',    $q$select count(*) from public.poke_targets({erin}, {gus})$q$),
        (460, 'admin', 'Erin has a photo (setup)',                'ok',      $q$update public.profiles set avatar_path = {erin}::text || '/test-face.jpg' where id = {erin}$q$),
        (461, 'sender', 'Erin pokes Gus: allowed, her name + photo, quiet (his quiet hours), his phone', 'count:1', $q$select count(*) from public.poke_targets({erin}, {gus}) t where t.refusal is null and t.sender_name = 'Erin' and t.sender_avatar = {erin}::text || '/test-face.jpg' and t.quiet and t.tokens = array['ExponentPushToken[test-gus-1]']$q$),
        (462, 'sender', 'Erin pokes herself: refused (self), nothing to send', 'count:1', $q$select count(*) from public.poke_targets({erin}, {erin}) t where t.refusal = 'self' and cardinality(t.tokens) = 0$q$),
        (463, 'sender', 'Erin pokes Alice (another suite): refused, no name, no phones', 'count:1', $q$select count(*) from public.poke_targets({erin}, {alice}) t where t.refusal = 'not_same_suite' and t.sender_name is null and cardinality(t.tokens) = 0$q$),
        (464, 'sender', 'Erin pokes someone who doesn''t exist: refused the same way', 'count:1', $q$select count(*) from public.poke_targets({erin}, '00000000-0000-4000-8000-000000000000'::uuid) t where t.refusal = 'not_same_suite' and cardinality(t.tokens) = 0$q$),
        (465, 'sender', 'a made-up sender pokes Gus: refused',    'count:1', $q$select count(*) from public.poke_targets('00000000-0000-4000-8000-000000000000'::uuid, {gus}) t where t.refusal = 'not_same_suite' and cardinality(t.tokens) = 0$q$),
        (466, 'admin', 'Gus: quiet hours off, Sleep time on, status Home (setup)', 'ok', $q$with s as (update public.statuses set status = 'home', ends_at = null where user_id = {gus} returning 1) update public.notification_prefs set quiet_on = false, sleep_time = true where user_id = {gus}$q$),
        (467, 'sender', 'Erin pokes Gus: LOUD now (awake, no quiet hours)', 'count:1', $q$select count(*) from public.poke_targets({erin}, {gus}) t where t.refusal is null and not t.quiet and cardinality(t.tokens) = 1$q$),
        (468, 'admin', 'Gus mutes Erin (setup)',                  'ok',      $q$insert into public.ping_mutes (user_id, muted_id) values ({gus}, {erin})$q$),
        (469, 'sender', 'Erin pokes Gus: not refused (she can''t tell), but no phones to send to', 'count:1', $q$select count(*) from public.poke_targets({erin}, {gus}) t where t.refusal is null and cardinality(t.tokens) = 0$q$),
        (470, 'admin', 'Erin''s waiting "out" ping is due (setup)', 'ok',    $q$update public.ping_queue set send_after = now() - interval '1 second', ends_at = null where user_id = {erin}$q$),
        (471, 'sender', 'a status ping from Erin also carries her photo path', 'count:1', $q$select count(*) from public.claim_due_pings() c where c.user_id = {erin} and c.skip_reason is null and c.avatar_path = {erin}::text || '/test-face.jpg'$q$),

        -- AB. Peeking at a suite before joining (0026_peek_suite.sql). By now Bob is in no suite (left in 300,
        --     and Suite B went with him), Alice, Carol, Casey, Dana and Finn are deleted, and Suite D
        --     (code TESTDD) has Erin and Gus. Erin has a photo (460). Bob does the guessing.
        (472, 'anon',  'peek at Suite D with the right code',     'none',    $q$select public.peek_suite('TESTDD')$q$),
        (473, 'admin', 'forget Bob''s earlier wrong guesses, if any (setup)', 'ok', $q$with d as (delete from private.join_attempts where user_id = {bob} returning 1) select 1$q$),
        (474, 'bob',   'peek with a wrong code: nothing comes back', 'count:1', $q$select count(*) from (select public.peek_suite('TESTXX') as p) s where s.p is null$q$),
        (475, 'admin', '...and the wrong guess was written down', 'count:1', $q$select count(*) from private.join_attempts where user_id = {bob}$q$),
        (476, 'bob',   'peek with the right code, typed sloppily: only "name" and "members"', 'count:1',
             $q$select count(*) from (select public.peek_suite('  testdd ') as p) s
                 where (select array_agg(k order by k) from jsonb_object_keys(s.p) k) = array['members', 'name']
                   and s.p->>'name' = 'Suite D (test)'$q$),
        (477, 'bob',   '...each of the 2 members has only "name", "color" and "emoji"', 'count:2',
             $q$select count(*) from jsonb_array_elements(public.peek_suite('TESTDD')->'members') m
                 where (select array_agg(k order by k) from jsonb_object_keys(m) k) = array['color', 'emoji', 'name']$q$),
        (478, 'bob',   '...no ids, no photo, no status anywhere in it', 'none',
             $q$select 1 from (select public.peek_suite('TESTDD')::text as t) s
                 where t like '%' || {erin}::text || '%' or t like '%' || {suite_d}::text || '%'
                    or t like '%test-face%' or t like '%avatar%' or t like '%status%'$q$),
        (479, 'admin', 'a right peek is not counted as a guess (still 1)', 'count:1', $q$select count(*) from private.join_attempts where user_id = {bob}$q$),
        (480, 'admin', 'an empty Suite E, code TESTEE (setup)',   'ok',      $q$insert into public.suites (name, code) values ('Suite E (test)', 'TESTEE')$q$),
        (481, 'erin',  'someone already in a suite can peek at ANOTHER one (no one in it yet)', 'count:1', $q$select count(*) from (select public.peek_suite('TESTEE') as p) s where s.p->>'name' = 'Suite E (test)' and s.p->'members' = '[]'::jsonb$q$),
        -- (Its own step: an attempt that ends in an error is undone, guesses and all.)
        (482, 'bob',   '4 more wrong joins + 5 more wrong peeks (10 wrong in all)', 'count:9',
             $q$select count(*) from generate_series(1, 9) g
                 where case when g <= 4 then (public.join_suite('TESTXX')).id is null
                            else public.peek_suite('TESTXX') is null end$q$),
        (483, 'bob',   '...now even the RIGHT code can''t be peeked', 'error:too_many_tries', $q$select public.peek_suite('TESTDD')$q$),
        (484, 'bob',   '...and joining is locked too (one shared limit)', 'error:too_many_tries', $q$select public.join_suite('TESTDD')$q$),

        -- AC. Calendar import (0027_calendar.sql). Suite D = Erin + Gus, Bob is in no suite.
        --     Erin shares her calendar; Gus is her suitemate; Bob (later in his own Suite F) is a stranger.
        (485, 'bob',   'adds a calendar while in no suite',       'none',    $q$insert into public.calendar_sources (user_id, calendar_key, name, color, mode) values ({bob}, 'cal-b', 'Bob''s', '#4A90F0', 'titles')$q$),
        (486, 'bob',   'adds an event while in no suite',         'none',    $q$insert into public.calendar_events (user_id, calendar_key, source_key, starts_at, ends_at, title, kind) values ({bob}, 'cal-b', 'ev-b1', now(), now() + interval '1 hour', 'Gym', 'busy')$q$),
        (487, 'erin',  'adds her calendar, shared with titles',   'ok',      $q$insert into public.calendar_sources (user_id, calendar_key, name, color, mode) values ({erin}, 'cal-e', 'Classes', '#4A90F0', 'titles')$q$),
        (488, 'erin',  'imports 2 events (1 she''ll have removed in den.)', 'ok', $q$insert into public.calendar_events (user_id, calendar_key, source_key, starts_at, ends_at, title, kind, removed) values ({erin}, 'cal-e', 'ev-1', now() + interval '1 day', now() + interval '1 day 1 hour', 'Chem lecture', 'busy', false), ({erin}, 'cal-e', 'ev-2', now() + interval '2 days', now() + interval '2 days 1 hour', 'Dentist', 'busy', true)$q$),
        (489, 'erin',  'sees both her events, removed one too',   'count:2', $q$select count(*) from public.calendar_events where user_id = {erin}$q$),
        (490, 'erin',  'sees her calendar list',                  'count:1', $q$select count(*) from public.calendar_sources where user_id = {erin}$q$),
        (491, 'gus',   'suitemate sees Erin''s shown event',      'count:1', $q$select count(*) from public.calendar_events where user_id = {erin} and source_key = 'ev-1'$q$),
        (492, 'gus',   '...but not the one she removed',          'none',    $q$select count(*) from public.calendar_events where user_id = {erin} and removed$q$),
        (493, 'gus',   '...and never her calendar list',          'none',    $q$select count(*) from public.calendar_sources$q$),
        (494, 'gus',   'renames Erin''s event',                   'none',    $q$update public.calendar_events set title_override = 'nap' where user_id = {erin}$q$),
        (495, 'gus',   'deletes Erin''s event',                   'none',    $q$delete from public.calendar_events where user_id = {erin}$q$),
        (496, 'gus',   'adds an event as Erin',                   'none',    $q$insert into public.calendar_events (user_id, calendar_key, source_key, starts_at, ends_at, title, kind) values ({erin}, 'cal-e', 'ev-fake', now(), now() + interval '1 hour', 'Free all day', 'free')$q$),
        (497, 'gus',   'switches Erin''s calendar to "busy"',     'none',    $q$update public.calendar_sources set mode = 'busy' where user_id = {erin}$q$),
        (498, 'gus',   'deletes Erin''s calendar',                'none',    $q$delete from public.calendar_sources where user_id = {erin}$q$),
        (499, 'erin',  'renames her event and calls it Team (den. edits)', 'ok', $q$update public.calendar_events set title_override = 'Chem (group)', kind_override = 'team' where source_key = 'ev-1'$q$),
        (500, 'erin',  'moves her event to Gus',                  'none',    $q$update public.calendar_events set user_id = {gus} where user_id = {erin}$q$),
        (501, 'erin',  'an event that ends before it starts',     'refused', $q$insert into public.calendar_events (user_id, calendar_key, source_key, starts_at, ends_at, title, kind) values ({erin}, 'cal-e', 'ev-bad', now(), now() - interval '1 hour', 'Backwards', 'busy')$q$),
        (502, 'erin',  'a rename longer than 80 characters',      'refused', $q$update public.calendar_events set title_override = repeat('x', 81) where source_key = 'ev-1'$q$),
        (503, 'erin',  'an event of a made-up kind',              'refused', $q$update public.calendar_events set kind = 'party' where source_key = 'ev-1'$q$),
        (504, 'erin',  'a calendar shared in a made-up mode',     'refused', $q$update public.calendar_sources set mode = 'everyone' where calendar_key = 'cal-e'$q$),
        (505, 'erin',  'a calendar colour that isn''t #RRGGBB',   'refused', $q$update public.calendar_sources set color = 'red' where calendar_key = 'cal-e'$q$),
        (506, 'admin', 'Bob makes his own Suite F, code TESTFF (setup)', 'ok', $q$with s as (insert into public.suites (name, code, created_by) values ('Suite F (test)', 'TESTFF', {bob}) returning id) insert into public.suite_members (suite_id, user_id, role) select id, {bob}, 'owner' from s$q$),
        (507, 'bob',   'someone in ANOTHER suite reads any events', 'none',  $q$select count(*) from public.calendar_events$q$),
        (508, 'bob',   '...or any calendar lists',                'none',    $q$select count(*) from public.calendar_sources$q$),
        (509, 'anon',  'read all events',                         'none',    $q$select count(*) from public.calendar_events$q$),
        (510, 'anon',  'read all calendar lists',                 'none',    $q$select count(*) from public.calendar_sources$q$),
        (511, 'anon',  'write an event',                          'none',    $q$insert into public.calendar_events (user_id, calendar_key, source_key, starts_at, ends_at, title, kind) values ({erin}, 'cal-e', 'ev-anon', now(), now() + interval '1 hour', 'x', 'busy')$q$),
        (512, 'admin', 'Erin has 500 events (setup: 498 more)',   'ok',      $q$insert into public.calendar_events (user_id, calendar_key, source_key, starts_at, ends_at, kind) select {erin}, 'cal-e', 'bulk-' || g, now() + g * interval '1 hour', now() + g * interval '1 hour' + interval '30 minutes', 'busy' from generate_series(1, 498) g$q$),
        (513, 'erin',  'adds event 501',                          'error:calendar_full', $q$insert into public.calendar_events (user_id, calendar_key, source_key, starts_at, ends_at, kind) values ({erin}, 'cal-e', 'ev-501', now(), now() + interval '1 hour', 'busy')$q$),
        (514, 'erin',  'deletes the event she''d removed',        'ok',      $q$delete from public.calendar_events where source_key = 'ev-2'$q$),
        (515, 'erin',  'adds 2 at once with room for 1',          'error:calendar_full', $q$insert into public.calendar_events (user_id, calendar_key, source_key, starts_at, ends_at, kind) values ({erin}, 'cal-e', 'ev-x1', now(), now() + interval '1 hour', 'busy'), ({erin}, 'cal-e', 'ev-x2', now(), now() + interval '1 hour', 'busy')$q$),
        (516, 'erin',  '...adds just 1: fits (500 again)',        'ok',      $q$insert into public.calendar_events (user_id, calendar_key, source_key, starts_at, ends_at, kind) values ({erin}, 'cal-e', 'ev-x1', now(), now() + interval '1 hour', 'busy')$q$),
        (517, 'erin',  'imports the same event twice',            'error:duplicate key value violates unique constraint "calendar_events_user_id_source_key_key"', $q$update public.calendar_events set source_key = 'ev-1' where source_key = 'ev-x1'$q$),
        (518, 'admin', 'Gus leaves Suite D (setup)',              'ok',      $q$delete from public.suite_members where user_id = {gus}$q$),
        (519, 'gus',   'ex-suitemate no longer sees Erin''s events', 'none', $q$select count(*) from public.calendar_events$q$),
        (520, 'erin',  'her own are all still there',             'count:500', $q$select count(*) from public.calendar_events where user_id = {erin}$q$),
        (521, 'admin', 'Gus moves back into Suite D (setup)',     'ok',      $q$insert into public.suite_members (suite_id, user_id, role) values ({suite_d}, {gus}, 'member')$q$),
        (522, 'gus',   '...and sees them again (none are removed now)', 'count:500', $q$select count(*) from public.calendar_events where user_id = {erin}$q$),

        -- AD. Calendar links (0028_calendar_links.sql). A link is treated like a password: only the
        --     server gets at it, and only through its two functions. Erin is in Suite D with Gus.
        --     Erin's account is deleted last (550–553), which checks calendar import (0027) too.
        (523, 'sender', 'adds a calendar link for Erin',            'count:1', $q$select count(*) from public.add_calendar_link({erin}, 'link:test-1', 'Classes', '#4A90F0', 'https://example.com/test-1.ics') r where r = 'ok'$q$),
        (524, 'erin',   'sees the new calendar in her list, not shared yet', 'count:1', $q$select count(*) from public.calendar_sources where calendar_key = 'link:test-1' and mode = 'off'$q$),
        (525, 'sender', 'asks which links to open: none, it isn''t shared', 'count:0', $q$select count(*) from public.calendar_links_to_read({erin})$q$),
        (526, 'erin',   'shares it with titles',                    'ok',      $q$update public.calendar_sources set mode = 'titles' where calendar_key = 'link:test-1'$q$),
        (527, 'sender', '...now it gets that one link',             'count:1', $q$select count(*) from public.calendar_links_to_read({erin}) l where l.calendar_key = 'link:test-1' and l.url = 'https://example.com/test-1.ics'$q$),
        (528, 'sender', 'adds the same link again',                 'count:1', $q$select count(*) from public.add_calendar_link({erin}, 'link:test-2', 'Classes', '#4A90F0', 'https://example.com/test-1.ics') r where r = 'duplicate'$q$),
        (529, 'sender', 'reads the links table directly',           'refused', $q$select count(*) from public.calendar_links$q$),
        (530, 'erin',   'reads her own link back',                  'refused', $q$select count(*) from public.calendar_links$q$),
        (531, 'erin',   'adds a link straight into the table',      'refused', $q$insert into public.calendar_links (user_id, calendar_key, url) values ({erin}, 'link:test-1', 'https://example.com/x.ics')$q$),
        (532, 'erin',   'changes her link',                         'refused', $q$update public.calendar_links set url = 'https://example.com/x.ics' where user_id = {erin}$q$),
        (533, 'erin',   'deletes only the link',                    'refused', $q$delete from public.calendar_links where user_id = {erin}$q$),
        (534, 'erin',   'calls the server''s "add a link" herself', 'refused', $q$select count(*) from public.add_calendar_link({erin}, 'link:test-3', 'Classes', '#4A90F0', 'https://example.com/x.ics') r where r = 'ok'$q$),
        (535, 'erin',   'calls the server''s "links to open" herself', 'refused', $q$select count(*) from public.calendar_links_to_read({erin})$q$),
        (536, 'gus',    'suitemate reads Erin''s link',             'refused', $q$select count(*) from public.calendar_links where user_id = {erin}$q$),
        (537, 'gus',    'adds a link as Erin',                      'refused', $q$insert into public.calendar_links (user_id, calendar_key, url) values ({erin}, 'link:test-1', 'https://example.com/x.ics')$q$),
        (538, 'gus',    'swaps Erin''s link for his',               'refused', $q$update public.calendar_links set url = 'https://example.com/x.ics' where user_id = {erin}$q$),
        (539, 'gus',    'deletes Erin''s link',                     'refused', $q$delete from public.calendar_links where user_id = {erin}$q$),
        (540, 'gus',    'calls "add a link" for Erin',              'refused', $q$select count(*) from public.add_calendar_link({erin}, 'link:test-3', 'Classes', '#4A90F0', 'https://example.com/x.ics') r where r = 'ok'$q$),
        (541, 'gus',    'calls "links to open" for Erin',           'refused', $q$select count(*) from public.calendar_links_to_read({erin})$q$),
        (542, 'anon',   'read every link',                          'refused', $q$select count(*) from public.calendar_links$q$),
        (543, 'anon',   'call "links to open" for Erin',            'refused', $q$select count(*) from public.calendar_links_to_read({erin})$q$),
        (544, 'admin',  'Bob leaves Suite F (setup)',               'ok',      $q$delete from public.suite_members where user_id = {bob}$q$),
        (545, 'sender', 'adds a link for Bob, who''s in no suite',  'count:1', $q$select count(*) from public.add_calendar_link({bob}, 'link:test-b', 'Classes', '#4A90F0', 'https://example.com/test-b.ics') r where r = 'no_suite'$q$),
        (546, 'erin',   'deletes the linked calendar',              'ok',      $q$delete from public.calendar_sources where calendar_key = 'link:test-1'$q$),
        (547, 'admin',  '...and its link is gone',                  'count:0', $q$select count(*) from public.calendar_links where user_id = {erin}$q$),
        (548, 'sender', 'adds 10 links (the most allowed)',         'count:10', $q$select count(*) from generate_series(1, 10) g where public.add_calendar_link({erin}, 'link:test-' || g, 'Classes', '#4A90F0', 'https://example.com/many-' || g || '.ics') = 'ok'$q$),
        (549, 'sender', 'adds an 11th',                             'count:1', $q$select count(*) from public.add_calendar_link({erin}, 'link:test-11', 'Classes', '#4A90F0', 'https://example.com/many-11.ics') r where r = 'full'$q$),
        (550, 'admin',  'Erin''s account is deleted (setup)',       'ok',      $q$delete from auth.users where id = {erin}$q$),
        (551, 'admin',  '...her events went with it',               'count:0', $q$select count(*) from public.calendar_events where user_id = {erin}$q$),
        (552, 'admin',  '...and her calendar list',                 'count:0', $q$select count(*) from public.calendar_sources where user_id = {erin}$q$),
        (553, 'admin',  '...and her links',                         'count:0', $q$select count(*) from public.calendar_links where user_id = {erin}$q$),

        -- AH. Plans (0029_plans.sql). Finn hosts, Gus (same suite) is invited, Casey is a suitemate
        --     who is NOT invited, Dana is in another suite. {plan} = the plan saved in test 559.
        (554, 'admin', 'Finn, Casey and Dana sign up again (setup; their accounts were deleted above)', 'ok', $q$insert into auth.users (id, email, aud, role) values ({finn}, 'finn@den.test', 'authenticated', 'authenticated'), ({casey}, 'casey@den.test', 'authenticated', 'authenticated'), ({dana}, 'dana@den.test', 'authenticated', 'authenticated')$q$),
        (555, 'admin', '...with profiles (setup)', 'ok', $q$insert into public.profiles (id, name, color) values ({finn}, 'Finn', 'sky'), ({casey}, 'Casey', 'butter'), ({dana}, 'Dana', 'lavender')$q$),
        (556, 'admin', '...Finn and Casey move into Suite D with Gus (setup)', 'ok', $q$insert into public.suite_members (suite_id, user_id, role) values ({suite_d}, {finn}, 'member'), ({suite_d}, {casey}, 'member')$q$),
        (557, 'admin', '...and Dana starts another suite, code TESTCC (setup)', 'ok', $q$with s as (insert into public.suites (name, code, created_by) values ('Suite C (test)', 'TESTCC', {dana}) returning id) insert into public.suite_members (suite_id, user_id, role) select id, {dana}, 'owner' from s$q$),
        (558, 'finn',  'asks Gus to dinner', 'ok', $q$select public.create_plan('  Dinner ', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', array[{gus}])$q$),
        (559, 'admin', 'note that plan''s id for the next tests; its name was trimmed (setup)', 'count:1', $q$select count(*) from public.plans p where p.host_id = {finn} and p.title = 'Dinner' and set_config('den_test.plan', p.id::text, true) is not null$q$),
        (560, 'finn',  'the host sees the plan', 'count:1', $q$select count(*) from public.plans$q$),
        (561, 'finn',  '...is in, and Gus hasn''t answered', 'count:2', $q$select count(*) from public.plan_people where (user_id = {finn} and answer = 'in') or (user_id = {gus} and answer is null)$q$),
        (562, 'gus',   'the invited person sees the plan', 'count:1', $q$select count(*) from public.plans$q$),
        (563, 'gus',   '...and everyone in it', 'count:2', $q$select count(*) from public.plan_people$q$),
        (564, 'casey', 'a suitemate who isn''t invited reads any plan', 'none', $q$select count(*) from public.plans$q$),
        (565, 'casey', '...or who''s in one', 'none', $q$select count(*) from public.plan_people$q$),
        (566, 'casey', '...sees only that Finn is busy then (Gus hasn''t said yes)', 'count:1', $q$select count(*) from public.suite_plan_busy() b where b.user_id = {finn} and b.starts_at = now() + interval '5 hours' and b.ends_at = now() + interval '7 hours' and (select count(*) from public.suite_plan_busy()) = 1$q$),
        (567, 'casey', '...and "busy" holds only a person and two times, no name or plan id', 'count:3', $q$select count(*) from public.suite_plan_busy() b, jsonb_object_keys(to_jsonb(b)) k where k in ('user_id', 'starts_at', 'ends_at') and (select count(*) from jsonb_object_keys(to_jsonb(b))) = 3$q$),
        (568, 'gus',   'the invited person doesn''t get it as "busy" too', 'count:0', $q$select count(*) from public.suite_plan_busy()$q$),
        (569, 'dana',  'someone in ANOTHER suite reads any plan', 'none', $q$select count(*) from public.plans$q$),
        (570, 'dana',  '...or who''s in one', 'none', $q$select count(*) from public.plan_people$q$),
        (571, 'dana',  '...or when anyone is busy', 'none', $q$select count(*) from public.suite_plan_busy()$q$),
        (572, 'anon',  'read all plans', 'refused', $q$select count(*) from public.plans$q$),
        (573, 'anon',  'read who''s in them', 'refused', $q$select count(*) from public.plan_people$q$),
        (574, 'anon',  'ask who''s busy', 'refused', $q$select count(*) from public.suite_plan_busy()$q$),
        (575, 'anon',  'make a plan', 'refused', $q$select public.create_plan('Nope', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', array[{gus}])$q$),
        (576, 'finn',  'the host changes the plan straight in the table', 'refused', $q$update public.plans set title = 'Lunch' where id = {plan}$q$),
        (577, 'finn',  '...deletes it straight from the table', 'refused', $q$delete from public.plans where id = {plan}$q$),
        (578, 'finn',  '...answers for Gus straight in the table', 'refused', $q$update public.plan_people set answer = 'in' where user_id = {gus}$q$),
        (579, 'casey', 'adds herself to the plan', 'refused', $q$insert into public.plan_people (plan_id, user_id) values ({plan}, {casey})$q$),
        (580, 'gus',   'takes Finn off the plan', 'refused', $q$delete from public.plan_people where user_id = {finn}$q$),
        (581, 'casey', 'adds a plan straight into the table, as Finn', 'refused', $q$insert into public.plans (suite_id, host_id, title, starts_at, ends_at, time_zone) values ({suite_d}, {finn}, 'Fake', now() + interval '5 hours', now() + interval '7 hours', 'UTC')$q$),
        (582, 'casey', 'a suitemate sees that some plan changed', 'count:1', $q$select count(*) from public.plan_changes$q$),
        (583, 'dana',  'someone in ANOTHER suite sees that', 'none', $q$select count(*) from public.plan_changes$q$),
        (584, 'casey', 'fakes a "something changed"', 'refused', $q$update public.plan_changes set changed_at = now()$q$),
        (585, 'admin', 'only the stamp is shared live, never the plans', 'count:1', $q$select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('plans', 'plan_people', 'plan_changes')$q$),
        (586, 'bob',   'makes a plan while in no suite', 'error:not_in_suite', $q$select public.create_plan('Dinner', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', array[{gus}])$q$),
        (587, 'finn',  'a plan with a blank name', 'error:bad_title', $q$select public.create_plan('   ', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', array[{gus}])$q$),
        (588, 'finn',  'a plan that starts in the past', 'error:bad_time', $q$select public.create_plan('Dinner', now() - interval '1 hour', now() + interval '1 hour', 'America/Toronto', array[{gus}])$q$),
        (589, 'finn',  'a plan in a made-up time zone', 'error:bad_time', $q$select public.create_plan('Dinner', now() + interval '5 hours', now() + interval '7 hours', 'Mars/Base', array[{gus}])$q$),
        (590, 'finn',  'invites someone from another suite', 'error:bad_people', $q$select public.create_plan('Dinner', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', array[{gus}, {dana}])$q$),
        (591, 'finn',  'invites nobody', 'error:bad_people', $q$select public.create_plan('Dinner', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', '{}'::uuid[])$q$),
        (592, 'gus',   'a guest changes the plan', 'error:not_your_plan', $q$select public.update_plan({plan}, 'Lunch', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', array[{finn}])$q$),
        (593, 'gus',   'a guest cancels the plan', 'error:not_your_plan', $q$select public.cancel_plan({plan})$q$),
        (594, 'casey', 'answers a plan she isn''t invited to', 'error:not_invited', $q$select public.answer_plan({plan}, 'in', now() + interval '5 hours', now() + interval '7 hours')$q$),
        (595, 'casey', 'gets the same answer for a plan that doesn''t exist', 'error:not_invited', $q$select public.answer_plan(gen_random_uuid(), 'in', now() + interval '5 hours', now() + interval '7 hours')$q$),
        (596, 'finn',  'the host drops out', 'error:host_is_in', $q$select public.answer_plan({plan}, 'no', now() + interval '5 hours', now() + interval '7 hours')$q$),
        (597, 'gus',   'an answer that isn''t yes or no', 'error:bad_answer', $q$select public.answer_plan({plan}, 'maybe', now() + interval '5 hours', now() + interval '7 hours')$q$),
        (598, 'gus',   'says "I''m in"', 'ok', $q$select public.answer_plan({plan}, 'in', now() + interval '5 hours', now() + interval '7 hours')$q$),
        (599, 'casey', '...now she sees Gus is busy too', 'count:2', $q$select count(*) from public.suite_plan_busy()$q$),
        (600, 'finn',  'renames the plan', 'ok', $q$select public.update_plan({plan}, 'Late dinner', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', array[{gus}])$q$),
        (601, 'gus',   '...his answer stays', 'count:1', $q$select count(*) from public.plan_people where user_id = {gus} and answer = 'in'$q$),
        (602, 'finn',  'moves it an hour later', 'ok', $q$select public.update_plan({plan}, 'Late dinner', now() + interval '6 hours', now() + interval '8 hours', 'America/Toronto', array[{gus}])$q$),
        (603, 'gus',   '...his answer is cleared', 'count:1', $q$select count(*) from public.plan_people where user_id = {gus} and answer is null$q$),
        (604, 'gus',   'says "I''m in" to the OLD time', 'error:plan_moved', $q$select public.answer_plan({plan}, 'in', now() + interval '5 hours', now() + interval '7 hours')$q$),
        (605, 'gus',   'says "can''t make it" to the new one', 'ok', $q$select public.answer_plan({plan}, 'no', now() + interval '6 hours', now() + interval '8 hours')$q$),
        (606, 'casey', '...so only Finn is busy', 'count:1', $q$select count(*) from public.suite_plan_busy()$q$),
        (607, 'finn',  'swaps Gus for Casey', 'ok', $q$select public.update_plan({plan}, 'Late dinner', now() + interval '6 hours', now() + interval '8 hours', 'America/Toronto', array[{casey}])$q$),
        (608, 'gus',   '...once taken off, he can''t see it', 'none', $q$select count(*) from public.plans$q$),
        (609, 'casey', '...and once invited, she can', 'count:1', $q$select count(*) from public.plans$q$),
        (610, 'admin', 'the plan is over (setup)', 'ok', $q$update public.plans set starts_at = now() - interval '3 hours', ends_at = now() - interval '1 hour' where id = {plan}$q$),
        (611, 'casey', 'answers after it ended', 'error:plan_over', $q$select public.answer_plan({plan}, 'in', now() - interval '3 hours', now() - interval '1 hour')$q$),
        (612, 'admin', 'Finn has 20 unfinished plans (setup)', 'ok', $q$insert into public.plans (suite_id, host_id, title, starts_at, ends_at, time_zone) select {suite_d}, {finn}, 'Plan ' || g, now() + interval '5 hours', now() + interval '7 hours', 'UTC' from generate_series(1, 20) g$q$),
        (613, 'finn',  'makes number 21', 'error:too_many_plans', $q$select public.create_plan('Dinner', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', array[{gus}])$q$),
        (614, 'gus',   'asks Finn and Casey to a movie', 'ok', $q$select public.create_plan('Movie night', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', array[{finn}, {casey}])$q$),
        (615, 'admin', 'forget the stamp, so the next test sees a fresh one (setup)', 'ok', $q$delete from public.plan_changes where suite_id = {suite_d}$q$),
        (616, 'finn',  'the host of 21 plans leaves the suite', 'ok', $q$delete from public.suite_members where user_id = {finn}$q$),
        (617, 'admin', '...his plans are gone, and he''s off Gus''s', 'count:0', $q$select count(*) from public.plans p join public.plan_people pp on pp.plan_id = p.id where p.host_id = {finn} or pp.user_id = {finn}$q$),
        (618, 'casey', '...Gus''s plan is still there, with the two of them', 'count:2', $q$select count(*) from public.plan_people$q$),
        (619, 'casey', '...and everyone''s app was told', 'count:1', $q$select count(*) from public.plan_changes$q$),
        (620, 'admin', 'Gus''s account is deleted (setup)', 'ok', $q$delete from auth.users where id = {gus}$q$),
        (621, 'casey', '...his plan went with it', 'none', $q$select count(*) from public.plans$q$),
        (622, 'admin', 'Finn moves back in, and Casey asks him over (setup)', 'ok', $q$insert into public.suite_members (suite_id, user_id, role) values ({suite_d}, {finn}, 'member')$q$),
        (623, 'casey', 'asks Finn to breakfast', 'ok', $q$select public.create_plan('Breakfast', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', array[{finn}])$q$),
        (624, 'finn',  'leaves again', 'ok', $q$delete from public.suite_members where user_id = {finn}$q$),
        (625, 'casey', 'the last person leaves, with a plan still on', 'ok', $q$delete from public.suite_members where user_id = {casey}$q$),
        (626, 'admin', '...the suite, its plans and its stamp are all gone', 'count:0', $q$select count(*) from (select id from public.suites where id = {suite_d} union all select id from public.plans where suite_id = {suite_d} union all select suite_id from public.plan_changes where suite_id = {suite_d}) x$q$),

        -- AI. Plan pings (0030_plan_pings.sql). Finn hosts, Casey is the guest. now() stands still in
        --     here, so "10 seconds later" is done by hand. {plan} = the plan noted last.
        (627, 'admin', 'Finn and Casey share a new suite, code TESTPP (setup)', 'ok', $q$with s as (insert into public.suites (name, code, created_by) values ('Suite P (test)', 'TESTPP', {finn}) returning id) insert into public.suite_members (suite_id, user_id, role) select id, {finn}, 'owner' from s union all select id, {casey}, 'member' from s$q$),
        (628, 'admin', '...each with a phone (setup)', 'ok', $q$insert into public.push_tokens (user_id, token) values ({finn}, 'ExponentPushToken[test-finn-p]'), ({casey}, 'ExponentPushToken[test-casey-p]')$q$),
        (629, 'finn', 'asks Casey to dinner', 'ok', $q$select public.create_plan('Dinner', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', array[{casey}])$q$),
        (630, 'admin', 'note that plan''s id for the next tests (setup)', 'count:1', $q$select count(*) from public.plans p where p.host_id = {finn} and p.title = 'Dinner' and set_config('den_test.plan', p.id::text, true) is not null$q$),
        (631, 'admin', '...one ping waits: Casey''s been asked', 'count:1', $q$select count(*) from public.plan_pings where plan_id = {plan} and kind = 'asked' and to_user = {casey} and from_user = {finn} and send_after <= now()$q$),
        (632, 'casey', 'reads the waiting pings', 'refused', $q$select count(*) from public.plan_pings$q$),
        (633, 'finn', '...even the host can''t', 'refused', $q$select count(*) from public.plan_pings$q$),
        (634, 'anon', '...nor someone signed out', 'refused', $q$select count(*) from public.plan_pings$q$),
        (635, 'sender', '...nor the sender, straight from the table', 'refused', $q$select count(*) from public.plan_pings$q$),
        (636, 'casey', 'writes a fake ping', 'refused', $q$insert into public.plan_pings (kind, plan_id, to_user, from_user, title, starts_at, time_zone, send_after) values ('asked', {plan}, {finn}, {casey}, 'Fake', now(), 'UTC', now())$q$),
        (637, 'casey', 'takes the due pings (and the phones in them) herself', 'refused', $q$select count(*) from public.claim_due_plan_pings(50)$q$),
        (638, 'anon', '...or someone signed out does', 'refused', $q$select count(*) from public.claim_due_plan_pings(50)$q$),
        (639, 'sender', 'takes it: the right plan, Casey''s phone only, loud', 'count:1', $q$select count(*) from public.claim_due_plan_pings(200) c where c.plan_id = {plan} and c.kind = 'asked' and c.from_name = 'Finn' and c.title = 'Dinner' and c.time_zone = 'America/Toronto' and c.tokens = array['ExponentPushToken[test-casey-p]'] and not c.quiet$q$),
        (640, 'sender', '...and only once', 'count:0', $q$select count(*) from public.claim_due_plan_pings(200) c where c.plan_id = {plan}$q$),
        (641, 'finn', 'renames it', 'ok', $q$select public.update_plan({plan}, 'Late dinner', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', array[{casey}])$q$),
        (642, 'admin', '...a new name is no ping', 'count:0', $q$select count(*) from public.plan_pings where plan_id = {plan}$q$),
        (643, 'finn', 'moves it', 'ok', $q$select public.update_plan({plan}, 'Late dinner', now() + interval '6 hours', now() + interval '8 hours', 'America/Toronto', array[{casey}])$q$),
        (644, 'admin', '..."moved" waits 10 seconds', 'count:1', $q$select count(*) from public.plan_pings where plan_id = {plan} and kind = 'moved' and to_user = {casey} and send_after = now() + interval '10 seconds'$q$),
        (645, 'sender', '...so it can''t go yet', 'count:0', $q$select count(*) from public.claim_due_plan_pings(200) c where c.plan_id = {plan}$q$),
        (646, 'casey', 'says "I''m in"', 'ok', $q$select public.answer_plan({plan}, 'in', now() + interval '6 hours', now() + interval '8 hours')$q$),
        (647, 'casey', '...no wait, "can''t make it"', 'ok', $q$select public.answer_plan({plan}, 'no', now() + interval '6 hours', now() + interval '8 hours')$q$),
        (648, 'admin', '10 seconds later (setup)', 'ok', $q$update public.plan_pings set send_after = now() - interval '1 second' where plan_id = {plan}$q$),
        (649, 'sender', 'one ping, to Finn, with her last answer (she''s answered, so no "still in?")', 'count:1', $q$select count(*) from (select c.*, count(*) over () as n from public.claim_due_plan_pings(200) c where c.plan_id = {plan}) x where x.n = 1 and x.kind = 'answered' and x.answer = 'no' and x.tokens = array['ExponentPushToken[test-finn-p]']$q$),
        (650, 'casey', 'switches Plans off', 'ok', $q$insert into public.notification_prefs (user_id, ping_plans) values ({casey}, false)$q$),
        (651, 'finn', 'moves it again', 'ok', $q$select public.update_plan({plan}, 'Late dinner', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', array[{casey}])$q$),
        (652, 'admin', '10 seconds later (setup)', 'ok', $q$update public.plan_pings set send_after = now() - interval '1 second' where plan_id = {plan}$q$),
        (653, 'sender', '...Casey''s phone isn''t handed over', 'count:1', $q$select count(*) from public.claim_due_plan_pings(200) c where c.plan_id = {plan} and c.kind = 'moved' and c.tokens = '{}'$q$),
        (654, 'casey', 'switches Plans on, but status pings off', 'ok', $q$update public.notification_prefs set ping_plans = true, pings_on = false where user_id = {casey}$q$),
        (655, 'casey', '...and goes to sleep', 'ok', $q$insert into public.statuses (user_id, status) values ({casey}, 'sleeping')$q$),
        (656, 'finn', 'moves it once more', 'ok', $q$select public.update_plan({plan}, 'Late dinner', now() + interval '6 hours', now() + interval '8 hours', 'America/Toronto', array[{casey}])$q$),
        (657, 'admin', '10 seconds later (setup)', 'ok', $q$update public.plan_pings set send_after = now() - interval '1 second' where plan_id = {plan}$q$),
        (658, 'sender', '...it''s delivered, silently', 'count:1', $q$select count(*) from public.claim_due_plan_pings(200) c where c.plan_id = {plan} and c.kind = 'moved' and c.quiet and c.tokens = array['ExponentPushToken[test-casey-p]']$q$),
        (659, 'casey', 'mutes Finn', 'ok', $q$insert into public.ping_mutes (user_id, muted_id) values ({casey}, {finn})$q$),
        (660, 'finn', 'cancels', 'ok', $q$select public.cancel_plan({plan})$q$),
        (661, 'sender', '..."cancelled" still knows the plan''s name, and the mute holds', 'count:1', $q$select count(*) from public.claim_due_plan_pings(200) c where c.plan_id = {plan} and c.kind = 'cancelled' and c.title = 'Late dinner' and c.tokens = '{}'$q$),
        (662, 'finn', 'asks Casey to brunch', 'ok', $q$select public.create_plan('Brunch', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', array[{casey}])$q$),
        (663, 'admin', 'note that plan''s id (setup)', 'count:1', $q$select count(*) from public.plans p where p.host_id = {finn} and p.title = 'Brunch' and set_config('den_test.plan', p.id::text, true) is not null$q$),
        (664, 'finn', 'cancels before that ping went', 'ok', $q$select public.cancel_plan({plan})$q$),
        (665, 'admin', '...so nobody hears a thing', 'count:0', $q$select count(*) from public.plan_pings where plan_id = {plan}$q$),
        (666, 'finn', 'asks Casey to lunch', 'ok', $q$select public.create_plan('Lunch', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', array[{casey}])$q$),
        (667, 'admin', 'note that plan''s id, and how often the sender''s been called (setup)', 'ok', $q$with quiet as (update public.ping_queue set send_after = null where send_after is not null) select set_config('den_test.plan', p.id::text, true), set_config('den_test.calls', (select count(*) from net.http_request_queue where url like '%/functions/v1/send-pings')::text, true) from public.plans p where p.host_id = {finn} and p.title = 'Lunch'$q$),
        (668, 'admin', 'the kick runs with only a plan ping due (setup)', 'ok', $q$select private.kick_send_pings()$q$),
        (669, 'admin', '...and calls the sender', 'count:1', $q$select count(*) from (select count(*) from net.http_request_queue where url like '%/functions/v1/send-pings') as c(n) where c.n = current_setting('den_test.calls')::int + 1$q$),
        (670, 'admin', 'lunch has started already (setup)', 'ok', $q$update public.plans set starts_at = now() - interval '10 minutes', ends_at = now() + interval '1 hour' where id = {plan}$q$),
        (671, 'sender', '...Casey still hears she''s invited', 'count:1', $q$select count(*) from public.claim_due_plan_pings(200) c where c.plan_id = {plan} and c.kind = 'asked'$q$),
        (672, 'finn', 'asks Casey to a snack', 'ok', $q$select public.create_plan('Snack', now() + interval '5 hours', now() + interval '7 hours', 'America/Toronto', array[{casey}])$q$),
        (673, 'admin', 'note that plan''s id (setup)', 'count:1', $q$select count(*) from public.plans p where p.host_id = {finn} and p.title = 'Snack' and set_config('den_test.plan', p.id::text, true) is not null$q$),
        (674, 'admin', 'Casey leaves the suite (setup)', 'ok', $q$delete from public.suite_members where user_id = {casey}$q$),
        (675, 'admin', '...her ping is forgotten', 'count:0', $q$select count(*) from public.plan_pings where plan_id = {plan}$q$),
        (676, 'admin', 'a nightly job deletes plans that ended over a week ago', 'count:1', $q$select count(*) from cron.job where jobname = 'plans-cleanup' and schedule = '20 4 * * *' and active and command like '%plans%7 days%'$q$),

        -- AJ. Approximate spots (0031_approx_locations.sql). By now Finn is alone in Suite P, so
        --     Casey (who left in 674) moves back in to look at his spot. Bob is in no suite.
        (677, 'admin', 'Casey moves back in with Finn (setup)',   'ok',      $q$insert into public.suite_members (suite_id, user_id, role) select id, {casey}, 'member' from public.suites where code = 'TESTPP'$q$),
        (678, 'finn',  'shares an exact spot, marked approximate', 'ok',     $q$insert into public.locations (user_id, lat, lng, approx) values ({finn}, 43.66123456, -79.39654321, true)$q$),
        (679, 'casey', 'only sees it rounded to ~1 km (2 decimal places)', 'count:1', $q$select count(*) from public.locations where user_id = {finn} and approx and lat = 43.66 and lng = -79.4$q$),
        (680, 'casey', 'switches Finn''s spot to precise',        'none',    $q$update public.locations set approx = false where user_id = {finn}$q$),
        (681, 'bob',   'someone outside the suite reads it',      'none',    $q$select count(*) from public.locations where user_id = {finn}$q$),
        (682, 'finn',  'an older app moves his pin without saying approximate or not', 'ok', $q$update public.locations set lat = 43.66987654, lng = -79.39123456 where user_id = {finn}$q$),
        (683, 'casey', 'it stays rounded to ~1 km',               'count:1', $q$select count(*) from public.locations where user_id = {finn} and approx and lat = 43.67 and lng = -79.39$q$),
        (684, 'finn',  'goes back to precise',                    'ok',      $q$update public.locations set lat = 43.66123456, lng = -79.39654321, approx = false where user_id = {finn}$q$),
        (685, 'casey', 'sees it rounded to ~10 m again',          'count:1', $q$select count(*) from public.locations where user_id = {finn} and not approx and lat = 43.6612 and lng = -79.3965$q$),

        -- AK. Google Calendar on the website (0032_google_calendar.sql). Google's permission is treated
        --     like a password: only the server gets at it, and only through its three functions.
        (686, 'sender', 'saves Google access for Casey', 'count:1', $q$select count(*) from public.save_google_access({casey}, 'casey@gmail.test', 'sealed-1') r where r = 'ok'$q$),
        (687, 'sender', 'asks for it back', 'count:1', $q$select count(*) from public.google_access({casey}, 'Casey@gmail.test') a where a.sealed = 'sealed-1'$q$),
        (688, 'sender', 'reads the table directly', 'refused', $q$select count(*) from public.google_calendar_access$q$),
        (689, 'casey', 'reads her own', 'refused', $q$select count(*) from public.google_calendar_access$q$),
        (690, 'casey', 'adds one straight into the table', 'refused', $q$insert into public.google_calendar_access (user_id, email, sealed) values ({casey}, 'x@gmail.test', 'x')$q$),
        (691, 'casey', 'changes hers', 'refused', $q$update public.google_calendar_access set sealed = 'x' where user_id = {casey}$q$),
        (692, 'casey', 'deletes hers directly', 'refused', $q$delete from public.google_calendar_access where user_id = {casey}$q$),
        (693, 'casey', 'calls the server''s "save" herself', 'refused', $q$select public.save_google_access({casey}, 'x@gmail.test', 'x')$q$),
        (694, 'casey', 'calls the server''s "read" herself', 'refused', $q$select count(*) from public.google_access({casey}, 'casey@gmail.test')$q$),
        (695, 'casey', 'calls the server''s "forget" herself', 'refused', $q$select count(*) from public.forget_google_access({casey}, null)$q$),
        (696, 'finn', 'suitemate reads Casey''s', 'refused', $q$select count(*) from public.google_calendar_access where user_id = {casey}$q$),
        (697, 'finn', 'calls "read" for Casey', 'refused', $q$select count(*) from public.google_access({casey}, 'casey@gmail.test')$q$),
        (698, 'finn', 'calls "forget" for Casey', 'refused', $q$select count(*) from public.forget_google_access({casey}, null)$q$),
        (699, 'anon', 'reads everyone''s', 'refused', $q$select count(*) from public.google_calendar_access$q$),
        (700, 'anon', 'calls "read" for Casey', 'refused', $q$select count(*) from public.google_access({casey}, 'casey@gmail.test')$q$),
        (701, 'sender', 'connects the same account again', 'count:1', $q$select count(*) from public.save_google_access({casey}, 'CASEY@gmail.test', 'sealed-2') r where r = 'ok'$q$),
        (702, 'admin', '...which replaces the old one', 'count:1', $q$select count(*) from public.google_calendar_access where user_id = {casey} and email = 'casey@gmail.test' and sealed = 'sealed-2'$q$),
        (703, 'sender', 'saves access for Bob, who''s in no suite', 'count:1', $q$select count(*) from public.save_google_access({bob}, 'bob@gmail.test', 'sealed') r where r = 'no_suite'$q$),
        (704, 'sender', 'connects a second account', 'count:1', $q$select count(*) from public.save_google_access({casey}, 'school@gmail.test', 'sealed-3') r where r = 'ok'$q$),
        (705, 'admin', '...and both are kept', 'count:2', $q$select count(*) from public.google_calendar_access where user_id = {casey}$q$),
        (706, 'sender', 'disconnects only the first, and gets it back', 'count:1', $q$select count(*) from public.forget_google_access({casey}, 'casey@gmail.test') f where f.sealed = 'sealed-2'$q$),
        (707, 'sender', '...the second still works', 'count:1', $q$select count(*) from public.google_access({casey}, 'school@gmail.test')$q$),
        (708, 'admin', 'has 5 accounts (setup)', 'ok', $q$insert into public.google_calendar_access (user_id, email, sealed) select {casey}, 'extra' || n || '@gmail.test', 'x' from generate_series(1, 4) n$q$),
        (709, 'sender', 'connects a sixth', 'count:1', $q$select count(*) from public.save_google_access({casey}, 'six@gmail.test', 'x') r where r = 'full'$q$),
        (710, 'sender', '...but one of the five can connect again', 'count:1', $q$select count(*) from public.save_google_access({casey}, 'school@gmail.test', 'sealed-4') r where r = 'ok'$q$),
        (711, 'sender', 'disconnects everything', 'count:5', $q$select count(*) from public.forget_google_access({casey}, null)$q$),
        (712, 'casey', 'lists a calendar with its account', 'ok', $q$insert into public.calendar_sources (user_id, calendar_key, name, color, mode, account) values ({casey}, 'google:acct', 'School', '#3DBE6A', 'off', 'school@gmail.test')$q$),
        (713, 'casey', 'changes a calendar''s account', 'ok', $q$update public.calendar_sources set account = 'casey@gmail.test' where user_id = {casey} and calendar_key = 'google:acct'$q$),
        (714, 'finn', 'suitemate reads Casey''s accounts', 'none', $q$select count(*) from public.calendar_sources where user_id = {casey} and account is not null$q$),
        (715, 'admin', 'Casey has access saved, and her account is deleted (setup)', 'ok', $q$with saved as (select public.save_google_access({casey}, 'casey@gmail.test', 'sealed-5')) delete from auth.users where id = {casey} and exists (select 1 from saved)$q$),
        (716, 'admin', '...and her Google access with it', 'count:0', $q$select count(*) from public.google_calendar_access where user_id = {casey}$q$)
      ) as v(nr, actor, label, expect, sql)
      order by nr
    loop
      -- 1. Become the actor.
      if t.actor in ('alice', 'bob', 'carol', 'casey', 'dana', 'erin', 'finn', 'gus') then
        execute 'set local role authenticated';
        perform set_config('request.jwt.claims',
          json_build_object('sub', case t.actor when 'alice' then alice when 'bob' then bob
                                                when 'carol' then carol
                                                when 'casey' then casey
                                                when 'erin' then erin when 'finn' then finn
                                                when 'gus' then gus else dana end,
                            'role', 'authenticated')::text, true);
      elsif t.actor = 'anon' then
        execute 'set local role anon';
        perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      elsif t.actor = 'sender' then  -- the send-pings Edge Function (B3b)
        execute 'set local role service_role';
        perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
      else  -- admin
        execute 'reset role';
        perform set_config('request.jwt.claims', '', true);
      end if;

      -- 2. Fill in the ids.
      q := t.sql;
      q := replace(q, '{alice}',      quote_literal(alice)      || '::uuid');
      q := replace(q, '{bob}',        quote_literal(bob)        || '::uuid');
      q := replace(q, '{carol}',      quote_literal(carol)      || '::uuid');
      q := replace(q, '{casey}',      quote_literal(casey)      || '::uuid');
      q := replace(q, '{dana}',       quote_literal(dana)       || '::uuid');
      q := replace(q, '{erin}',       quote_literal(erin)       || '::uuid');
      q := replace(q, '{finn}',       quote_literal(finn)       || '::uuid');
      q := replace(q, '{gus}',        quote_literal(gus)        || '::uuid');
      q := replace(q, '{suite_d}',    quote_literal(suite_d)    || '::uuid');
      q := replace(q, '{suite_a}',    quote_literal(suite_a)    || '::uuid');
      q := replace(q, '{suite_b}',    quote_literal(suite_b)    || '::uuid');
      q := replace(q, '{plan}',       'current_setting(''den_test.plan'')::uuid');
      q := replace(q, '{alice_item}', quote_literal(alice_item) || '::uuid');
      q := replace(q, '{bob_item}',   quote_literal(bob_item)   || '::uuid');
      q := replace(q, '{bob_hidden_item}', quote_literal(bob_hidden_item) || '::uuid');

      -- 3. Try it, catching any error.
      rows_n := null; err_state := null; err_msg := null;
      begin
        if q ilike 'select count(*)%' then
          execute q into rows_n;                 -- how many rows could they see?
        else
          execute q;
          get diagnostics rows_n = row_count;    -- how many rows did it change?
        end if;
      exception when others then
        err_state := sqlstate;
        err_msg := sqlerrm;
      end;

      -- 4. Judge it.
      if t.expect = 'none' then
        if err_state = '42501' then
          ok := true;  why := 'blocked: ' || err_msg;
        elsif err_state is null and rows_n = 0 then
          ok := true;  why := 'nothing visible / nothing changed (0 rows)';
        elsif err_state is null then
          ok := false; why := 'GOT THROUGH: ' || rows_n || ' row(s)';
        else
          ok := false; why := 'unexpected error (the test itself may be wrong): ' || err_msg;
        end if;

      elsif t.expect like 'count:%' then
        ok  := err_state is null and rows_n = split_part(t.expect, ':', 2)::int;
        why := coalesce('error: ' || err_msg,
                        'saw ' || rows_n || ', expected ' || split_part(t.expect, ':', 2));

      elsif t.expect = 'refused' then
        ok  := err_state in ('42501', '23514', '23503', 'P0001');
        why := coalesce('refused: ' || err_msg,
                        'NOT refused: ' || rows_n || ' row(s) went through');

      elsif t.expect = 'ok' then
        ok  := err_state is null and rows_n >= 1;
        why := coalesce('error: ' || err_msg, rows_n || ' row(s), as it should');

      else  -- 'error:X'
        ok  := err_msg = split_part(t.expect, ':', 2);
        why := coalesce('stopped with: ' || err_msg, 'NOT stopped, it went through');
      end if;

      report := report || jsonb_build_object(
        'n', t.nr,
        'verdict', case when ok then 'PASS' else 'FAIL' end,
        'who', t.actor, 'attempt', t.label, 'details', why);
    end loop;

    -- ===== undo: throw everything above away =====
    raise exception using errcode = 'DENRB', message = 'undo test data';
  exception when sqlstate 'DENRB' then
    null;  -- rolled back on purpose; `report` survives, the data doesn't
  end;

  -- Summary line.
  select count(*) into fails from jsonb_array_elements(report) e where e->>'verdict' = 'FAIL';
  report := report || jsonb_build_object(
    'verdict', case when fails = 0 then 'PASS' else 'FAIL' end,
    'who', 'summary',
    'attempt', jsonb_array_length(report) || ' attempts',
    'details', case when fails = 0 then 'all good, the bouncer works'
                    else fails || ' FAILED: read the FAIL lines above' end);

  -- Proof nothing was left behind.
  select (select count(*) from auth.users where id in (alice, bob, carol, casey, dana, erin, finn, gus))
       + (select count(*) from public.suites where code in ('TESTAA','TESTBB','TESTCC','TESTDD','TESTEE','TESTFF','TESTFK','TESTPP') or id in (suite_a, suite_b, suite_d))
       + (select count(*) from public.shopping_items where name like 'test:%' or id in (alice_item, bob_item, bob_hidden_item))
       + (select count(*) from public.locations where user_id in (alice, bob, carol, casey, dana, finn))
       + (select count(*) from public.push_tokens where token like 'ExponentPushToken[test-%')
       + (select count(*) from public.ping_queue where user_id in (alice, bob, carol, casey, dana, erin, finn, gus))
       + (select count(*) from public.notification_prefs where user_id in (alice, bob, carol, casey, dana, erin, finn, gus))
       + (select count(*) from public.ping_mutes where user_id in (alice, bob, carol, casey, dana, erin, finn, gus)
                                                   or muted_id in (alice, bob, carol, casey, dana, erin, finn, gus))
       + (select count(*) from public.calendar_events where user_id in (alice, bob, carol, casey, dana, erin, finn, gus))
       + (select count(*) from public.calendar_sources where user_id in (alice, bob, carol, casey, dana, erin, finn, gus))
       + (select count(*) from public.calendar_links where user_id in (alice, bob, carol, casey, dana, erin, finn, gus))
       + (select count(*) from public.google_calendar_access where user_id in (alice, bob, carol, casey, dana, erin, finn, gus))
       + (select count(*) from public.plans where host_id in (alice, bob, carol, casey, dana, erin, finn, gus) or suite_id in (suite_a, suite_b, suite_d))
       + (select count(*) from public.plan_people where user_id in (alice, bob, carol, casey, dana, erin, finn, gus))
       + (select count(*) from public.plan_changes where suite_id in (suite_a, suite_b, suite_d))
       + (select count(*) from public.plan_pings where to_user in (alice, bob, carol, casey, dana, erin, finn, gus)
                                                   or from_user in (alice, bob, carol, casey, dana, erin, finn, gus))
       + (select count(*) from storage.objects where bucket_id = 'avatars'
             and (storage.foldername(name))[1] in (alice::text, bob::text, carol::text, casey::text, dana::text))
    into leftovers;
  report := report || jsonb_build_object(
    'verdict', case when leftovers = 0 then 'PASS' else 'FAIL' end,
    'who', 'cleanup',
    'attempt', 'no test data left behind',
    'details', leftovers || ' leftover row(s)');

  return query
    select (e.v->>'n')::int, e.v->>'verdict', e.v->>'who', e.v->>'attempt', e.v->>'details'
      from jsonb_array_elements(report) with ordinality as e(v, i)
     order by e.i;
end;
$fn$;

select * from pg_temp.den_rls_check();
