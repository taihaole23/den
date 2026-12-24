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
- [x] Push notifications B5–B7 (2026-12-18): tap a ping → roommate's page · Enhanced Security for Push
      (token only in Supabase secrets) · red-team review (docs/push-security-review.md) with fixes:
      `0023` revoked unused queue rights, send-pings sends one request per ping, `0024` 2-minute cooldown
- [x] Invite links + QR scanner (2026-12-20): `den.ericzhong.ca/join/CODE` opens the app (verified App Links,
      no chooser, works signed out), den.-styled scanner, web version at den.ericzhong.ca/app. Phone-tested.
      Same build carries background location, secure store and webview for later, plus the white app icon

## 🔜 Next (in order)
- [ ] Ping faces + Poke (built 2026-12-18; `0025` run, rls_check PASS, send-pings + poke deployed). Phone test still to do:
      photo on a status ping · loud poke when awake · silent poke when asleep / quiet hours · muted = nothing · tap opens the poker
- [ ] Get your real roommates using it for a week; note what annoys you
- [x] README with an animated demo, feature pictures, tech stack and a security section (2026-12-23)
- [ ] 30–60s demo video: two phones, live status change, list item dropping in

## 🧪 Built but not fully tested / come back to
- [ ] Change email: test it for real against den-dev (only tested in the browser with fake replies so far)
- [ ] Two-phone check after push B3: a status change still shows up live for the other person
      (B3 changed how statuses are read)
- [ ] Invite link join screen (`/join/CODE`), in the browser against den-dev (only tested with fake replies so far):
      signed in, no suite → "Join Suite X?" card → Join → Home · Not now → "find your suite." ·
      signed out → Welcome → sign in → back on the card · junk link `/join/hello` → "that link didn't work." ·
      in another suite → "You're in Suite 3A…" (nothing left) · in that suite → "already in" → Home ·
      owner makes a new code, old link → "That code's gone stale."
- [ ] Pings card on Home: visual pass against the design screenshots (built from a written description;
      the screenshots never came through)
- [ ] Push receipts: check Expo's later "delivered or why not" answer, not just the first "accepted" one
- [ ] Photos offline: confirm a roommate's photo still shows from the phone's cache with no internet
- [x] Settings help section, privacy + terms links, Open source page, mute on the roommate page (2026-12-23)
- [x] Location sharing page: Precise / Approximate / Off, chosen once in Settings (2026-12-23; run `0031` before pushing)
- [x] How den. reaches phones: a direct APK link, plus over-the-air updates (2026-12-23)

## 🎨 Polish (when you feel like it)
- [ ] Fewer nested boxes / more confident layouts (the email lesson, applied to the app)
- [ ] Animated in-app splash: status dot that cycles colours (icon "the full stop" + static splash already done)
- [ ] Choose your icon's dot colour (alternate app icons). Needs its own build. Skipped 2026-12-09: no plugin states Expo SDK 58 support, and they all switch off MainActivity, with open bugs (reloads on dark-mode change, deep links)
- [ ] Dark mode: dark theme + dark splash + switch `userInterfaceStyle` to `automatic`, all together in one future build
- [ ] Shopping list item details: "I'll grab it", notes, quantity (tap row = details, tap circle = check)
- [ ] Reverse avatar flight when going back from a roommate's page
- [ ] "Until I change" placement and the 24h "still home?" nudge
- [ ] Map labels in Figtree instead of Noto Sans (needs self-hosted map fonts)
- [ ] "Add to iPhone" popup, picture 3: match it to a real screenshot of the iPhone's last step (the one with the Add
      button). Drawn in two places: `site/public/index.html` and `src/components/iphone/AddToIphoneSheet.tsx`
