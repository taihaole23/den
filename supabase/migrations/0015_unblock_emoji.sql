-- =====================================================================
-- den. — 0015_unblock_emoji.sql   (Profile pictures, step 2 follow-up, 2026-12-08)
--
-- TO UNDO (paste into the SQL Editor and run):
--
--   delete from private.avatar_emojis where emoji in ('🖕', '🍆', '💦');
--   (Anyone using one of them goes back to their initial: 0014's `on delete set null`.)
-- ---------------------------------------------------------------------
--
-- WHAT THIS IS FOR
-- 0014 left three emoji off the avatar list for being rude: 🖕 🍆 💦.
-- Decision (2026-12-08): den. doesn't censor emoji. Each dorm decides for
-- itself what's okay. So they go back on the list, and the app's copy
-- (src/lib/avatarEmojiList.ts) has them again too: 1,109 in all.
--
-- The list still keeps out words, two emoji at once, skin tones and the
-- like. That's about saves working reliably, not about taste.
--
-- `on conflict do nothing`: safe to run twice.
--
-- How to run: Supabase dashboard → SQL Editor → New query → paste → Run.
-- Then re-run supabase/tests/rls_check.sql: every line must say PASS
-- (test 182 is new, and FAILS before this).
-- =====================================================================

insert into private.avatar_emojis (emoji) values
  ('🖕'), ('🍆'), ('💦')
on conflict do nothing;

-- Check afterwards (read-only): should say 1109.
--   select count(*) from private.avatar_emojis;
