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
-- sender (service_role, actor 'sender') can only read it and mark pings sent, quick changes
-- become one ping, repeats are skipped, quiet changes and "ran out" queue nothing, and nobody
-- can read "Let the suite know" back (269–273). Run 0018 BEFORE this script: it needs the
-- ping_queue table (or it stops with an error).
-- Tests 274–317 are sending pings (0019_send_pings.sql + 0020_send_pings_cron.sql): only the
-- sender can claim pings or delete dead phones, nothing is sent early or twice, the sender's own
-- phone and sleeping roommates are left out, pings that ran out, went stale or whose sender left
-- are skipped, the cron kick only calls the function when something is due, and deleting an
-- account deletes its queue row. Run 0019 AND 0020 first (306–312 need 0020's cron job and Vault secrets).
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
--   sender the send-pings Edge Function (role service_role, nobody signed in)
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
  suite_a constant uuid := '5a1e0000-0000-4000-8000-00000000000a';
  suite_b constant uuid := '5a1e0000-0000-4000-8000-00000000000b';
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
  if exists (select 1 from public.suites where code in ('TESTAA','TESTBB','TESTCC','TESTXX')) then
    raise exception 'A real suite already uses code TESTAA, TESTBB, TESTCC or TESTXX. Change the codes in this script.';
  end if;

  begin  -- ===== everything from here to "undo" gets rolled back =====

    ---------------------------------------------------------------
    -- SETUP (as postgres, the admin, who ignores RLS)
    ---------------------------------------------------------------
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
        --    moment in every test ("due 30 s from now" is exact).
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
        (239, 'admin', 'Dana''s "down to hang" waits 30 s to be sent', 'count:1', $q$select count(*) from public.ping_queue where user_id = {dana} and status = 'hang' and send_after = now() + interval '30 seconds'$q$),

        --    Debounce: three quick changes = one row, for the last one.
        (240, 'dana',  'changes to studying (the app''s way: update + read back)', 'ok', $q$update public.statuses set status = 'studying', ends_at = null, note = null, let_suite_know = true where user_id = {dana} returning status, ends_at, note, updated_at$q$),
        (241, 'dana',  '...then guests over',                     'ok',      $q$update public.statuses set status = 'guests' where user_id = {dana}$q$),
        (242, 'dana',  '...then sleeping',                        'ok',      $q$update public.statuses set status = 'sleeping' where user_id = {dana}$q$),
        (243, 'admin', 'Dana has ONE queued ping, not three',     'count:1', $q$select count(*) from public.ping_queue where user_id = {dana}$q$),
        (244, 'admin', '...for sleeping, due 30 s from now',      'count:1', $q$select count(*) from public.ping_queue where user_id = {dana} and status = 'sleeping' and send_after = now() + interval '30 seconds'$q$),

        --    The sender: read, and mark sent. Nothing else.
        (245, 'sender', 'reads Dana''s waiting ping',             'count:1', $q$select count(*) from public.ping_queue where user_id = {dana} and send_after is not null$q$),
        (246, 'sender', 'marks it sent',                          'ok',      $q$update public.ping_queue set sent_status = status, sent_ends_at = ends_at, send_after = null where user_id = {dana}$q$),
        (247, 'sender', 'rewrites what Dana''s ping says',        'refused', $q$update public.ping_queue set status = 'out' where user_id = {dana}$q$),
        (248, 'sender', 'adds a ping of its own',                 'none',    $q$insert into public.ping_queue (user_id, status, send_after) values ({bob}, 'home', now())$q$),
        (249, 'sender', 'deletes Dana''s row',                    'none',    $q$delete from public.ping_queue where user_id = {dana}$q$),

        --    Repeats: Dana was last pinged "sleeping" (no end time).
        (250, 'dana',  'changes to home',                         'ok',      $q$update public.statuses set status = 'home' where user_id = {dana}$q$),
        (251, 'admin', 'a "home" ping is waiting',                'count:1', $q$select count(*) from public.ping_queue where user_id = {dana} and status = 'home' and send_after is not null$q$),
        (252, 'dana',  '...and back to sleeping within 30 s',     'ok',      $q$update public.statuses set status = 'sleeping' where user_id = {dana}$q$),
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
        (280, 'sender', 'finds nothing before its 30 s are up',   'count:0', $q$select count(*) from public.claim_due_pings()$q$),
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

        --    Cron: every 30 s, and a web request only when something is due.
        (306, 'admin', 'the send-pings job runs every 30 seconds', 'count:1', $q$select count(*) from cron.job where jobname = 'send-pings' and schedule = '30 seconds' and active$q$),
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
        (317, 'admin', 'her queue row went with it (cascade)',    'count:0', $q$select count(*) from public.ping_queue where user_id = {dana}$q$)
      ) as v(nr, actor, label, expect, sql)
      order by nr
    loop
      -- 1. Become the actor.
      if t.actor in ('alice', 'bob', 'carol', 'casey', 'dana') then
        execute 'set local role authenticated';
        perform set_config('request.jwt.claims',
          json_build_object('sub', case t.actor when 'alice' then alice when 'bob' then bob
                                                when 'carol' then carol
                                                when 'casey' then casey else dana end,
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
      q := replace(q, '{suite_a}',    quote_literal(suite_a)    || '::uuid');
      q := replace(q, '{suite_b}',    quote_literal(suite_b)    || '::uuid');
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
  select (select count(*) from auth.users where id in (alice, bob, carol, casey, dana))
       + (select count(*) from public.suites where code in ('TESTAA','TESTBB','TESTCC','TESTFK') or id in (suite_a, suite_b))
       + (select count(*) from public.shopping_items where name like 'test:%' or id in (alice_item, bob_item, bob_hidden_item))
       + (select count(*) from public.locations where user_id in (alice, bob, carol, casey, dana))
       + (select count(*) from public.push_tokens where token like 'ExponentPushToken[test-%')
       + (select count(*) from public.ping_queue where user_id in (alice, bob, carol, casey, dana))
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