- [ ] Startup CHANNEL_ERROR 1001 (recovers on its own; revisit if it ever doesn't)

## 🧩 Features for later
- [x] Plans / events (2026-12-22): ask roommates, pick a time on a shared calendar, tickets on Home, pings
- [x] Calendar tab on a computer (2026-12-23): anyone's week, this week and next
- [ ] Pings for the shopping list, with its switch in the design's "also ping me about" (Plans is there since 2026-12-22)
- [x] Real roommate schedules (2026-12-20): calendar import + Settings → Calendar. Phone test pending
- [ ] ~~Map v2: share in the background + arrive / leave alerts~~ Dropped 2026-12-20: Google Play's
      background-location declaration is too much hassle. The Map stays "only while den. is open".
- [x] Google sign-in (2026-12-19): phone + web, same Gmail links to the existing email account
- [ ] iOS (needs an Apple Developer account)

## 🔒 Release (decided 2026-12-23: the finish line is the APK download on den.ericzhong.ca)
Google Play isn't part of it: no 12 testers, no store listing. Steps: `docs/android-release.md`.

**Done**
- [x] Production Supabase project `den`, apart from `den-dev` (2026-12-23)
- [x] Encrypted saved login on the phone, no copies in Google Drive backups, no draw-over-apps permission (2026-12-23)
- [x] Release build settings: APK, numbers itself, always the production database (2026-12-23)
- [x] Backup every Sunday by itself (`scripts/schedule-backup.ps1`, 2026-12-23)
- [x] Privacy policy, terms and delete-account pages

**To do, in order**
- [ ] Two-step sign-in on Expo, GitHub, Supabase, Cloudflare, Resend and Google
- [ ] Google sign-in: publish the consent screen (out of Testing)
- [x] First backup of `den` (2026-12-23)
- [ ] Turn on the Sunday backup: run `scripts/schedule-backup.ps1` once
- [ ] Save the signing key somewhere safe, and check its SHA-256 matches `assetlinks.json`
- [ ] Release build, then the phone checklist
- [x] Make the `den` repository public, and add a release with `den.apk` (v1.0.0, 2026-12-23)
- [x] Website: connect the Download button, add GitHub to `/privacy` (2026-12-23). Live once pushed. **= released**

**Soon after**
- [ ] Register `ca.ericzhong.den` in Play Console as an app outside Play, before Android requires it (2027)
- [ ] An "update den." card for when a new APK is needed (over-the-air updates can't change phone code)
- [ ] With the next development build: `react-native-worklets` to 0.13.3 (it must match the installed build)
- [ ] CAPTCHA on sign-in (Cloudflare Turnstile, via a web view): bots could use up the emails
- [ ] Changing your email: two-code screen, then turn "Secure email change" on (both addresses confirm)
- [ ] Decide whether deleting your account should ask for a fresh sign-in code first
- [ ] Remaining items in docs/security-review.md (info leaks, bigger email limit, usage alerts)
- [ ] SPF / DMARC for the main ericzhong.ca domain (Cloudflare's suggestion)
- [ ] Consider (B7 #3 recommends it): move den. into a free Expo organization and send pings with a low-role
      robot user's token, so a leaked token could only send pings (mine can also publish updates to every phone)
- Signed over-the-air updates (B7 #3): not possible for free, Expo only has them on paid plans

**Only if den. ever goes on Google Play**
- [ ] Closed test: 12 testers for 14 days in a row
- [ ] Use **our own** signing key in Play App Signing at the first upload, so Play and APK copies can update each
      other. With a Google-made key instead: add its SHA-1 as a second Android OAuth client, and its SHA-256 to `assetlinks.json`
- [ ] Play wants an app bundle, not an APK: add a build profile for it
- [ ] Data safety form (fill it from `/privacy`). Include **Calendar events**: collected, shared with suitemates only
      (not third parties), optional, deletable. Calendar links and Plans too
- [ ] Developer name must match `/delete-account`

## 📚 Learning (so you can explain every layer)
- [ ] Catch-up walkthrough: folders, components, routing, shared state, one animation
- [ ] Walk through `MyStatus.tsx`, `realtime.ts`, and one migration line by line
- [ ] Be able to tell one hard-problem story end to end (soft delete vs undo, or the race-condition fixes)
- [ ] Keep HOW-IT-WORKS.md in your own words
