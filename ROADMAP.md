# den. — roadmap

What's done, what's next, and what's parked. Keep this in the repo root.
Tick things off as you go (`- [x]`).

## ✅ Done
- [x] App design: Figtree, pastel statuses, island nav, black status card, motion and haptics
- [x] Onboarding: welcome, profile, find / create / join suite, invite with code + QR
- [x] Email sign-in with one-time codes, sent from codes@den.ericzhong.ca (Resend)
- [x] Branded email templates (sign in + confirm signup)
- [x] Supabase database with RLS, column grants, and an automated attack test (`rls_check.sql`)
- [x] Real profiles, suites, statuses, shopping list
- [x] Status "ran out" card, custom time picker, "until I change"
- [x] Live updates with Realtime (private channels)
- [x] Leave suite (hold to confirm)
- [x] Red-team security review + batch 1 and batch 2 fixes
- [x] Dev tools: network error toggle, expire-status button
- [x] Sign out everywhere (Settings → Account, tap twice)

## 🔜 Next (in order)
- [ ] Profile page (Settings → Profile), in 4 phases: name + colour (built) · delete account (deployed + tests pass) · change email (built: change 2 dashboard settings, then test) · photos (photo / emoji / initial: all 4 steps built; step 4 photos test on the web now, camera + phone cache with the next development build)
- [ ] Settings rebuilt to the design (built: run `0013_rename_suite.sql`, then test) · help section later (notifications row: done in push B4)
- [ ] Owner buttons: Remove member (roommate screen) and New code (invite screen)
- [ ] Development build: den. installed as its own app on your phone (new build needed for: expo-image, expo-image-picker, expo-image-manipulator)
- [ ] Push notifications (opt-in pings, e.g. "Jordan's asleep") · must: Sign out everywhere deletes all my push tokens (plan: docs/TECH-NOTES.md section 8) · B1–B3 built · B4 notification settings built (run `0021`, then test) · next: B5 tap → roommate page, B6 Enhanced Security, B7 red-team
- [ ] Get your real roommates using it for a week; note what annoys you
- [ ] README with screenshots / GIF, tech stack, and a security section
- [ ] 30–60s demo video: two phones, live status change, list item dropping in

## 🎨 Polish (when you feel like it)
- [ ] Fewer nested boxes / more confident layouts (the email lesson, applied to the app)
- [ ] Wordmark idea: status dot that cycles colours on the splash screen; icon = white "d" + coloured dot on black (icon + static light splash images made 2026-12-09, concept "the full stop"; the animated in-app splash is still to do)
- [ ] Choose your icon's dot colour (alternate app icons). Needs its own build. Skipped 2026-12-09: no plugin states Expo SDK 58 support, and they all switch off MainActivity, with open bugs (reloads on dark-mode change, deep links)
- [ ] Dark mode: dark theme + dark splash + switch `userInterfaceStyle` to `automatic`, all together in one future build
- [ ] Shopping list item details: "I'll grab it", notes, quantity (tap row = details, tap circle = check)
- [ ] Reverse avatar flight when going back from a roommate's page
- [ ] "Until I change" placement and the 24h "still home?" nudge
- [ ] Startup CHANNEL_ERROR 1001 (recovers on its own; revisit if it ever doesn't)

## 🧩 Features for later
- [ ] Plans / events (dinner night, movie night) — the + menu's "New plan"
- [ ] Pings for the shopping list and plans: bring back the design's "also ping me about" switches (left out of B4 until these send pings)
- [ ] Real roommate schedules (currently fake)
- [ ] Map tab v1: opt-in live location while den. is open (off by default), latest point only (no history),
      pulsing ring if < 5 min old, "12m ago" after, idle after 24h (faded + yellow dot), non-sharers only in
      the avatar row (faded, no pin), owner pins the suite's home spot, pause = wipe my location, floating avatar row + tap pin/avatar to fly there.
      MapLibre + OpenFreeMap tiles (free, no card) with a custom muted "den." style.
- [ ] Nudge: tap an idle roommate to push them a "check in!" reminder (needs push notifications first)
- [ ] Map v2: share in the background + arrive / leave alerts (needs the development build + Google Play
      background-location declaration)
- [ ] Google sign-in
- [ ] iOS (needs an Apple Developer account)

## 🔒 Before public release
- [ ] CAPTCHA on sign-in (Cloudflare Turnstile, via a web view)
- [ ] Encrypted session storage on the phone (instead of AsyncStorage)
- [ ] Remaining "before public release" items in docs/security-review.md (info leaks, bigger email limit, usage alerts)
- [ ] Separate production Supabase project (`den`), apart from `den-dev`
- [ ] Privacy policy + Google Play data safety form
- [ ] Google Play's "delete your account" web link (a page that lets people ask for deletion without the app)
- [ ] Decide whether deleting your account should ask for a fresh sign-in code first
- [ ] Changing your email: turn "Secure email change" back on (both addresses confirm), or ask for a code to the current email first
- [ ] SPF / DMARC for the main ericzhong.ca domain (Cloudflare's suggestion)

## 📚 Learning (so you can explain every layer)
- [ ] Catch-up walkthrough: folders, components, routing, shared state, one animation
- [ ] Walk through `MyStatus.tsx`, `realtime.ts`, and one migration line by line
- [ ] Be able to tell one hard-problem story end to end (soft delete vs undo, or the race-condition fixes)
- [ ] Keep HOW-IT-WORKS.md in your own words
