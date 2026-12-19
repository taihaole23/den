# den. — roadmap

What's done, what's next, and what's parked. Keep this in the repo root.
Tick things off as you go (`- [x]`).

## ✅ Done
- [x] App design: Figtree, pastel statuses, island nav, black status card, motion and haptics
- [x] Onboarding: welcome, profile, find / create / join suite, invite with code + QR
- [x] Email sign-in with one-time codes, sent from codes@den.ericzhong.ca (Resend)
- [x] Branded email templates (sign in, confirm signup, change email)
- [x] Supabase database with RLS, column grants, and an automated attack test (`rls_check.sql`)
- [x] Real profiles, suites, statuses, shopping list
- [x] Status "ran out" card, custom time picker, "until I change", looping status wheel
- [x] Live updates with Realtime (private channels), incl. joins, leaves and profile changes
- [x] Leave suite (hold to confirm)
- [x] Red-team security review + batch 1 and batch 2 fixes
- [x] Owner buttons: hold to remove a member (with the "dust" exit), new invite code, live "you were removed" notice
- [x] Dev tools: network error toggle, expire-status button
- [x] Map tab v1: opt-in live location while den. is open, latest point only, owner pins the suite's home spot,
      fly-to avatar row, MapLibre + OpenFreeMap with the muted "den." style. Works on Android.
- [x] Development build: den. installed as its own app (EAS), with app icon, notification icon and splash
- [x] Settings rebuilt to the design, owner-only suite rename, haptics switch
- [x] Sign out everywhere (Settings → Account, tap twice)
- [x] Profile page: name + colour · delete account (Edge Function, attack-tested) · change email · photo / emoji / initial avatars (location data stripped and checked)
- [x] Push notifications B1–B4: save/forget phone tokens, pings card on Home, ping queue + cron sender, notification settings + quiet hours + per-roommate mute (10 s debounce, 5 s cron)

## 🔜 Next (in order)
- [ ] Push notifications, the rest (plan: docs/TECH-NOTES.md section 8)
  - [ ] B5: tap a ping → opens that roommate's page (also when the app was closed; roommate left; signed out)
        Built + browser-tested 2026-12-18; phone test still to do. Also clears old pings when den. opens.
  - [x] B6: Enhanced Security for Push on (Expo access token only in Supabase secrets). Tested 2026-12-18:
        real pings still arrive, a send without the token is refused.
  - [ ] B7: red-team the push system (report: docs/push-security-review.md, 2026-12-18)
    - [x] Run `0023` (takes back the server's unused `ping_queue` rights) + rls_check (all PASS, 2026-12-18)
    - [ ] Fix #1: one bad phone address can wipe out other suites' pings (send-pings redeploy)
          Built 2026-12-18 + tested locally (send_pings_check.mjs); redeploy + phone test still to do.
    - [ ] Fix #2: 2-minute cooldown so one roommate can't ping the suite every 11 s
          Built 2026-12-18 (`0024`, tests 420–444); run it + rls_check + phone test still to do.
    - [x] Decide #5: leave lock-screen text as is (2026-12-18)
- [ ] Get your real roommates using it for a week; note what annoys you
- [ ] README with screenshots / GIF, tech stack, and a security section
- [ ] 30–60s demo video: two phones, live status change, list item dropping in

## 🧪 Built but not fully tested / come back to
- [ ] Change email: test it for real against den-dev (only tested in the browser with fake replies so far)
- [ ] Two-phone check after push B3: a status change still shows up live for the other person
      (B3 changed how statuses are read)
- [ ] Pings card on Home: visual pass against the design screenshots (built from a written description;
      the screenshots never came through)
- [ ] Push receipts: check Expo's later "delivered or why not" answer, not just the first "accepted" one
- [ ] Photos offline: confirm a roommate's photo still shows from the phone's cache with no internet
- [ ] Settings help section
- [ ] Decide how den. reaches roommates' phones: Google Play (internal testing), a direct APK link,
      and/or EAS Update for over-the-air fixes (deliberately undecided so far)

## 🎨 Polish (when you feel like it)
- [ ] Fewer nested boxes / more confident layouts (the email lesson, applied to the app)
- [ ] Animated in-app splash: status dot that cycles colours (icon "the full stop" + static splash already done)
- [ ] Choose your icon's dot colour (alternate app icons). Needs its own build. Skipped 2026-12-09: no plugin states Expo SDK 58 support, and they all switch off MainActivity, with open bugs (reloads on dark-mode change, deep links)
- [ ] Dark mode: dark theme + dark splash + switch `userInterfaceStyle` to `automatic`, all together in one future build
- [ ] Shopping list item details: "I'll grab it", notes, quantity (tap row = details, tap circle = check)
- [ ] Reverse avatar flight when going back from a roommate's page
- [ ] "Until I change" placement and the 24h "still home?" nudge
- [ ] Map labels in Figtree instead of Noto Sans (needs self-hosted map fonts)
- [ ] Roommate's avatar as the picture in a ping (photos are private, so links expire after 1 h)
- [ ] Startup CHANNEL_ERROR 1001 (recovers on its own; revisit if it ever doesn't)

## 🧩 Features for later
- [ ] Plans / events (dinner night, movie night) — the + menu's "New plan"
- [ ] Pings for the shopping list and plans: bring back the design's "also ping me about" switches (left out of B4 until these send pings)
- [ ] Real roommate schedules (currently fake)
- [ ] Nudge: tap an idle roommate on the Map to push them a "check in!" reminder (own "nudges" notification channel)
- [ ] Map v2: share in the background + arrive / leave alerts (needs a new build + Google Play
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
- [ ] Consider (optional; B7 #3 recommends doing it): move den. into a free Expo organization and send pings
      with a low-role robot user's token instead of my personal one, so a leaked token could only send pings
      (the personal one can also publish over-the-air updates to every phone)
- [ ] In the release build: code signing for over-the-air updates (B7 #3), so phones refuse unsigned updates

## 📚 Learning (so you can explain every layer)
- [ ] Catch-up walkthrough: folders, components, routing, shared state, one animation
- [ ] Walk through `MyStatus.tsx`, `realtime.ts`, and one migration line by line
- [ ] Be able to tell one hard-problem story end to end (soft delete vs undo, or the race-condition fixes)
- [ ] Keep HOW-IT-WORKS.md in your own words
