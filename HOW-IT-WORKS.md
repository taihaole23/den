# How den. works (and how we've been building it)

A plain-English guide to the project, for when you come back later and need to
remember what's going on.

---

## 1. The big picture

den. is a phone app, but right now it's **only the front end** (what you see
and tap). There is no server or database yet. Everything you see comes from a
file of fake people and fake data. When you change your status, it changes
in your phone's memory only, and resets when you reload.

That's on purpose. We build and polish the screens first, then later plug in a
real backend (Supabase or Firebase) so roommates can see each other for real.

```
 What exists now                      What comes later
 ───────────────                      ────────────────
 Screens + animations   ◄── fake ──   src/data/mock.ts
                            data

 Screens + animations   ◄── real ──   Supabase / Firebase (server)
                            data
```

---

## 2. The tools, and what each one does

| Tool | What it is | Why we use it |
|---|---|---|
| **React Native** | A way to write phone apps in JavaScript/TypeScript | One codebase for Android (and iOS later) |
| **Expo** | A toolkit on top of React Native | Runs the app without Android Studio, handles fonts, haptics, etc. |
| **Expo Router** | Navigation (moving between screens) | Each file in `src/app/` automatically becomes a screen |
| **TypeScript** | JavaScript with types (`.ts` / `.tsx` files) | Catches mistakes like typos in names before you run the app |
| **Reanimated** | Animation library | Smooth fades, slides, scale-on-press |
| **expo-haptics** | Phone vibration | The little "tap" you feel on buttons |
| **Git** | Saves snapshots of your code | So you can go back if something breaks |

`package.json` lists every library the app uses. `node_modules/` is where
they're downloaded to (never edit it, and it isn't saved in git).

---

## 3. The process we follow (the loop)

Every feature has gone through the same small loop:

1. **Pick one small thing.** e.g. "the + bubble menu on Home". Not "the whole Home screen".
2. **Look at the design.** The screenshots in `design/` are the target.
3. **Explain first.** Say in plain English what gets built and which files it touches.
4. **Build it.** New files go in the right folder (see section 4).
5. **Check it.** Run `npx tsc --noEmit` (type check) and `npx expo lint` (style check).
6. **You try it.** Run the app (section 7) and click around in the browser.
7. **Fix what feels wrong.** e.g. "too wobbly" → we switched to smooth, non-bouncy animations.
8. **Commit.** Save a snapshot in git with a short message.

Then repeat with the next small thing. Your git history is basically a diary of
this loop:

```
Set up Expo app with web support
Add theme, Figtree font, Reanimated and haptics with test screen
Add Expo Router with floating island tab bar and placeholder screens
Build Home screen with mock roommates, vibe banner and status card
Polish home screen header, scrolling and refresh
Add + bubble menu on home screen
Add Change Status screen with shared state
Add roommate detail screen with avatar transition
Add shared shopping list with check, swipe-to-delete and undo
Add welcome and profile onboarding screens, ... invite sheet
```

Notice the order: **foundation first** (theme, fonts, navigation), then one
screen at a time, each building on what already exists.

---

## 4. Where everything lives (folder map)

```
den/
├── HOW-IT-WORKS.md      ← this file
├── design/              ← the mockup screenshots we're matching
├── app.json             ← app name, icon, Android package name
├── package.json         ← list of libraries
└── src/
    ├── app/             ← SCREENS. Every file here is a page you can visit.
    ├── components/      ← REUSABLE PIECES used by screens (buttons, rows, cards)
    ├── state/           ← SHARED MEMORY that many screens read (my status, the list, the suite)
    ├── data/mock.ts     ← FAKE DATA still left (my starting status)
    ├── data/mockMap.ts  ← the Map's shapes + where the map starts if there's nothing to show (nothing fake left)
    ├── lib/             ← HELPERS (fun copy text, small utilities, the Supabase connection)
    └── theme.ts         ← ALL colours, fonts, sizes, radii, animation timings
```

A simple rule of thumb:
- **"I want to change what a screen shows"** → `src/app/`
- **"I want to change how a button/row/card looks everywhere"** → `src/components/`
- **"I want to change a colour or font size"** → `src/theme.ts`
- **"I want to change what the roommate page says with no calendar"** → `src/lib/roommateCopy.ts`
- **"I want to change the jokey text"** → `src/lib/` (e.g. `statusCopy.ts`)

---

## 5. How screens work (Expo Router)

Expo Router turns **files into screens**. The file path is the address:

| File | Address | Screen |
|---|---|---|
| `src/app/(tabs)/(home)/index.tsx` | `/` | Home ("who's home.") |
| `src/app/(tabs)/(home)/roommate/[id].tsx` | `/roommate/jordan` | A roommate's detail page |
| `src/app/(tabs)/list.tsx` | `/list` | Shared shopping list |
| `src/app/(tabs)/map.tsx` | `/map` | Map ("where's everyone."): you and your real suitemates, browser only for now |
| `src/app/(tabs)/week.tsx` | `/week` | Calendar tab, on a computer only (a narrow window goes to Home) |
| `src/app/(tabs)/settings.tsx` | `/settings` | Settings (see "Settings" in section 12) |
| `src/app/profile.tsx` | `/profile` | Settings → Profile ("you.") |
| `src/app/change-email.tsx` | `/change-email` | Profile → Email → Change (new email, then a code) |
| `src/app/location-sharing.tsx` | `/location-sharing` | Settings → Location sharing: Precise / Approximate / Off |
| `src/app/help.tsx` | `/help` | Settings → Help and feedback ("help.") |
| `src/app/licenses.tsx` | `/licenses` | Settings → Open source ("open source.") |
| `src/app/status.tsx` | `/status` | Change Status sheet |
| `src/app/invite.tsx` | `/invite` | Invite sheet |
| `src/app/plan/[id].tsx` | `/plan/<id>` | A plan: everyone's answer (opened from its ticket on Home) |
| `src/app/plan/new.tsx` | `/plan/new` | Making a plan, or changing mine (`?person=` picks someone first, `?edit=` opens a plan) |
| `src/app/join/[code].tsx` | `/join/K7Q2MX` | Tapped an invite link: "Join Suite 4B?" (or why not) |
| `src/app/scan.tsx` | `/scan` | QR scanner, from the ⌗ on "find your suite." (phones only) |
| `src/app/onboarding/...` | `/onboarding/...` | Welcome → Email → Code → Profile → Suite → Invite |

Some special names:
- **`_layout.tsx`** isn't a screen. It's the "frame" around the screens in that folder.
  - `src/app/_layout.tsx` is the outermost frame: loads the Figtree font and wraps everything in the shared state.
  - `src/app/(tabs)/_layout.tsx` puts the floating island tab bar under the four tabs. Before that,
    it checks you belong there (signed in, profile, suite) and sends you to onboarding if not.
    See "Where the app opens" in section 12.
- **Folders in `( )`** like `(tabs)` are just for grouping. They don't appear in the address.
- **`[id]`** means "fill in anything here". `/roommate/jordan` opens that file with `id = "jordan"`.

To move between screens the code uses `router.push('/status')` (go forward, "back"
returns you) or `router.replace('/')` (swap, no going back, used when finishing onboarding).

**Sheets** (Change Status, Invite) are see-through screens laid over the tabs;
the screen draws its own white sheet that slides up. A sheet is **only as tall as what's inside**
and sits on the bottom edge, so Home stays visible above it. The emoji picker passes `size="full"`
(always reaches the top), because searching changes its height and a fitted sheet would jump around.
Inside a fitted sheet, use `flexShrink: 1` (take what you need, give some back on a short screen),
not `flex: 1` (fill everything), which would collapse to nothing in a sheet that has no set height.

**When a sheet is taller than the screen** (`src/components/Sheet.tsx`):
- Put the middle in a `<SheetScrollView>` and keep the main button outside it, so the button is
  always visible. Change Status does this: X at the top, scrolling middle, "Update status" pinned at the bottom.
- Swipe down to close still works, but only when the scroll is at the very top. Otherwise the swipe
  just scrolls back up. (The sheet and the scroll both listen to the drag; the sheet ignores it if
  the content is scrolled down.)
- A row that might not fit sideways (the 30 min · 1 hour · Tonight · Custom pills) is a horizontal
  `ScrollView`: the pills stretch to fill the row when there's room and scroll when there isn't.

**The status wheel** (`src/components/StatusWheel.tsx`): the statuses on Change Status.
- Drag up or down (a flick keeps it rolling); it settles on the nearest pill with an eased stop, no
  bounce. The one in the grey band is picked: black, slightly bigger. The colour blends as pills roll through.
- **It loops:** after "Down to hang" comes "Home". The wheel's position is a plain number that only counts
  up or down; each pill works out its distance to it *around the circle* (`distanceAround`).
- Tap a pill above or below to roll it into the middle. That's one tap gesture for the whole wheel, not
  a button per pill, so a drag that starts on a pill still turns the wheel.
- A tiny haptic tick each time a new pill lands in the middle, and the sentence ("I'm studying…") updates live.
- Its drag `block`s the sheet's drag (via `useSheetGesture()`), so turning the wheel never moves the sheet.

---

## 6. How data flows (state)

**State** = data that can change while the app is open (my status, the
shopping list).

The problem: many screens need the same data. My status shows on the Home card
*and* in the black centre button *and* on the Change Status screen. If each kept
its own copy they'd get out of sync.

The fix is **React Context**: one shared copy at the top of the app, and any
screen can read or change it.

```
src/app/_layout.tsx
  └── SessionProvider            (who's signed in, sign out)
       └── SuiteProvider          (suite name, invite code, am I in one?)
            └── MyStatusProvider  (my name, colour, status)
                 └── ShoppingListProvider  (the list items)
                      └── all the screens
```

In a screen it looks like this:

```tsx
const { me, updateMyStatus } = useMyStatus();   // read + get the "change it" function
const { me } = useMyProfile();                  // just my name + colour
```

**Two hooks for "me", on purpose.** Every screen that reads a context re-draws whenever anything
in it changes. My status changes often, my name hardly ever. So screens that only need my name and
colour (the List, invite sheets, onboarding) use `useMyProfile()`, and don't re-draw (the List's
every row!) each time my status changes. Only Home, the island and the status sheet use `useMyStatus()`.

When `updateMyStatus(...)` runs, React automatically redraws every screen that
uses `me`. That's why tapping "Sleeping" on the status sheet instantly updates
the Home card and the centre button.

**Why this matters for later:** when we add a backend, we'll only change the
files in `src/state/` (e.g. `updateMyStatus` also sends to the server). The
screens won't need to change.

**This has started:** `MyStatus.tsx` loads and saves your profile *and your status* in Supabase,
and `Suite.tsx` checks which suite you're in. Both reload by themselves whenever the signed-in person changes.
`updateProfile` is *async* (it waits for the server), and returns `{ ok: true }` or
`{ ok: false, reason }`, so the screen can show a spinner and then react.

---

## 7. How to run the app

In the VS Code terminal, inside the `den` folder:

```bash
npx expo start --web
```

Then open the `localhost` link it prints in your browser. This is how you've
mostly been testing.

- Save a file → the browser updates on its own (usually).
- If something looks stale or weird, stop it (`Ctrl+C`) and start again.
- On a phone: open the **den.** development build (see section 13, step 6), run `npx expo start`,
  and pick your PC in den.'s launcher (or scan the QR code). Haptics only work on a real phone.
  Still want Expo Go? Press `s` in the terminal to switch (the map won't work there).

Checks to run before calling something "done":

```bash
npx tsc --noEmit     # type check: no output = no errors
npx expo lint        # code style check
```

---

## 8. Animation rules we settled on

- **Smooth, not bouncy.** We use `withTiming` (eased) instead of `withSpring` (wobbly). You preferred calm.
- **Quick:** 150–300ms. Timings live in `theme.ts` under `motion`.
- **Buttons shrink a bit when pressed** → that's `PressableScale` in `src/components/`. Use it for anything tappable.
- **Screens fade/slide in** when opened.
- **Tabs don't replay entrances.** All tabs are built at startup and kept, so switching tabs is just
  a quick 150ms cross-fade. The List tab used to rebuild (and later, re-hide) its rows on every visit
  to replay a slide-in: that froze the switch for ~120ms and sometimes flashed the old list first.
  Now List plays its slide-in **only the first time** you open it: it's built hidden at startup, and
  one shared "clock" (`<Rise>` in `list.tsx`) fades each piece in as it passes that piece's start time.
  The clock never resets, so later visits are just the cross-fade.
- **Reduce motion:** if the phone's accessibility settings ask for less motion, Reanimated skips
  animations by itself (its default, `ReduceMotion.System`). The few bigger effects (dust, shimmer, the
  roommate page's fly-in) also check `useReducedMotion()`. It's read when den. opens, so changing the
  phone setting shows next time. Settings → feel → Motion says which one you're getting.
- **Haptics go through `src/lib/haptics.ts`,** never straight to `expo-haptics`, so Settings → feel →
  Haptics can switch every buzz off at once. Same three functions, so files just import it instead.
- **Buttons buzz on the finished tap, not on finger-down** (`onPress`, not `onPressIn`), so starting a scroll on
  a button stays quiet. Hold-to-confirm rows wait 150 ms before they react, for the same reason.
- **Web quirks:** in the browser, animations share time with everything else, so heavy work at the same moment can make them stutter. That's why tabs are all built at startup (`lazy: false`). Usually, though, a glitch has turned out to be our code, not "just the web".
- **On the website, the big moves are CSS transitions** (`src/lib/webMotion.ts`). On a phone, Reanimated
  animates on its own thread. In a browser it works out every frame in JavaScript, on the same thread that
  builds the new screen, so a sheet opening used to lose the first half of its slide. Now the website hands
  these to the browser, which keeps them going at the screen's full refresh rate (120Hz on your S24) even
  while JavaScript is busy: sheets (open, close, flick, glide back), the QR sweep, the + menu, the tab bar's
  grey pill, and the fades on Profile / Change email / Settings sub-pages (`src/lib/useScreenFade.ts`).
  Same timings and curves as the phone; the phone code didn't change. **The pattern:** put
  `webTransition([...])` in the Animated.View's style, then just `set` the value (no `withTiming`). A view
  that has just appeared needs one drawn frame first (`setAfterFirstFrame`), or the browser jumps instead of
  gliding. Small press/pop animations stay as they were: they only play while nothing else is happening.

---

## 9. Git: saving your progress

After each working step:

```bash
git add .
git commit -m "Add <the thing you built>"
```

- A **commit** is a save point. If you break something, you can go back.
- Write messages as "Add X" / "Fix Y" / "Polish Z", describing what changed.
- Commit *working* code. If it's half-done and broken, finish or undo first.
- `git status` shows what's changed since the last commit.
- `git log --oneline` shows your history.

---

## 10. How to describe the next thing

Things that work well:
- "Build the **[screen name]** from `design/[screenshot].png`."
- "On the Home screen, the **[thing]** feels **[too slow / too bouncy / too small]**."
- "I'm seeing **[what you see]** when I **[what you did]**." (Describe, don't diagnose.)
- "Explain what **[file]** does."

---

## 11. What's done and what's next

**Done (with fake data):**
- Theme, fonts, island tab bar
- Home: roommates, vibe banner, my status card, + menu, pull to refresh
- Change Status sheet
- Roommate detail (schedule + weekly free grid)
- **Real** shared shopping list: add, check off, swipe to delete, undo, saved to Supabase (see section 12)
- Onboarding: Welcome → Profile → Find/start a suite → Invite
- **Real** email sign-in with a 6-digit code, sent by Resend from den.ericzhong.ca (see section 12)
- **Real** profile: your name + colour are saved to Supabase when you tap Continue (see section 12)
- **Real** routing on open (Welcome / Profile / Find your suite / Home) and Sign out in Settings
- **Real** suites: create one (real invite code + QR) or join one with a code
- **Real** Home roommates: names, colours and statuses from Supabase, with pull to refresh
- **Real** Leave suite (Settings → Account)
- **Owner buttons** (Step 12b): hold to remove a roommate (their page; their row then turns to dust on Home),
  tap twice for a new invite code (Invite sheet). A removed person is told so, live (see "Owner buttons" in section 12)
- **Real** status changes: yours is saved to Supabase
- **Live updates** (Step 10): roommates' statuses and list changes appear by themselves (see section 12)
- Invite sheet (code, QR, share link)

- "Your status ran out" card: keep going for 30 min / 1 hour / 2 hours / a custom time (Step 8b)

- Map tab, step 1: the real map in the browser with **fake** people (see section 13)
- Map tab, step 2: you're real on the map, with a "share my location" switch (on this device only)
- Map tab, step 3: the `locations` table in the database, with its security rules and tests
- Map tab, step 4: your spot is sent to your suitemates, and theirs show up on your map, live
- Map tab, step 5a: the suite's home spot in the database (owner only), with tests
- Map tab, step 5b: the owner pins the home spot on the map (drag the map under the pin, or jump to me)
- Settings rebuilt to the design: profile card, suite name (owner renames), roommates, invite, leave,
  haptics on/off, motion, sign out, developer tools (see section 12)
- Notification settings: which pings reach you, per-roommate mute, Sleep time, quiet hours (section 12, step B4)
- Tapping a ping opens that roommate's page; old pings are cleared when den. opens (section 12, step B5)
- Only den.'s server can send pings: Expo asks for a secret token kept in Supabase (section 12, step B6)
- **Real** Google sign-in on phones and in the browser (section 12, "Signing in with Google"). Needs the
  Google Cloud + Supabase setup and a new build before it works for real

**Not yet:**
- Map step 6: phones
- Building an installable Android app (EAS Build)

---

## 12. Backend (Supabase)

We chose **Supabase** (project `den-dev`). The full plan and progress table is in
`docs/backend-plan.md`.

**The database lives in SQL files in `supabase/migrations/`.** Each one is pasted into the
dashboard's SQL Editor once, in order, and never edited afterwards. Changes go in a new file.
- `0001_init.sql`: the 5 tables (`profiles`, `suites`, `suite_members`, `statuses`,
  `shopping_items`), the `create_suite` / `join_suite` functions, and all the security rules.
- `0002_lock_rls_auto_enable.sql`: locks down a helper Supabase added for "auto-enable RLS".
- `0003_hide_list_items.sql`: adds `deleted_at` to `shopping_items`, so swipe-delete can *hide*
  an item and Undo can bring the very same one back (see "Shared list" below).
- `0004_realtime.sql`: turns on live updates for `statuses` and `shopping_items` (see "Live updates" below).
- `0005_security_batch_1.sql`: fixes from `docs/security-review.md`. No real deletes on the list (only hide);
  name lengths count spaces too; a suite's list holds at most 500 items (see "Shared list" below).
- `0006_realtime_private_channel.sql`: lets signed-in people listen on *their own suite's* private live
  channel, and nothing else (see "Live updates" below).
- `0007_security_batch_2.sql`: security batch 2. The owner can remove someone (`remove_member`) and
  make a new invite code (`reset_suite_code`); removing someone changes the code too, so they can't
  walk back in. Codes don't expire. And a limit of **10 wrong invite codes per account per hour**
  (`too_many_tries`), so nobody can guess their way into a suite. (The app buttons are Step 12b.)
- `0008_removed_notice.sql`: when the owner removes someone, `remove_member` also leaves a note in a new
  `suite_removals` table, shared with live updates, so the removed person (and the rest of the suite)
  hears about it straight away (see "Owner buttons" below).
- `0009_live_joins_and_leaves.sql`: when someone joins or leaves, a trigger stamps the suite's row
  (`suites.members_changed_at`), and `suites` is shared with live updates, so everyone still in the suite
  sees the new person appear / the leaver drop off without refreshing (see "Live updates" below).
- `0010_locations.sql`: the Map's `locations` table, one row per person with their latest spot only. The
  database rounds every spot to about 10 m and stamps the time itself. Only you and your current suitemates
  can read it. Pausing **wipes** your spot (lat/lng set to empty) instead of deleting the row, so Realtime
  can check who's allowed to hear about it. Leaving the suite deletes the row (see "The Map tab" below).
- `0011_suite_home.sql`: the suite's home spot for the Map (`suites.home_lat` / `home_lng`, rounded to ~10 m).
  Only the owner can set it, through `set_suite_home(lat, lng)` (`set_suite_home(null, null)` clears it).
  Roommates hear about a new spot live, because it's an update on the suite's row (same as 0009).

**Security test: `supabase/tests/rls_check.sql`.** Paste it into the SQL Editor and run it any time
the rules change. It makes fake users (Alice, Bob, Carol, Casey, Dana), *acts as* them by setting the
same two things a real app request sets (`role` = signed in or out, and `request.jwt.claims` = who
you are, which `auth.uid()` reads), tries ~50 allowed and forbidden things, and prints PASS/FAIL
for each. It then undoes everything, so no test data is left behind.

**How the security works, in short:**
- The app talks straight to the database, so the database is the bouncer.
- **GRANTs** decide which tables and columns signed-in users can touch at all. Signed-out
  users (`anon`) get nothing.
- **RLS policies** decide which *rows*: basically "only your own stuff, or your suite's".
- Joining or creating a suite only happens through `create_suite` / `join_suite`, so nobody
  can add themselves to someone else's suite.

**How the app connects: `src/lib/supabase.ts`.** One shared Supabase "client" that every part of
the app imports. It reads the URL and publishable key from `.env.local`, so after editing that file
restart Expo with `npx expo start -c`.
- **Staying signed in:** the login "session" is saved in the app's own private storage on the
  phone, **encrypted** (localStorage in the browser). See "The release version" at the end of section 12. That's why you won't have to sign in every time.
- **Fresh tokens:** the login token is short-lived. The client quietly swaps it for a new one while
  the app is open, and pauses that when the app goes to the background.
**Sign-in: email + one-time code (Step 4).**
- Welcome → "Continue with email" → `onboarding/email.tsx` → `onboarding/code.tsx`
  → wherever you're up to (see "Where the app opens" below). New and returning people use the
  same button: there's no separate "Sign in" link, because the code screen already knows where to send you.
- `src/lib/auth.ts` has the two calls: `sendCode(email)` (Supabase emails a code, and makes the
  account the first time) and `checkCode(email, code)`. They turn Supabase errors into a short
  list of reasons (`wrong`, `tooSoon`, `hourlyLimit`, `offline`...). `src/lib/authCopy.ts` has the
  friendly sentence for each one, so screens never show a raw error.
- **Code length is a Supabase setting** (Authentication → Sign In / Providers → Email →
  "Email OTP Length"). den-dev's is 6. If it changes there, change `EMAIL_CODE_LENGTH` in `auth.ts`.
- **The digit boxes** (`components/onboarding/CodeBoxes.tsx`) are really one see-through text field
  on top of 6 drawn boxes. That's what makes typing, Delete, paste and phone autofill just work.
  The last digit submits automatically. Right: green hop wave + success buzz. Wrong: red shake +
  error buzz, then the boxes clear.
- **Who sends the email:** Resend (custom SMTP), from `codes@den.ericzhong.ca`, named "den.".
  The email designs live in `supabase/email-templates/` and are pasted into Supabase.
- **Limits:** one code per email every 60s (the "Resend code in 0:42" timer), codes last 1 hour,
  and Supabase sends at most **10 emails an hour** for the whole project (we set that, to stay well
  under Resend's free 100 a day).
- **Wrong vs. expired:** Supabase answers both the same way (`otp_expired`), so both say "that's
  not it, try again." If an old code keeps failing, tap Resend.
- **Email templates:** Supabase sends a *link* unless the templates contain `{{ .Token }}`.
  Both "Magic link" and "Confirm signup" (Authentication → Emails) need it.
  Supabase only lets you edit templates after custom SMTP is set up, so SMTP comes first.

**Your profile (Step 5).**
- `src/lib/profile.ts` has two calls: `fetchMyProfile()` ("do I have a saved name + colour?") and
  `saveMyProfile(...)`. Like `auth.ts`, they turn errors into a short list of reasons
  (`signedOut`, `offline`, `unknown`), and `src/lib/profileCopy.ts` has the friendly toast for each.
- **Saving = update, then insert if needed.** The security rules only let you *change* `name` and
  `color`, never your `id`. Supabase's one-call "upsert" can try to rewrite `id` too and get refused,
  so we do it in two plain steps instead.
- **Tapping Continue:** the label fades into a spinner (`ReadyButton`'s `busy` option), shown for at
  least half a second so it never just flickers. Saved → success buzz, on to "find your suite".
  Failed → error buzz, a toast above the button, and your name + colour stay exactly as typed.
- **Already have a profile?** The profile screen is skipped (see "Where the app opens" below).
  No profile (or no signal to check)? You go to the profile screen, because
  the app needs your name. If you do land on it with a saved profile, it starts filled in.
- **A copy on the device.** Every time your profile is saved or fetched, a copy goes into AsyncStorage
  (tagged with your account id, see `src/lib/deviceCache.ts`). The app shows that copy first, then
  quietly checks the database for anything newer. So you never see the fake "Maya" flash before your name.
- *Check it worked:* Supabase dashboard → Table Editor → `profiles` shows a row with your name.

**Where the app opens, and signing out (Step 6a).**
- **One rule** (`src/state/startRoute.ts`): signed out → Welcome. Signed in, no profile → Profile.
  Profile, no suite → Find your suite. Otherwise → Home. The tabs check it before drawing anything
  and redirect (`<Redirect>` in `src/app/(tabs)/_layout.tsx`). The code screen uses the same rule
  after you sign in, so "Continue with email" lands wherever you're up to, new account or not.
- **Who's signed in** (`src/state/Session.tsx`): listens to Supabase's `onAuthStateChange`, which
  reports every sign-in, sign-out and expired session. Nothing is drawn until it has read the saved
  session (a few milliseconds), so no screen ever has to guess.
- **Am I in a suite?** (`src/lib/suite.ts`): asks the `suites` table for "my suite". The security
  rules only ever show the one you're in, so a row = yes, nothing = no. Like the profile, a copy is
  kept on the device, so opening the app is instant and works offline.
- **"Whose data is this?"** `MyStatus.tsx` and `Suite.tsx` tag what they load with the account id.
  If a different person is signed in, it doesn't count. So right after a new sign-in, the app knows
  it hasn't checked yet (instead of briefly using the last person's answer).
- **Sign out** (Settings → Account): tap once, it turns red and says "Tap again to sign out"
  (so a stray tap doesn't cost you a new email code); tap again within 3 seconds. It signs out
  **this device only** (`scope: 'local'`; Supabase's default would sign you out everywhere).
  The tabs notice you're signed out and swap themselves for Welcome.
- **Sign out everywhere** (Settings → Account, under Sign out): same tap-twice row, hint "Logs out
  your other phones too." It uses `scope: 'global'`: Supabase's server cancels the sign-in on every
  phone and browser, then this device signs out like normal (same clean-up below).
  - **Needs signal.** With no connection it fails, says "Can't reach den. right now…", and leaves
    you signed in so you can try again. (It doesn't fall back to signing out just this phone: your
    lost phone would stay signed in, and you'd have no way left to retry.)
  - **Other phones aren't kicked out the same second.** Each keeps a short "pass" (access token,
    1 hour by default) that still works until it runs out; then it can't get a new one, signs
    itself out, and wipes its den. data. So: gone within about an hour. Details in
    docs/TECH-NOTES.md ("Sign out everywhere").
- **Clean-up:** whenever the session ends (sign out, or Supabase finding it expired/revoked),
  `Session.tsx` wipes every saved item starting with `den.` (`clearDeviceCache()`), and does the same
  if the app opens signed out. The sign-in session itself is removed by Supabase.

**Creating and joining a suite (Step 6b).**
- `src/lib/suite.ts` has `createSuite(name)` and `joinSuite(code)`. They call the two database
  functions by name (`supabase.rpc('create_suite', ...)`), because those are the only way into a suite.
- When the database says no, it answers with a short word (`suite_full`,
  `already_in_suite`, `too_many_tries`...). One exception since `0007`: a **wrong code** isn't an
  error. `join_suite` writes the wrong guess down (for the 10-an-hour limit) and gives back *no
  suite*, because an error would undo the writing-down. `suite.ts` treats "no suite" as a wrong code. `suite.ts` turns those into reasons, and `suiteErrorCopy` in
  `src/lib/suiteCopy.ts` has the friendly sentence for each. Change the words there.
- **Name your suite → Create suite:** spinner, then the Invite screen with the real code and QR.
  Failed? A toast, and your name stays typed. The Invite screen *replaces* the naming screen,
  and its back arrow goes Home, so you can't wander back into setup for a suite that exists.
- **Find your suite → Join suite:** spinner, then Home. Wrong code: the box shakes and goes red.
  Full suite or no connection: a red line under the buttons. Already in a suite: "Taking you there…", then Home.
- **Why there's no loop any more:** when creating or joining works, `Suite.tsx` remembers the suite right
  away (and saves a copy on the device), so the tabs' "are you in a suite?" check says yes.
- **What's still fake:** nothing here any more: Step 7 made the people real too.

**Home shows the real suite (Step 7).**
- `src/lib/members.ts` → `fetchSuiteMembers()` asks three tables at the same time: `suite_members`
  (who's in), `profiles` (names, colours) and `statuses`, then matches them up by account id. No
  "which suite" filter: the security rules only hand back your own suite's rows.
- `src/state/Suite.tsx` keeps them as `members` (you included; Home leaves you out of the list).
  Same loading trick as your profile: the copy on the device (`den.suiteMembers`) first, then the database.
  So Home draws instantly, and **shimmer rows only show the very first time** (no copy yet).
- **Pull to refresh** really asks the database again (`refreshMembers()`). If that fails, the rows you
  had stay put and the pill says "couldn't check. try again?" instead of "all caught up.".
- **What a status means right now** (`describeStatus` in `src/lib/statusCopy.ts`):
  - *current*: coloured pill, "until 11:00 pm" / "since 8:40 pm" (or their note)
  - *ran out*: the end time passed, or no end time and set 12+ hours ago. Grey pill with a hollow dot,
    "was studying · ended 11:00 pm". Sorted to the bottom, not counted in the banner or headcount.
  - *none yet*: just "no status yet", no pill.
  `useNow()` (`src/lib/useNow.ts`) re-draws Home once a minute, so statuses run out without a refresh.
- **Nobody else yet?** A "just you so far." card with an Invite button. **Offline with nothing saved?**
  "can't reach den. right now. Pull down to try again." All these words are in `homeCopy` (`suiteCopy.ts`).
- The roommate page and the Invite sheet use the same real list. Schedules on the roommate page come from
  real calendar rows (see "Calendar schedules (part 4)").

**Leaving a suite (Step 7b).** Settings → your suite → "Hold to leave".
- **Press and hold for 3 seconds** (`src/components/HoldToConfirmRow.tsx`). While you hold, the warning
  shows, a fill sweeps across (pale pink deepening to strong red, with the words darkening to match),
  haptic ticks speed up and the row shakes harder as it fills. Full →
  a strong buzz and you leave. Let go early → the fill eases back with a soft tap and nothing happens.
  If leaving fails (offline), the fill eases back and the row says so in red.
- **Screen readers** (TalkBack / VoiceOver) get the tap-twice version instead, like Sign out
  (`ConfirmRow.tsx`), because holding is awkward there. Phones only: on web we can't tell if one is on.
- **Sign out** (Settings → Account) stays tap twice.
- **The warning fits the situation** (`leaveWarning` in `suiteCopy.ts`, worked out when you first tap):
  last one in → "Room 12 and its list will be deleted."; owner → "Jordan becomes the owner."; otherwise
  → "You'll need a new code to get back in."
- **What leaving does:** deletes your row in `suite_members`. The database does the rest (the
  `handle_member_left` trigger): the earliest-joined member becomes owner, or, if nobody's left, the suite
  and its list are deleted. Your status and the list items you added stay put.
- **Afterwards:** the saved suite and roommates are wiped from the device, and the tabs notice you're in no
  suite and send you to Find your suite. No screen has to navigate itself.
- **Security Advisor** shows 3 warnings, all expected. See "Security Advisor" in `docs/backend-plan.md`.

**Testing error states: "Pretend I'm offline" (Settings → developer).**
- Every Supabase request goes through `fetch`. `src/lib/supabase.ts` hands Supabase our own
  `devFetch` (`src/lib/devNetwork.ts`) instead, through the `global.fetch` option of `createClient`.
- Switch off: `devFetch` just calls the normal `fetch`. Switch on: it waits 0.6 s (so spinners show),
  then throws the same error a phone with no signal does. Nothing is sent, and nothing on the device
  is changed or deleted. Every screen then shows its real "offline" message (Home pull, sign-in,
  saving your profile, join/create suite, leave suite...).
- The switch only lives in memory: **reloading the app turns it off.**
- **Corner button:** a tiny faint wifi circle in the top-right of every screen (development only)
  flips the switch from anywhere, even Welcome, so you can test "can't send a code" without signing
  in first. It turns amber with a crossed-out wifi while offline is on.
- While it's on, an amber "pretend offline · tap to stop" pill sits at the top of **every** screen
  (`src/components/FakeOfflineBadge.tsx`, placed once in `src/app/_layout.tsx`). Tap it to turn the
  switch off. It's there so you never get stuck: e.g. sign out while "offline" and you can't reach
  Settings or get an email code, but you can always tap the pill.
- It only exists while developing (`__DEV__`). In a real release build `__DEV__` is false, so the row
  is never drawn and `devFetch` always does a normal request.
- Already-loaded data stays on screen (it's the copy on the device), and the sign-in session is kept,
  so turning it on doesn't sign you out.

**Changing your status for real (Step 8).**
- `src/lib/status.ts` has `fetchMyStatus()` and `saveMyStatus(status, endsAt, letSuiteKnow?)`. There's one
  row per person in `statuses`, and saving overwrites it: update my row, or add it the very first time.
  (It used to be one "upsert" call; since 0018 that's refused, because an upsert has to *read* "Let the
  suite know" and nobody may.)
- **When it runs out** (`endsAtFor`): 30 min / 1 hour → that long from now. Tonight → the next 9:00 am.
  Custom → the time you picked. Until I change → no end time (see "Until I change" below).
- **"since 8:40 pm" is the server's time.** The database stamps `updated_at` itself (a trigger, and the
  app isn't even allowed to write that column). Saving asks for the row back, so the app shows the
  time the server recorded, the same one your roommates see, not your phone's clock.
- **Instant feel ("optimistic update")** in `src/state/MyStatus.tsx`: tap Update status and your card
  and the centre button change straight away (`pending`), while the save happens in the background.
  - Worked → `pending` is swapped for the server's copy (usually you won't notice, except the time).
  - Failed → `pending` is dropped, so the card and button animate back to what you had, with an error
    buzz and a toast like "couldn't reach den. you're still studying." (`saveFailedLine` in `statusCopy.ts`).
    The toast is drawn by `src/app/(tabs)/_layout.tsx`, above the island, because the status sheet has
    already closed by the time a save fails.
  - Two changes in a row? Each save gets a number, and only the newest decides what's on screen.
- **No status yet?** Your card says "what's up? / no status yet" and the centre button shows a
  dashed circle with no dot (`noStatusCopy` in `statusCopy.ts`).
- A copy is kept on the device (`den.myStatus`), so your card is right the moment the app opens.
- *Test it:* "Pretend I'm offline", then change your status: it changes, then bounces back with the toast.

**When my status runs out (Step 8b).** Matches `design/Status ran out — still studying@2x.png`.
- `describeStatus` now also says *when* it ran out (`endedAt`): the end time.
- My card (`src/components/home/MyStatusCard.tsx`) has two looks. Once my status runs out it shows
  `RanOutContent.tsx`: a hollow ring in the old colour, "your status ran out at 11:00 pm",
  "still studying?", and **keep going for** 30 min / 1 hour / 2 hours / Custom.
- Tapping a time calls `extendMyStatus(until)`: the same status, ending that long from *now*, saved
  with Step 8's instant-save-then-roll-back. Failed → back to the ran-out card with the toast.
- **Custom** opens a row inside the card: − / "until 11:45 pm" / + (15 minutes a step, at least 15
  minutes away, at most a day) and **Set**. Tap Custom again to close it.
- That − / + pill is one shared piece, `src/components/TimeStepper.tsx` (dark on the card, light on the
  sheet). Its limits (15-minute steps, soonest, latest, starting ~1 hour away) are the numbers at its top.
- **Custom on the Change status sheet works now too.** Tapping it glides open the same pill under the time
  pills, and the sentence reads "I'm studying **until 11:45 pm**". Update status saves that exact time
  (`updateMyStatus` takes an `until`). Reopen the sheet and it starts on the time you picked last.
  Before this, Custom saved no end time at all, so it just ran out after 12 hours.
- **Type your own time** (in both places): the time is shown as boxes, "until [ 9 ] : [ 30 ] [pm]".
  Tapping a box empties it (the old number shows faintly) and you type the new one; 3–9 (or any two digits, or a ":") hops you to the minutes by itself. 1 and 2
  wait, since they could become 11 or 21. Typing a 24-hour hour like 21 sets pm for you. Tap am/pm to flip it.
  The time updates as you type; anything unreadable goes back to the last good time when you leave the box.
  (Why empty it instead of selecting the number? On the web "select all" happens a moment after the box
  is focused, so a fast typist's next key hit a full box and was dropped: 440 came out as 4:45.)
- **Times on another day say so.** `formatUntil()` in `statusCopy.ts` writes "4:35 am", "4:35 am tomorrow",
  or "4:35 am Mon". My card, roommates' rows and the sheet's header use it, so 4:35 am tomorrow never looks
  like 5 minutes from now. In the − / + pill there's no room for "tomorrow", so "until" turns into "tmrw".
- **Running out on time.** `useNow()` (`src/lib/useNow.ts`) now ticks right as each minute starts (it used to
  tick every 60 s from whenever the screen opened, so a status could hang on for up to a minute), and
  re-checks the moment you come back to the app or browser tab.

**Until I change.** A status with no end time.
- On the sheet it's its own full-width pill above 30 min · 1 hour · Tonight · Custom. The sentence reads
  "I'm home until I change it". It saves `ends_at` as empty (`endsAtFor('open')` → null).
- **It never greys out.** (It used to, after 12 hours; you chose "never" so the button means what it says.)
  Instead everyone sees how old it is: "since 4:30 pm", "since yesterday", "since Tuesday", "since Dec 1"
  (`formatSince()` in `statusCopy.ts`).
- **After 24 hours, only my own card checks in**: the ran-out look with "home since yesterday / still home?".
  `myCheckIn` in `MyStatus.tsx` works that out (`CHECK_IN_AFTER_HOURS = 24`). Roommates see nothing different.
- The ran-out card (and this check-in) also has an **Until I change** pill above the timed ones. Tapping it
  saves the same status with no end time; that resets the clock, so the card goes back to normal.
- Whatever you pick on the card is remembered, so the sheet opens on it next time.
- `src/lib/typedTime.ts` (`readTimeBoxes`) turns the boxes into a time, always the *next* time that clock
  time comes round, so it's never in the past (at 11 pm, 1:00 am means tonight).
- **Doing something else** opens the Change status sheet. It already starts on your current status,
  which is the one that ran out.
- **No snapping:** the old content fades out, the card's height glides to fit (`src/components/AutoHeight.tsx`),
  and the new content fades in. AutoHeight measures what's inside and animates the box's height
  itself, because Reanimated's ready-made layout animation stretches the content on the web.
- Words live in `ranOutCopy` (`statusCopy.ts`). Change the quick-pick times there too (`options`).
- The island keeps a solid dot when it's run out, like the design (the plan had suggested a hollow one).
- *Test it:* set a 30 min status, then in Supabase's Table Editor change your `ends_at` in `statuses` to a
  minute ago, then reload the app (pull-to-refresh only re-checks roommates). Or set a 30 min status and wait:
  within a minute of it ending, the card turns into "still studying?" on its own.

### Shared list (Step 9)
The List tab reads and writes the `shopping_items` table.
- **The pieces:** `src/lib/list.ts` talks to the database (fetch, add, check, hide, un-hide).
  `src/state/ShoppingList.tsx` holds the list for every screen. `src/lib/listCopy.ts` has the words.
- **Everything is instant ("optimistic").** Add, check off, swipe-delete and Undo change the screen
  first (so the animations play right on the tap), then save in the background. If a save fails, just
  that one change is put back, with an error buzz and a toast ("couldn't reach den. Eggs didn't make
  the list."). Saves for the same item wait their turn, so check → uncheck reaches the database in order.
- **Ids are made on the phone** (`Crypto.randomUUID()` from `expo-crypto`), so a new item has its final
  id from the first frame and its row never restarts its animation when the save comes back.
- **Delete = hide.** The security rules only let you add items *as yourself*, so a deleted "Dish soap
  (Sam)" couldn't come back as Sam's. Instead, swiping sets `deleted_at`, and Undo clears it: same id,
  same "added by", same spot. Hidden items are simply never fetched. Items hidden more than a day ago are
  deleted for good the next time someone adds an item (`0005`). A real delete from the app isn't allowed
  any more.
- **At most 500 items per suite** (`0005`, so one account can't fill the shared database). Counted: Need,
  Got it, and items swiped in the last day. Item 501 is refused with `list_full`, and the app says
  "the list's full! clear out some Got it items first." (`'full'` in `list.ts`, words in `listCopy.ts`).
- **"Added by" tags** use the real people in your suite (`useSuite().members`). Your own items say "You".
  Someone who's left the suite shows as "Someone", in grey.
- **Order:** Need = newest added on top; Got it = newest checked off on top. Every change re-sorts, so
  unchecking puts an item back in its old spot in Need (it used to jump to the top).
- **Loading:** the copy on the phone first (`den.shoppingList`), then the database. After that, roommates'
  changes arrive live (Step 10, below). If something changed while it was asking, the (now out of date)
  answer is thrown away and it asks again (once your saves are done, if some are still going).
- *Test it:* add, check, swipe and undo with the "Pretend I'm offline" switch on and off. With it on,
  each action happens, then slides back with a toast.

### Live updates (Step 10)
When a roommate changes their status or the list, your screen changes by itself, with no refreshing.
- **How Realtime works:** the app keeps one open line to Supabase (a WebSocket) and says "tell me about
  new or changed rows in `statuses` and my suite's `shopping_items`". Postgres keeps a log of every
  change; Supabase reads the tables listed in the `supabase_realtime` *publication* from it
  (`0004_realtime.sql` adds ours) and pushes each change down the line within a moment.
- **It respects the security rules.** Before sending you a change, Realtime checks that row against the
  same "who may read this" rules as a normal fetch, as *you* (supabase-js hands it your login token, and
  the fresh one each time it's renewed). So you only ever hear about your own suite.
  The one gap: deleted rows can't be checked (they're gone), so den. never listens for deletes. It
  doesn't need to: swipe-delete is a change (`deleted_at`), not a delete.
- **A private channel.** Public channels are switched off in the dashboard (Realtime → Settings), because
  anyone, even signed out, could use them to pass messages through den-dev. The app's channel is private and
  named `suite:<suite id>:<number>`. Joining it is checked by the rule in `0006`: signed in, and the id in
  the name is *your* suite. Nobody can send messages on it, only listen to database changes.
  `node --env-file=.env.local supabase/tests/realtime_check.mjs` checks that a signed-out stranger is refused.
- **The pieces:** `src/lib/realtime.ts` opens the channel and keeps it connected.
  `src/state/LiveUpdates.tsx` (draws nothing, sits in `_layout.tsx`) passes each change to the right
  state file: `Suite.tsx` (a roommate's status), `MyStatus.tsx` (mine, changed on another device) and
  `ShoppingList.tsx` (list items).
- **Joins and leaves.** Leaving *deletes* a `suite_members` row, and we never listen for deletes (the
  rules can't be checked on a row that's gone). So instead the database stamps the suite's own row
  whenever someone joins or leaves (`0009`), and the app listens for *that* row changing. When it does,
  it fetches the members again (the new person appears, the leaver drops off) and re-reads the suite
  (so a new invite code shows up live too). Only people in the suite right now hear it.
- **Never older news.** A status only replaces the one on screen if its `updated_at` is newer, so a late
  message can't undo a newer status. The echo of *my own* change is ignored (it's not newer); a list item
  with my own saves still going keeps what's on my screen.
- **Catching up.** Realtime doesn't replay what you missed while disconnected, so every time the channel
  (re)connects, the app fetches the members, my status and the list once.
- **Reconnecting:** if the connection drops, supabase-js retries by itself (waiting up to ~10 s between
  tries). Coming back from the background (or back to the browser tab), or the browser saying it's online
  again, starts a fresh channel straight away. The dev "Pretend I'm offline" switch hangs up too.
- **How it looks:**
  - a roommate's pill morphs: colours fade across, the dot pops once, the old word fades up and out, the new
    one fades in, and the pill's width glides to fit (`StatusPill.tsx`); the line under their name swaps
    softly (`SwapText`); rows glide if the order changes
  - a new item from someone else drops in tinted in *their* colour, then fades to white
    (`ListItemRow.tsx`, `highlight`)
  - an item someone else checks off ticks in place, then glides down to Got it after the same 450 ms pause
    as when you do it (no buzz: it wasn't your finger)
- **Seeing it work:** the browser console prints `[den] live: SUBSCRIBED` when connected.
- *Test it:* two accounts in the same suite, side by side (e.g. two browsers). Change status on one; add,
  check, swipe and undo on one. The other follows within a second. Join or leave with a third account:
  the others' Home changes by itself. Then turn "Pretend I'm offline" on in
  one, make changes in the other, turn it off: it catches up.

### Owner buttons (Step 12b)
Whoever owns the suite (`suite_members.role = 'owner'`) gets two extra buttons. The database checks
"are you the owner?" itself (`0007`); the app only hides the buttons from everyone else.
- **Remove a roommate:** on their page, a **Hold to remove** row at the bottom (not on your own page). It's
  the same hold-and-shake row as Leave suite (`HoldToConfirmRow`; screen readers get tap-twice instead).
  When it fills, the app calls `remove_member(target)`. Once the database says yes, the page flies back to
  Home, the avatar lands on their row, and the row **turns to dust** (the "snap", below). Removing someone
  also gives the suite a new code, which the app fetches.
- **The snap** (`src/components/home/DustAway.tsx`): after a removal, `Suite.tsx` keeps the person in
  `farewells` for a moment, and Home puts their row back in its old spot. Once Home is on screen again
  a grid of ~26px **pieces** (about 39) is laid over the row, each drawing its own (frozen, cheap) copy of the row so
  together they look identical (the copies leave off the card shadow: the pieces would cut it off anyway,
  and dozens of blurry shadows made phones freeze). Drawing them is the slow part, so the snap waits until
  they're really on screen (their layer reports its layout, plus one frame), then a 250 ms still pause. Then a
  haptic buzz, and a wave runs left to right: each piece goes ash-grey, then drifts up and right, spins,
  shrinks and fades, while 26 little **clouds** of dots blow off as fine dust. A cloud is animated as one
  thing and grows as it flies, so its ~11 dots spread apart. All of it runs on one 1.6 s clock; each piece
  and cloud just has its own random start time and direction. Every animated thing costs work on every
  frame (on web, on the same thread as the rest of the app), so the count is kept low: pieces are the
  expensive part, and for finer dust add dots per cloud (nearly free). Then `endFarewell()` drops the row and
  the rows below glide up. With "reduce motion" on, the row simply fades out. Everyone else in the suite
  sees it too, and also when someone *leaves*: the live update fetches the members again, and anyone
  missing from the fresh list becomes a farewell (`applyMembersChanged()` in `Suite.tsx`).
- **New code:** on the Invite sheet (from Home's + menu), a **New code** pill under the code. Tap once, it
  turns pink ("Tap again: old code stops working"); tap again within 3 s and `reset_suite_code()` hands back
  the new code, which fades in, and the QR draws again (`src/components/invite/NewCodeButton.tsx`).
  Not on the onboarding Invite screen: that suite is brand new.
- **The pieces:** `removeMember()` / `resetSuiteCode()` in `src/lib/suite.ts`, the same-named actions in
  `src/state/Suite.tsx`, words in `removeCopy` / `newCodeCopy` (`src/lib/suiteCopy.ts`).

**Being removed.** Removing someone *deletes* their `suite_members` row, and live updates can't safely
listen for deletes (see "Live updates"). So `remove_member` also writes a **note** in `suite_removals`
(`0008`): who, which suite (with its name), when. Who can read a note: the removed person, or whoever is in
that suite now. Nobody can write one from the app. The table is shared with live updates, and the app
listens for notes about its suite:
- **A note about me** → the suite is forgotten (like leaving), and Find your suite opens with
  "You were removed from Suite 4B." (`removedFrom` in `Suite.tsx`, `removedCopy` for the words).
- **A note about someone else** → the members are fetched again, so they drop off Home right away.
- **Phone was off?** When the app opens and the suite it remembered is gone, it reads the note: same suite,
  and newer than when you joined → the notice. (No note → you left from another device: no notice.)
- **Backup:** every time the live channel connects, and if it's ever refused, the app asks the database
  which suite you're in (`recheckSuite`). That also picks up a new invite code made on another phone.
- The notice is kept in memory only: refreshing the browser on Find your suite clears it. Joining or
  starting a suite clears it too.
- *Test it:* run `0008`, then re-run `rls_check.sql` (all PASS). Two accounts in one suite, side by side:
  the owner holds Remove on the other's page. The other jumps to Find your suite with the notice; a third
  member's Home drops them. Then on the Invite sheet: New code, tap twice, and the code and QR change.

### Your profile page (Settings → Profile)
The top row in Settings shows your avatar and name; tapping it opens **"you."** (`src/app/profile.tsx`,
matching `design/Settings — your profile@2x.png`).
- **What's on it:** the big avatar (same one as onboarding), **"how your roommates see you"** (your row
  exactly as it looks on their Home, with your real status), your **name** (tap and type), your **email**,
  and **7 colour swatches** (onboarding offers 6; grey is the 7th).
- **Saving by itself:** a colour saves the moment you tap it. A name saves when you stop typing for about
  a second, or when you leave the box (Done, tapping elsewhere, going back). An empty name never saves:
  leave the box and your old name comes back. A little **saving… → ✓ saved** pill by the title says how it went.
- **Same trick as statuses ("optimistic"):** `editProfile()` in `src/state/MyStatus.tsx` shows the change
  everywhere straight away, saves in the background, and if it fails puts the old one back, with an error
  buzz and a toast. Saves wait in line (one at a time), so the database always ends up with your last pick.
- **Live for roommates:** `0012_live_profiles.sql` adds `profiles` to live updates. Realtime uses the same
  read rule as a normal fetch ("me and my suitemates"), so nobody in another suite hears anything.
  Roommates' new names and colours are swapped in by `applyLiveProfile()` in `Suite.tsx`.
- **Why `profiles.updated_at` now exists:** your own saves come back to you live too ("the echo"). If an
  older echo arrived after a newer save, you'd flick back to the old colour. The server stamps every
  save with its own clock (you can't fake it), and the app keeps whichever version is newest.
- *Test it:* run `rls_check.sql` first (146, 147, 149, 150 FAIL), then `0012`, then `rls_check.sql`
  again (all PASS). Two browsers, same suite: change your colour on one and watch the other's Home.

### Deleting your account
At the bottom of **"you."**: **Delete account**, hold for 3 seconds (same shaking row as Leave suite).
- **Why the app can't just do it:** deleting a login needs the project's **secret key**, which skips every
  security rule. Anything inside an app can be dug out, so that key must never be in it.
- **So a tiny server does it:** an **Edge Function** (`supabase/functions/delete-account/index.ts`) is our
  own code that Supabase runs on *its* servers. Supabase hands it the secret key as an environment variable
  there. It's never in our code, in git, or in `.env.local`.
- **What it does:** reads your sign-in token, asks Supabase "whose is this?", deletes your photos, then your
  login. It never looks at an id sent to it, so it can only ever delete *you*.
- **The database does the rest:** everything about you is linked to your login with "delete with it", so
  your profile, status, location and membership go too. If you were the owner, the longest-standing roommate
  takes over. Your list items stay, shown as "Someone".
- **Then** the app signs out on this phone and you're back at Welcome.
- *Deploy it:* `npx supabase@3.5.0 login`, then
  `npx supabase@3.5.0 functions deploy delete-account --use-api --remote=<project ref>`.
- *Test it:* `node --env-file=.env.local supabase/tests/delete_account_check.mjs` (asks for the secret key,
  hidden), and `rls_check.sql` (208–210 should PASS straight away).

### Changing your email
On **"you."**, tap **Change** next to your email. Two steps on one screen (`src/app/change-email.tsx`):
1. **"new email."**: type it, tap Send code. `startEmailChange()` in `src/lib/auth.ts` calls Supabase's
   `updateUser({ email })`, and Supabase emails a 6-digit code to the **new** address. Nothing has changed
   yet: your old email still signs you in.
2. **"check your email."**: the same digit boxes as sign-in. The last digit checks it
   (`confirmEmailChange()` → `verifyOtp` with `type: 'email_change'`). Right: green hop, the screen fades
   away, and Profile shows a toast with your new email. Supabase hands back a fresh session, so you stay
   signed in and the email row updates by itself (`Session.tsx` hears `SIGNED_IN`).
- **Back** on the code step goes back to step 1, with your email still typed (for fixing a typo).
- **What it handles:** your current email ("That's already your email", checked in the app, because
  Supabase silently does nothing), an email another account has (`email_exists`), one email a minute
  ("Try again in 42s"), the 10-emails-an-hour limit (shared with sign-in codes!), offline, a wrong or old
  code (red shake), too many guesses. Asking for a new code makes the old one stop working.
- **Only the new address gets a code** because "Secure email change" is **off** in the dashboard. With it
  on, the old address would get a code too. Why it's off for now: `docs/TECH-NOTES.md`.
- **The email** uses Supabase's "Change email address" template: `supabase/email-templates/change-email.html`.
- *Test it:* change to an address you can read, type a wrong code first, then the right one. Then sign out
  and back in with the **new** email.

### Signing in with Google
"Continue with Google" on Welcome now really signs you in. The screens only know one function,
`signInWithGoogle()` in `src/lib/auth.ts`. Behind it there are two ways in, and the bundler picks the file:

- **On a phone** (`src/lib/googleSignIn.ts`): Android's own "choose an account" sheet slides up. Google gives
  den. an **ID token**, a signed note saying "this is so-and-so@gmail.com, and it's meant for den.".
  Supabase checks the note and signs you in. You never leave the app.
- **In the browser** (`src/lib/googleSignIn.web.ts`): the phone library doesn't work there, so the page goes
  to Google and comes back to Welcome with a one-time code in the address. supabase-js swaps the code for a
  session by itself (that's what `detectSessionInUrl` and `flowType: 'pkce'` in `src/lib/supabase.ts` are
  for, on web only).

Then it's the same as the email code: Welcome waits until the app knows where you're up to and sends you to
Profile, Find your suite or Home.

Small things that matter:
- **Changing your mind isn't an error.** Close the account sheet (or press Cancel on Google's page) and you're
  just back on Welcome. Real problems show a short red line under the buttons, like the email screen.
- **The button shows "Signing in…"** with a spinner, and extra taps are ignored.
- **Your name is pre-filled** on the Profile step with your Google first name. You can change it. Your Google
  photo is never used.
- **Signing out also signs out of Google** on the phone, so next time Google asks which account to use.
- **Same Gmail as your email-code account?** You land in the same den. account, not a new one, because Google
  proves the email is yours.
- The Google *Web* client ID lives in `.env.local` as `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (and in EAS for
  builds). It isn't a secret. The client *secret* only goes in the Supabase dashboard.
- It's a new native library, so a new EAS build is needed before it works on a phone. Expo Go can't run it.

### Profile pictures: photo, emoji or initial
Pick a **photo**, an **emoji**, or keep your **initial**. A photo beats an emoji, and an emoji beats your initial.
Built in 4 steps:
1. ✅ **One avatar for the whole app.** `src/components/Avatar.tsx` draws every small avatar circle
   (Home, the roommate page, Settings, Invite, the Map). Change it once, and it changes everywhere.
   Screens only tell it *who* and *how big*. Anything around it (the black "cut-out" border on your
   status card, the faded look on the Map) is passed in from the screen.
   - Small fix along the way: a name starting with a space used to show an empty circle; now it shows the letter.
2. ✅ **Emoji avatars.** On Settings → Profile, tap the big avatar (or its black camera badge). A sheet
   opens with a **search box** ("happy", "pizza", "lol"…), **"Use my initial"**, and about 1,100 emoji in
   groups. The round buttons jump to a group. Every emoji is allowed: den. doesn't censor, so each dorm
   decides for itself. Tap one: the sheet slides away, the big avatar pops into its new look, and it saves by itself
   (same "saving… / saved" pill and same undo-if-it-fails as a colour). Your emoji sits on your colour
   everywhere your initial used to be, and roommates see it change live.
   - **Where the list lives:** twice, on purpose. The app has it (`src/lib/avatarEmojiList.ts`) to draw the
     grid. The database has it (`private.avatar_emojis`) to *refuse* anything else. Both are made by
     `scripts/make-avatar-emoji.mjs` from Unicode's official list, so they match.
   - **Search** looks at each emoji's name *and* Unicode's everyday words for it, so "lol" finds 😂.
   - **Dragging the sheet down** works from the top part (grabber, title, search, buttons) always, and from
     the grid once it's scrolled to the top (like on a phone, a downward swipe scrolls back up first). Dragging from an emoji doesn't
     pick it: a press only counts if your finger barely moved.
   - **Why the database checks too:** the app is on people's phones, and a determined person can send
     the database whatever they like. The database's check can't be skipped.
3. ✅ **Somewhere to keep photos** (`0016_avatar_photos.sql`). Nothing to see in the app yet: this builds the
   locked cupboard before anything goes in it. Photos will live in a **private** Supabase Storage bucket
   called `avatars`, one folder per person (`<your id>/<random name>.jpg`). Only you can put files in your
   folder (at most 3, at most 1 MB each, JPEG only) or delete them. Only you and your *current* suitemates
   can look at them, and nobody can overwrite one. `profiles.avatar_path` says which file is your photo,
   and the database makes sure it's in your own folder. Tests 183–207 in `rls_check.sql` try to break all of this.
4. ✅ **Photos.** The same sheet now starts with **Take a photo** and **Choose a photo**.
   - **What happens to it** (`src/lib/avatarPhoto.ts`): on Android you crop it square first. Then den.
     cuts the middle square (in case it isn't one), shrinks it to 512 × 512 and saves it as a **brand-new
     JPEG**. Only the pixels go in, so the hidden info a phone adds (where and when it was taken, which
     phone) is left behind. A typical photo ends up around 50 KB.
   - **The Samsung surprise:** some newer phones (like Samsung selfies) take "Ultra HDR" photos, and
     Android puts some hidden info back while saving them. So den. also **cuts out** every block that isn't
     needed to draw the picture (`stripPhotoMetadata`), leaving only the pixels and what's needed to show them.
   - **The location check:** before uploading, den. reads the new file's bytes and looks for any hidden
     info block (`findPhotoMetadata` in `src/lib/jpegMetadata.ts`). If it finds one, the photo is **not
     uploaded** and you get a toast. `node scripts/test-photo-metadata.mts` tests the check and the cutting (21 tests), and
     `node scripts/test-photo-metadata.mts some-photo.jpg` checks any real file, like one downloaded
     from Supabase Storage.
   - **Then:** it shows on your big avatar straight away (from the phone's own copy) with a spinner on the
     camera badge while it uploads, gets a new random name, uploads, and is saved as your photo (same
     "saving… / saved" pill and undo-if-it-fails as an emoji). Your **old photo's file is deleted**. Picking
     an emoji or "Use my initial" takes the photo away and deletes its file too.
   - **Showing photos** (`src/lib/photoLinks.ts`): the bucket is private, so den. asks Storage for a
     **link that works for 1 hour**, and only gets one if you're allowed to see that photo. Links are
     remembered until they're nearly used up, and everyone's are asked for in one go when Home opens.
     The photo fades in over the emoji or letter, so a circle is never empty. Once it's in, the emoji or
     letter is removed, so it can't show through when an avatar is faded (like a muted roommate).
   - **Kept on the phone:** the picture is saved on the phone by its *file name*, not its link
     (`cacheKey` in expo-image). A new photo = a new file name, so it's downloaded once, ever. Offline,
     the phone shows the copy it saved (⚠️ to check on the new development build).
   - **Live:** roommates get your new photo straight away, the same way they get a new emoji.
   - **Phone only (needs the new development build):** the camera, the crop screen and the "allow camera?"
     question. On the web, both buttons open a file picker.
- *Test step 1:* nothing should look different. Open Home, a roommate's page, Settings, Invite and the
  Map: every avatar should look exactly as before.
- *Test step 2:* run `rls_check.sql` (170–182 FAIL), then `0014_avatar_emoji.sql` and
  `0015_unblock_emoji.sql`, then `rls_check.sql` again (all PASS). (Already ran 0014? Then only 182 fails
  before 0015.) **Run 0014 before opening the new app**: it asks for the new column, and Home won't
  load without it. Then: two browsers, same suite. Pick an emoji on one and watch the other's Home, then
  "Use my initial" to go back.
- *Test step 4 (web, now):* `node scripts/test-photo-metadata.mts` (all PASS). Then Settings → Profile →
  camera badge → **Choose a photo**, pick any photo. It shows at once, the badge spins, then "saved".
  Second browser, same suite: your photo appears on Home. Choose another photo, then check Supabase →
  Storage → avatars → your folder: only **one** file (the old one was deleted). Download it and run
  `node scripts/test-photo-metadata.mts <that file>`: it should say CLEAN. Pick an emoji: the folder is empty.
- *Test step 4 (phone, with the next development build):* Take a photo (allow the camera), crop, check it
  shows. Turn on aeroplane mode, reopen den.: photos should still show.

### Settings (rebuilt to the design)
`src/app/(tabs)/settings.tsx`, matching `design/Settings extended.png` (that shows the bottom half;
the top half follows the same look). Lowercase section labels, white rounded cards, rows split by
hairlines. The pieces are in `src/components/settings/SettingsList.tsx` (`SectionLabel`, `Group`, `Row`).
It scrolls, with room at the bottom so the island never covers the last row.
- **Profile card** → Settings → Profile (above).
- **your suite:** the suite's name, everyone in it (you, the owner, when the others joined), **Invite a
  roommate** (opens the same Invite sheet as Home's + menu, and shows "3 of 8"), then **Hold to leave**
  on its own card.
- **Renaming the suite (owner only).** Tap **Rename**, type, then **Save** or Enter (`SuiteNameRow.tsx`).
  It doesn't save as you type, because everyone sees the suite's name. Everyone else just sees "Only Sam
  can rename it". The database decides, not the app: `0013_rename_suite.sql` adds `rename_suite()`, which
  checks you're the owner, trims spaces and refuses an empty name or one over 40 letters. It also takes
  away the old "any member can rename it directly" permission (security finding 9). Roommates get the new
  name live, because a rename changes the suite's row and the app already listens for that.
- **notifications:** one row that opens the Notifications page. It says **On** / **Off** (your "Status pings"
  switch) or **Off in phone settings** (this phone isn't allowing den.'s notifications). See step B4 below.
- **privacy → Location sharing:** shows your choice and opens "location.", the one place to pick Precise, Approximate or Off.
- **feel → Haptics:** on/off, saved on this phone (not your account). It's stored as `device.haptics`,
  NOT a `den.` key, so signing out (which wipes `den.` keys) leaves it alone.
- **feel → Motion:** "Match my phone" (see section 8). On Android, tapping it opens the phone's
  accessibility settings (`Linking.sendIntent`), where the reduce-motion switch lives.
- **account → Sign out:** tap twice, as before. Shows your email.
- **account → Sign out everywhere:** tap twice, its own card under Sign out. Signs out every phone and
  browser (see section 12, "Sign out everywhere").
- **developer** (dashed card, only in development builds): Pretend I'm offline, **Expire my status in
  1 minute** (same status, ending a minute from now: the quick way to see the "ran out" card), and
  Restart onboarding. The whole section is hidden in release builds now (`__DEV__`). (The temporary
  Push test row is gone since push step B1: the token now lives in the `push_tokens` table.)
- **Footer:** "den. 1.0.0 · made in Waterloo". The version comes from `app.json`.
- *Test it:* run `rls_check.sql` (158–169 FAIL), then `0013`, then `rls_check.sql` again (all PASS).
  Two browsers, same suite: the owner renames, and the other's Home and Settings change by themselves.
  The other one sees no Rename button.

### Help, terms, mute and open source (what Google Play asks for)
- **Help and feedback** (`src/app/help.tsx`) opens your email app with a draft to support already started. The
  last line of the draft is den.'s version and the phone model (`src/lib/support.ts`). No email app? It copies
  the address instead.
- **Privacy policy and Terms** open den.ericzhong.ca in the browser, so changing them never needs an app update.
  People agree to them through the small line under Welcome's buttons. The page is `site/public/terms.html`.
- **Mute** is now on each roommate's page too (it was only in Notifications). Same switch, same data. The
  server does the blocking: status pings, pokes and plan alerts stop, and they can't tell.
- **Roommates and quiet hours in Notifications stay usable** with Status pings and Plans both off, because
  pokes still come through then.
- **Open source** lists every library inside den. with its licence. A script makes the list, so after adding a
  library run the two commands at the top of `scripts/make-licenses.mjs`. The words are in `src/lib/supportCopy.ts`.

### Push notifications (test stage, Part A5)
Nothing real sends pings yet. This stage just proves a ping can reach the phone.
- **`src/lib/push.ts`** does three things the moment den. opens (called from `src/app/_layout.tsx`):
  makes the Android **channel** "Roommate statuses" (a channel is a bucket Android files notifications
  under; people can mute it in the phone's settings), tells den. to show pings even while it's open, and
  listens for taps (for now it only prints the ping's `data` in the Metro terminal).
- **Why the channel is made right away:** a ping aimed at a channel the phone doesn't have is dropped, and
  Android 13+ won't even show the "allow notifications?" question until a channel exists.
- **The push token** is this phone's address for pings ("ExponentPushToken[…]").
- **`scripts/push-test.ps1`** (you run it on your PC) sends one ping, "Jordan's asleep. / Tiptoe mode.", to
  that token through Expo's push service, which hands it to Google's (Firebase), which delivers it. Copy
  the token from Supabase → Table Editor → `push_tokens`.

### Push notifications, step B1: saving tokens for real
- **Every time den. opens with someone signed in** (and right after signing in), `Session.tsx` calls
  `savePushToken()` (`src/lib/push.ts`): get this phone's token, *without* asking permission, and send it
  to the database with `save_push_token`. If notifications aren't allowed yet, or there's no signal, it
  quietly does nothing and tries again next time. (The card that asks is step B2, below.)
- **The table `push_tokens`** (migration `0017_push_tokens.sql`): one row per phone, "this token belongs
  to this person". The app can't read or write it at all. It can only call three functions: save this
  phone's token, forget this phone's token, forget all my tokens. A token that belonged to someone else
  moves to you (a shared phone shows your suite now, so it gets your pings). Max 10 phones per person.
- **Signing out** first asks the database to forget this phone's token. Offline, you stay signed in and
  the row says "Can't reach den. right now. Still signed in." A phone that never saved a token (web,
  notifications off) skips that and signs out offline like before.
- **Sign out everywhere** first forgets *all* your tokens, from this phone, because the other phones can't
  do it once they're signed out. If that fails, nothing is signed out.
- **Deleting your account** removes your tokens too (the database deletes them with the account).
- *Test it:* run `0017`, then `rls_check.sql` (211–230 PASS). On the phone: open den. → a row appears in
  Table Editor → `push_tokens`. Sign out → it disappears. Sign back in → it's back.
- On the web all of this does nothing: push only exists on the phone.
- **On Samsung phones** the channel list is hidden until you turn on Settings → Notifications → Advanced
  settings → "Manage notification categories for each app".

### Push notifications, step B2: the "know who's home." card
- **`src/components/home/PingsCard.tsx`**, on Home between your status card and Roommates. It only shows on
  the phone, only if notifications aren't allowed yet, and not while "Not now" is in effect.
- **Ask:** a little pretend ping ("Sam's home. Go say hi.", with a real roommate's name) + **Turn on** /
  **Not now**. Turn on shows Android's "Allow notifications?" question (`askPushPermission()` in
  `src/lib/push.ts`). Yes → the token is saved straight away and the card turns green: "You're on. Quiet
  while you sleep.", then folds away after 2 seconds.
- **Blocked:** if Android won't ask any more (you said no twice), the card says "pings are off." and
  **Open settings** opens den.'s page in the phone's settings.
- **Coming back to den.** (from settings, or anywhere): it checks again. Turned on in the meantime? Token
  saved, "You're on."
- **Not now** is remembered on the phone (`src/lib/pingsCardSnooze.ts`, key `device.pingsCard`): hidden for
  7 days, and after the 3rd "Not now" it never comes back. Signing out doesn't reset it.
- **Motion:** the gap opens and the card fades up into it; the pretend ping drops in just after.
- **Testing:** Settings → developer → **Reset pings card** forgets every "Not now", and Home re-checks
  straight away. It can't switch notifications off for you; do that in the phone's settings.

### Push notifications, step B3a: the waiting room for pings
Nothing is sent yet. This step only decides *what would be sent, and when*. (Sending is step B3b.)
- **"Let the suite know"** on the Change status sheet is now saved with your status
  (`statuses.let_suite_know`, migration `0018_ping_queue.sql`). It's *write-only*: nobody can read it
  back, not even you, so roommates can't tell which changes you made quietly.
- **The waiting room is the table `ping_queue`:** one row per person, holding the status
  waiting to be announced and when it may go out (`send_after`). The app can't see or touch it.
  The future sender may read it and mark pings as sent, nothing more.
- **A database trigger fills it** every time a status is saved, but only if: *you* changed it (not an
  admin in the dashboard), it's a different status from before, and the toggle was on. Each change
  restarts a 30-second wait, so tapping Studying → Guests → Sleeping quickly = one ping, for Sleeping.
- **Repeats are skipped:** the row remembers the last status the suite was actually pinged about. Go
  Studying → Home → Studying within 10 s and you've ended where you started: nothing to send.
- **Toggle off** cancels anything still waiting, so a quiet change never lets an older ping slip out.
- **A status running out never pings:** running out isn't saved anywhere (each phone just notices the
  end time has passed), and "keep going" keeps the same status, which doesn't count as news.
- *Test it:* run `0018`, then `rls_check.sql` (231–273 PASS). Then change your status in the app and look
  at Table Editor → `ping_queue`.

### Push notifications, step B3b: pings really send
Change your status, and about 10–15 seconds later your roommates' phones buzz: **"Jordan's asleep. /
Tiptoe mode."**, even with den. closed.
- **A timer on the server (Supabase Cron)** wakes up every 5 seconds and asks one question: "is any ping
  due?" Almost always the answer is no, and it goes back to sleep. If yes, it calls our Edge Function
  `send-pings` over the web (`0020_send_pings_cron.sql`).
- **A password only the two of them know.** The call carries a long random secret, made by the database
  itself and kept in Supabase's **Vault**. The function refuses any call without it, so nobody on the
  internet can make it run. (Not Supabase's master key: that would be too powerful to send around.)
- **`send-pings`** (`supabase/functions/send-pings/index.ts`) asks the database for the due pings with one
  call, `claim_due_pings()` (`0019_send_pings.sql`). That call also marks them as taken, all in one step,
  so if two runs ever overlap they can't both send the same ping.
- **Who gets it:** everyone else in your suite who has den. on a phone with notifications allowed. Not you.
  And only if their own settings say yes (step B4, next).
- **Skipped:** if your status already ran out before it could be sent, you left the suite meanwhile, or it's
  over 5 minutes late (the server was down): old news isn't worth a buzz.
- **The words** are all in one small table, `supabase/functions/send-pings/copy.ts`. Change a line there and
  redeploy the function: no app update needed.
- **Expo** delivers them, one request per ping (since B7). If Expo says a phone doesn't exist any more
  (den. was uninstalled), that phone's address is deleted from `push_tokens`.
- **Never twice, maybe never:** if Expo is down, that ping is dropped instead of arriving late.
- **How fast:** the server waits 10 seconds after your *last* change (so tapping Home then Studying sends
  one ping, for Studying), and the timer checks every 5 seconds. Both numbers live in one place, the
  one-row table `private.ping_timing` (`0022_faster_pings.sql`); change them there with one `update`.
- *Test it:* run `0019`, then `0020` (step 0 at its top first), then `rls_check.sql` (274–317 PASS). The
  full step-by-step is in docs/TECH-NOTES.md, step B3b, "Manual test plan".

### Push notifications, step B4: your notification settings
Settings → **Notifications** lets each person choose which pings reach them. The settings belong to your
**account**, not your phone: change them on the web and your phone follows.
- **The page** (`src/app/notifications.tsx`): a master **Status pings** switch (off fades out everything
  under it), one switch per status ("ping me when someone is… Home, Sleeping…", each with its colour dot),
  one switch per **roommate** (off = muted: their avatar fades and it says "Muted"), **Sleep time** (no pings
  while *your* status is Sleeping) and **Quiet hours** (its own page). If your phone isn't allowing den.'s
  notifications, a card at the top says so, with a button to fix it, and the rest is faded.
- **Quiet hours** (`src/app/quiet-hours.tsx`): on/off, From / Until (tap one: hour, minutes and am/pm
  buttons open under it), and which nights. A night is the day it *starts*: Tuesday 11 pm → Wednesday 8 am
  counts as Tuesday. Pings in quiet hours are **skipped**, not saved for the morning.
- **Your phone's time zone** is saved with your settings (`expo-localization`), so "11 pm" means 11 pm where
  *you* are, not on the server (which runs on UTC).
- **Where it's stored** (`0021_notification_settings.sql`): `notification_prefs`, one row per person, which
  only you can read or change. Nobody has a row until they change something, and **no row = everything
  on**, so people who never open the page keep getting every ping. Mutes are in `ping_mutes`: only the
  person who muted can ever see that row, so the muted roommate can't find out.
- **The sender** (`claim_due_pings`, same name as before) now checks each roommate's settings before adding
  their phone: master switch, that status's switch, mutes, Sleep time and quiet hours, worked out in *their*
  time zone. The send-pings function itself didn't change.
- **Saving:** a switch flips at once and saves in the background (`src/state/NotificationPrefs.tsx`). If it
  can't save (no signal), it flips back, buzzes, and a toast says so. Times save once you stop tapping.
- *Test it:* run `0021` and `0022`, then `rls_check.sql` (318–418 PASS). Phone test plan: docs/TECH-NOTES.md, step B4.

### Push notifications, step B5: tapping a ping
Tap "Jordan's home." and den. opens on Jordan's page.
- **Two halves.** `src/lib/push.ts` only *remembers* the tap (the "waiting tap"). `src/components/PingTapOpener.tsx`,
  which lives inside the tabs, opens the page once you're signed in and your roommates have loaded. A tap
  that starts den. from fully closed arrives long before that, so it has to wait somewhere.
- **What you see:** their page (switching to the Home tab, closing any open sheet first, one layer at a
  time). No avatar flight: there's no row to fly from, so the page just fades in. Back goes to Home.
- **Not in your suite** (they left, or the ping was for another account on this phone)? Home, with the toast
  "Can't open that one. They're not in your suite." Signed out? The tap is forgotten.
- **Never trusted:** den. only opens someone it can already find in your own suite, even though since step
  B6 a fake ping is very hard to send.
- **Once only:** Android remembers the last tapped ping even across reloads, so den. tells it to forget the
  tap as soon as it has it.
- **A tidy shade:** whenever den. opens or comes back to the front, its old status pings are cleared from
  the notification shade. Home already shows everyone's live status.
- *Test it in the browser:* Settings → developer → **Pretend a ping was tapped** (or **…from someone not in
  the suite**). Both fire 3 s later, so you can open the status sheet or switch tabs first.

### Push notifications, step B6: only den. can send pings
- **Before:** a phone's push token was like an address on an envelope: anyone who had it could mail that
  phone a ping that looked like it came from den.
- **Now:** Expo's "Enhanced Security for Push" is on, so Expo also asks for a secret password (our Expo
  access token) with every send. Without it: refused (`UNAUTHORIZED`).
- **Where the password lives:** only in Supabase → Edge Functions → Secrets, as `EXPO_ACCESS_TOKEN`. The
  `send-pings` function reads it from there and sends it along. It's not in the app or in git.
- **No code changed:** `send-pings` was written in B3b to send the password whenever that secret exists.
- **`scripts/push-test.ps1`** now only works if you first put the token in that PowerShell window
  (`$env:EXPO_ACCESS_TOKEN = "…"`). Close the window afterwards to forget it.

### Push notifications, step B7: the red-team fixes
The red-team review (`docs/push-security-review.md`) found two ways to spoil pings. Both are fixed.
- **One bad address can't sink everyone any more.** `send-pings` used to put every suite's pings into
  one envelope to Expo, and Expo throws the whole envelope away if one address belongs to a different
  Expo app. Now each ping gets its own envelope. If Expo still refuses one because of a foreign address,
  `send-pings` splits it up, sends the good part, and deletes the foreign address so it can't happen
  again. If nothing at all goes through, it deletes nothing (the problem is probably ours, not theirs).
  The Expo part lives in `supabase/functions/_shared/expo.ts` (moved there so pokes use it too).
- **A 2-minute cooldown per person.** After your ping goes out, your next one waits until 2 minutes have
  passed. Change your mind three times in that window and your roommates get one ping, for where you
  ended up. End up back where you started and they get nothing. So the most anyone can buzz the suite is
  30 times an hour, instead of ~300. The number is `cooldown_seconds` in `private.ping_timing`, next to
  the other two timing numbers (`0024_ping_cooldown.sql`).
- **Lock-screen text stays as it is** (decided): the quick glance is the point of a ping.
- *Test it:* `node supabase/tests/send_pings_check.mjs` (a pretend Expo, all PASS), run `0024`, then
  `rls_check.sql` (420–444 PASS).

### Faces on pings, and Poke
- **Faces.** If the person who changed their status has a photo, the ping shows it on the right. Photos
  are private, so `send-pings` makes a link that only works for 1 hour (the phone grabs the picture as
  soon as the ping lands). No photo (emoji or initial)? The ping looks the same as before. The tiny icon
  in the status bar is always den.'s, because Android insists.
  Heads-up: that link passes through Expo and Google on its way, and works for anyone who has it for
  that hour.
- **Poke.** The "Poke" button on a roommate's page sends them "Erin poked you." with a random silly
  line ("Boop."). The app only says *who*; the `poke` server function works out *you* from your sign-in,
  checks you're in the same suite, and sends it right away.
- **Loud or quiet.** One database function, `private.is_quiet_now`, answers "is this person quiet right
  now?" (asleep with Sleep time on, or in their quiet hours). Status pings skip quiet people; pokes still
  arrive, but silently. That's why there are two poke channels on the phone: "Pokes" (sound + pop-up)
  and "Pokes while you sleep" (silent). Android picks the sound from the channel, not the message.
- **Muted?** Then the poke goes nowhere, but the poker still sees "Booped" so they can't tell.
- **No cooldown** on pokes (my choice). If someone overdoes it, mute them.
- Tapping a poke opens the poker's page, like tapping a status ping.
- *Test it:* run `0025`, then `rls_check.sql` (445–471 PASS); `node supabase/tests/poke_check.mjs` and
  `node supabase/tests/send_pings_check.mjs` (all PASS). Deploy `send-pings`, then `poke`.

### Invite links (part 1: the link and remembering it)
- **The link.** The QR and "Share invite link" now use `https://den.ericzhong.ca/join/K7Q2MX` instead of
  `den://join/K7Q2MX`. A normal web address is tappable in every chat app. (It doesn't open anything yet:
  the website and the "open in den." part come in later steps.)
- **Reading a code.** `parseInviteCode()` (`src/lib/inviteLink.ts`) turns whatever was scanned or tapped
  into a code: the https link, an old `den://` link, or just `k7q2mx` typed lowercase all give `K7Q2MX`.
  Anything else (another website, wrong length) gives nothing.
- **Remembering it.** If someone taps a link before signing in, the code is saved on the device (the
  "pending invite", `src/lib/pendingInvite.ts`) for 24 hours. After sign-in and profile, instead of
  "find your suite." they go straight to that suite's join card. It's forgotten once they join, tap
  "Not now", or sign out.
- *Test it:* `node scripts/test-invite-link.mts` (every line PASS). In the app: Home's + → Invite a
  roommate → **Share invite link** shows the https link.

### Invite links (part 2: peeking before you join)
- **Why.** Tapping a link should show "Join Suite 4B?" with who's in it *before* you join. But the database
  only lets you see the suite you're already in. So there's a new door just for this: `peek_suite`
  (`0026_peek_suite.sql`), used by `peekSuite()` in `src/lib/suite.ts`.
- **What it shows.** The suite's name, and for each person only their first name, colour and emoji. Never
  photos, statuses, locations or ids.
- **No guessing.** A wrong code counts as a wrong guess, in the same pile as joining: 10 wrong tries an
  hour, peeks and joins together, then even the right code is refused for a while.
- *Test it:* run `0026`, then `rls_check.sql` (472–484 PASS).

### Invite links (part 3: the join screen)
- **Where links land.** `src/app/join/[code].tsx` is the page for `/join/K7Q2MX`. The `[code]` in the file
  name means "any code": Expo Router hands it to the screen. Phone or web, it's the same screen.
- **What you see** depends on who you are:
  - *Signed out in iPhone Safari* → the invite page first (see "den. on an iPhone's home screen", part 4).
  - *Signed out* → the code is remembered, and you go to Welcome. After sign-in + profile you come back here.
  - *No profile yet* → remembered too, then Profile.
  - *No suite* → a quick peek, then the **"Join Suite 4B?"** card (`src/components/join/JoinCard.tsx`):
    roommates' initials or emoji in their colours, a black **Join**, and **Not now** (→ "find your suite.").
  - *Already in that suite* → "You're already in Suite 4B. Taking you home…", then Home.
  - *In a different suite* → "You're in Suite 3A. Leave it first…" and a Back home button. Nothing is left for you.
  - *The link's no good* (stale code, full, too many tries, offline, or not a code at all) → a short line
    saying why, and **Type a code instead**. Offline also gets **Try again**.
- **Peeks once.** A wrong code counts as one of your 10 wrong guesses, so the screen peeks only once per
  code. A link that isn't even a code (`/join/hello`) never asks the server.
- **Forgetting the remembered code.** After Join, Not now, Type a code instead, a dead code, or finding
  out you're in a suite already. Offline keeps it, so it can try again next time.
- **Signed in to an account that's already in a suite?** The start route (`src/state/startRoute.ts`) now
  shows you "You're in Suite 3A" once if a code is still remembered, then forgets it, so it can't pop up
  later after you leave.
- Words: `joinCopy` in `src/lib/suiteCopy.ts`.
- *Test it (browser):* sign in, make sure you're not in a suite, then open
  `http://localhost:8081/join/YOURCODE` (a real code from another account). Or open it signed out: you
  land on Welcome, and after signing in you're back on the card.

### Invite links (part 4: the QR scanner)
- **Where:** "find your suite." → the ⌗ button next to Join suite → `src/app/scan.tsx`. Phones only: the
  website has a **Paste** button there instead.
- **What you see:** the camera, darkened around a rounded window with four corner marks, "point it at the
  code." on top and **Type the code instead** at the bottom.
- **The moment it sees a den. QR:** the picture freezes, a spinner, then the corners turn green, a tick pops
  in, a success buzz, and Home. No "are you sure?" tap.
- **Anything else:** a random QR → "That's not a den. code." for 2 seconds. A wrong or full suite → the same
  line typing the code would give, and scanning carries on (that one QR is ignored from then on, so it can't
  eat your 10 wrong guesses an hour).
- **Camera refused:** a calm "camera's off." card with Type the code instead and Allow camera (Open settings
  once Android stops asking).
- **Library:** `expo-camera` (native code: it works after the next phone build, invite-links Task 6).
- *Test it:* on the phone, after the new build. In the browser you can open `http://localhost:8081/scan`
  by hand to see the layout (it asks for the webcam).

### The desktop "glance board" (hosting phase, Task 1)
- **When:** in a web browser at least **768px wide**. Narrower windows, and the phone apps always, get
  the normal phone layout. It goes by window width, so dragging a window narrower switches it live.
- **Left column** (`src/components/board/GlanceColumn.tsx`): den. logo, "who's home.", suite and day,
  the vibe line, your black status card (→ Change status), then your roommates. Click one and their page
  opens on the right; their row slides out a little while it's open.
  It grows with the window: 400px wide below 1180px, 460px up to 1440px, then 500px with equal air
  on both sides.
- **Right panel** (`src/components/board/BoardPanel.tsx`): a List / Calendar / Map / Settings switcher
  (`BoardTabSwitcher.tsx`) and the + menu. It starts on the List. Closing a roommate's page brings back
  whichever tab you were on (`src/lib/boardPanelTab.ts`).
- **Centred column:** List, Settings and a roommate's page stop at 760px wide (`READING_WIDTH` in
  `src/lib/boardLayout.ts`) and sit in the middle of the panel. The switcher and + use the same width, so
  they line up with the page's edges. The Map and the Calendar ignore it and fill the panel.
- **The trick:** it's the *same* tab navigator as on a phone, only with the island hidden and a column
  next to it. Resizing never rebuilds it, so you stay on the same page. Home's logic is shared too
  (`useRoommateRows`, `RoommateSection`, `usePlusMenu` in `src/components/home/`), so both layouts always agree.
- **Other screens** (onboarding, the join card, Profile and the other Settings pages) sit in a centred
  column up to 520px wide. Sheets (Change status, Invite) are centred and up to 560px wide.
- *Test it:* `node scripts/test-board-layout.mts` (the 768px rule), then `npx expo start --web` and drag
  the browser window wider and narrower.

### den. on the web: den.ericzhong.ca (hosting phase, Task 2)
- **What lives where:** `/` is the front page (a placeholder for now), `/app` is the whole den. app,
  `/join/CODE` is an invite link, and `/.well-known/assetlinks.json` is the note that tells Android
  "den.ericzhong.ca links belong to the den. app".
- **How an invite link travels:** someone taps `https://den.ericzhong.ca/join/K7Q2MX`.
  - Phone with den. installed → Android opens the app straight on the join screen. The website never
    sees the tap. This works because of a handshake with two halves: `app.json` says "den. handles
    `https://den.ericzhong.ca/join…`" (`android.intentFilters`, with `autoVerify`), and the website's
    `assetlinks.json` says "yes, and here is the fingerprint of den.'s signing key". Android checks the
    website's half **once, when the app is installed**. If the two don't match, links quietly open in the
    browser instead. Check it on the phone with
    `adb shell pm get-app-links ca.ericzhong.den` (should say `verified`).
  - Anywhere else → the browser asks the website, which answers "go to `/app/join/K7Q2MX`" (a 302
    redirect). The web app opens on the join card, or remembers the code through sign-in.
- **Refreshing a page like `/app/settings`:** there's no file called `settings`, so a plain file host
  would say "not found". A tiny Cloudflare program (`site/worker.js`) catches that and hands back the
  app's `index.html` instead; the app then reads the address and draws Settings. A file that is truly
  missing (a `.js` or `.png`) still gets an honest 404.
- **The `/app` prefix is website-only:** `app.config.js` adds `baseUrl: '/app'` only when
  `DEN_WEB_BASE_URL` is set, and only `scripts/build-site.mjs` sets it. Phone builds never see it.
- **Commands:** `npm run build:site` builds the web app into `site/public/app` (not saved in git);
  `npm run site:dev` runs the whole site on your computer at `http://localhost:8787`, exactly like
  Cloudflare will. Every push to `main` rebuilds and redeploys the live site.
- *Test it:* `node scripts/test-site-worker.mts` (every link rule) and `node scripts/test-app-config.mts`
  (the prefix never reaches phone builds). Setup steps for the live site: `docs/web-deploy.md`.

### den. on an iPhone's home screen (part 1: the app feel)
There's no iOS app, so iPhone roommates add the website to their home screen. These pieces make it
open like an app:
- **`site/public/den.webmanifest`** is a small note to the phone: "I'm called den., open me at `/app`,
  full screen, on this grey". `apple-touch-icon.png` beside it is the icon. Both the front page and the
  app point at them, so it works whichever page someone adds.
- **`public/index.html`** is the web app's page. Expo fills in the title and scripts when it builds.
  It holds the touch rules: no page bounce, no double-tap zoom, and (only when opened from the home
  screen) no text selection or long-press menu. Text boxes still work normally.
  Don't mix it up with `site/public/index.html`, which is the front page.
- **The splash:** "den." on grey, drawn straight in that page so it shows before any code has loaded.
  `src/components/WebSplash.web.tsx` fades it out (220 ms) when the first words of a real screen (not just the island)
  appear. Taps go through it, so it can never block a screen.
- **Phone builds are untouched:** Android uses `WebSplash.tsx`, which does nothing.
- *Change the icon or logo:* `scripts/icons/make.js` makes the website's icons too, and
  `node scripts/icons/make.js --splash-svg` prints the splash drawing to paste in.
- *Test it:* `node scripts/test-site-pages.mts`.

### den. on an iPhone's home screen (part 2: "Add to iPhone" on the front page)
- **Three buttons:** Open in your browser, Add to iPhone, Download for Android. The black one comes first and
  fits the visitor: Add to iPhone on an iPhone, Download for Android on Android, Open in your browser on a computer.
- **`site/public/place.js`** reads the browser's description of itself and decides: computer, iPhone Safari,
  the home-screen app, another iPhone browser, or Android. The app has the same rules in `src/lib/place.ts`.
- **On an iPhone** the button slides up "put den. on your iPhone.": three steps with a picture that plays them
  in a loop. Tap a step to jump to it. Close it with Got it, the dimmed area, or a swipe down. In Chrome or
  Instagram it first says to open den. in Safari, because the steps only match Safari.
- **Anywhere else** it shows a QR code. Scanning it opens `den.ericzhong.ca/#iphone`, which pops up the steps by itself.
- **The words** are in `src/lib/addToIphoneCopy.ts` and typed again in `site/public/index.html`. Change both;
  the test complains if they differ.
- *Try changing:* `STEP_MS` in `site/public/front.js` (2700 = each picture stays 2.7 seconds).
- *Test it:* `node scripts/test-place.mts` and `node scripts/test-site-pages.mts`.

### den. on an iPhone's home screen (part 3: the tip card inside den.)
- **Who sees it:** only people using den. in iPhone Safari. A small card sits above the island on Home:
  "Nicer full screen. Add it to iPhone." Not in the home-screen app, other iPhone browsers, Android or computers.
- **Show me** slides up the same "put den. on your iPhone." popup as the front page
  (`src/components/iphone/AddToIphoneSheet.tsx`). Closing the popup keeps the card, in case they need the steps again.
- **×** closes the card for good on that phone (`src/lib/iphoneTip.ts` remembers it, even after signing out).
- **Room for it:** Home gets extra space at the bottom while the card shows, so the last thing on the page
  still scrolls clear of it.
- **Two popups, same look:** if you change the pictures or timing in one, change `site/public/index.html` too.
- *Try changing:* `delay(700)` in `src/components/iphone/SafariTip.tsx` (how long the card waits before sliding in).

### den. on an iPhone's home screen (part 4: the invite page and Paste)
- **Why:** the home-screen app can't see anything saved in Safari, so the invite code has to be carried across by hand.
- **The invite page** (`src/components/join/InviteOnIphone.tsx`): tap an invite link in iPhone Safari while signed out and
  you get "you're invited." with the code in big letters. Everyone else goes the way they did before.
- **Add to iPhone** copies the code, then shows the steps. The popup only says "K7Q2MX is copied" if it really was.
  **Join in Safari instead** remembers the code and goes to Welcome.
- **Paste** on "find your suite." (website only, where phones have the QR scanner) finds the code even in the whole shared
  message, or in the address copied from the browser (`findInviteCode()` in `src/lib/inviteLink.ts`). It fills the box; you
  still tap Join suite.
- **Words:** `inviteOnIphoneCopy` and `codeHintCopy` in `src/lib/suiteCopy.ts`.
- *Try changing:* `SHOW_MS` in `InviteOnIphone.tsx` (1800 = "Copied" stays 1.8 seconds).
- *Test it:* `node scripts/test-invite-link.mts`.

### den. on an iPhone's home screen (the whole thing in five bullets)
- **No iOS app:** iPhone roommates add the website to their home screen. It gets its own icon, a splash and full screen.
- **Being shown how:** the front page's Add to iPhone button, the tip card on Home and the invite page all open the same three steps.
- **Safari and the home-screen app are strangers:** they don't share sign-in or anything saved, so you sign in again in the new app.
- **Invites:** the invite page copies the code, and Paste on "find your suite." brings it in. (We tried making the icon open on the
  invite itself, but it still opened on the normal start screen.)
- **Joining looks calmer everywhere:** "You're already in Suite 4B" can no longer flash up just after tapping Join.

### The front page (den.ericzhong.ca)
- **What you see, top to bottom:** the sticky top bar (logo, Statuses / The list / Map / Privacy, black
  **Open den.**) · the giant "your suite, in sync." whose full stop is a round **status dot** (it starts
  purple because Jordan's asleep) · a pretend suite's **who's home.** board with four roommates and two
  little cards floating beside it (desktop only) · a big card with the **six statuses** as buttons · the
  **shared list** · the **map** ("Around, only if you say so.") · three **pokes**, one of them silent ·
  "get your suite in sync." with the three big buttons again · the footer (Privacy, Delete your account,
  Contact).
- **Download for Android** is one of the three big buttons (white, with a black Android robot head). Google asks for a credit line wherever the robot appears,
  so the footer ends with one in small print. It's a link to `den.apk` in the newest GitHub release, so a new release needs no
  website change, as long as the file keeps that name. Tapping it also fades in how to install it (if scripts are
  blocked, that line simply always shows).
- **Every Open den. button goes to `/app`**, the real web app. The names are made up (Jordan, Sam,
  Priya, Alex, Maya); the sentences are the app's real ones ("Jordan's asleep. Tiptoe mode.", "Boop.").
- **Where the files are** (all in `site/public/`): `index.html` (the page and its own styles),
  `site.css` (colours, fonts, top bar, buttons and footer, shared with the privacy pages below),
  `fonts/` (Figtree), `vendor/` (Lenis, the smooth-scroll helper the motion step uses).
- **Everything is written straight into the HTML**, so the page reads fine even if its script never
  loads. The script, `site/public/front.js`, only changes what's already there.
- **What moves** (all in `front.js`):
  - **The board** lives its evening: every 2.6 s one roommate's status changes (tag colour fades, the tag
    bounces, the line under "who's home." fades to the new one). The order is the `SCRIPT` list. The
    headline's full stop takes the latest colour (grey "out" is skipped, like the logo). The timer stops
    while the tab is hidden, so coming back doesn't play a burst of changes.
  - **Status buttons:** click one and the big sentence changes with its colour. Click only: scrolling
    past does nothing.
  - **Smooth scrolling (Lenis)** with a mouse or trackpad. Phones keep their normal scrolling.
  - **The two floating cards** drift at their own speeds as you scroll (parallax, desktop only).
  - **Pokes** drop in one by one as you scroll down; the two loud ones buzz, the silent one doesn't.
    Drag one sideways (more than 110 px) to clear it; scroll back above and down again and they're back.
    An up-and-down finger swipe on a poke still scrolls the page.
  - **List items** tick off when you tap them.
- **Reduce motion** (a setting in Windows, Android, macOS...) turns all of that off: the board stays
  still, pokes just show, no smooth scrolling. Status buttons and list ticks still work, instantly.

### The privacy and delete-account pages (Google Play needs both)
- **Addresses:** `den.ericzhong.ca/privacy` and `den.ericzhong.ca/delete-account`. The files are
  `site/public/privacy.html` and `delete-account.html`; Cloudflare serves `privacy.html` at `/privacy` by itself
  (and sends `/privacy.html` there too). No script on either page, just HTML + `site.css`.
- **privacy.** says, in plain English: what den. stores and why (one row per kind of data), who sees it (your
  suite only), which services handle it (Supabase, Resend, Google, Expo + Firebase, OpenFreeMap, Cloudflare),
  what den. doesn't do, how long things are kept, the minimum age, and the contact address.
- **delete your account.** shows the 3 steps in the app (Settings → your name → hold "Delete account" 3 s), what
  goes and what stays, and how to ask by email if you can't get in.
- **Written from the code, so keep them in step:** a new table, a new service, or a change to what gets deleted
  means changing these pages (and the "Last updated" date) in the same step. Comments marked ⚠️ in the HTML are
  questions only you can answer.
- **Look:** one reading column, a white "short version" card at the top, facts in a white card with a label on the
  left. Styles are the `.doc` rules in `site.css`. On a phone the labels stack above the text.
- **Tweaking it:** in `front.js`, `BOARD_STEP_MS` (board speed, 2600 = 2.6 s), `lerp: 0.09` (smooth
  scroll weight: smaller = floatier), `FLOAT_SPEEDS` (parallax), `SWIPE_AWAY_PX` (how far to drag a poke).
  Animation lengths (bounce, buzz, fades) are in the `<style>` in `index.html`.
- **Nothing is loaded from other websites**, not even the font: visitors' browsers only ever talk to
  den.ericzhong.ca. `node scripts/test-site-pages.mts` checks this, plus links, preview tags and the
  pieces the script will need.
- **Try it on your computer:** `npm run site:dev`, then open the address it prints.
- **Logo dot:** the small "den." in the top bar still cycles through the status colours, as in the app.
- **Link previews:** when someone pastes the address into Discord or Messages, the app reads a few
  hidden tags in the page (title, description, picture) and draws a card. The picture is
  `site/public/og.png`.
- **Changing the preview picture:** edit `site/og/og-image.html` (open it in a browser to look), then
  run `npm install --no-save playwright-core` and `node scripts/make-og-image.mjs`.
- Invite links and links into the web app show the same card. Their tags are in `public/index.html`.

### Calendar schedules (part 1: the maths)
The roommate page's **Tomorrow** list and **Free this week** grid are still fake. This first part is the
recipe that will draw them from real calendar events once they're imported.
- **Where:** `src/lib/calendar/schedule.ts` (the recipe) and `src/lib/calendar/types.ts` (the shapes).
- **Tomorrow:** tomorrow's events in time order. A gap of an hour or more after an event (up to 11 pm)
  becomes an "Open · Free" row. Nothing before 8 am counts as Open.
- **The grid:** each day has three slots, morning (6–12), afternoon (12–5) and evening (5–11). A slot is
  free unless a Busy or Team event touches it. "Free" events never block.
- **Your edits win:** if you rename an event or mark it Free in den., that's what roommates see.
- **Colours:** **Busy** blocks wear the person's own avatar colour (Jordan's lavender, Sam's mint…), **Free** is
  near-white with a thin grey edge, and **Team** (group things like practice or a club meeting) is solid deep teal.
  Your own pages use your colour. Colours come from `tagStyle` in `src/components/roommate/TomorrowCard.tsx`.
- **Test it:** `node scripts/test-calendar-schedule.mts` → every line says PASS.

### Calendar schedules (part 2: how an import keeps your edits)
When your phone imports your calendar, den. compares what's on the phone with what it already saved for
you, and makes a short to-do list: **add** these, **change** these, **delete** these.
- **Where:** `src/lib/calendar/merge.ts` (`planSync`). Nothing calls it yet; the phone import (part 5) will.
- **Two halves per event:** the time, title and kind are copied from your phone every time. Your edits in
  den. (a new name, Busy/Free/Team, "removed") sit in separate spots that an import never writes.
- **So:** an event you renamed still moves if its time moves on your phone. An event you removed stays
  removed. An event you deleted from your real calendar disappears from den. too, edits and all.
- **Privacy:** if a calendar is shared as "busy only", its titles are wiped from the database, not just hidden.
  Turning a calendar off deletes its events from den.
- **Skipped:** all-day events, and calendars you haven't switched on.
- **Links are kept apart (getting ready for calendars added by pasting a link):** their events are never on
  your phone, so a phone import now ignores them. Before, it would have deleted them as "gone from the phone".
- **Test it:** `node scripts/test-calendar-merge.mts` → every line says PASS.

### Calendar schedules (part 3: where it's saved)
Two new database tables hold imported calendars (`supabase/migrations/0027_calendar.sql`). Nothing writes to
them yet; the phone import (part 5) will.
- **`calendar_sources`:** your phone calendars and how each is shared (not shared / with titles / "Busy" only /
  as Team). **Only you** can see this list. Roommates never learn which calendars you have.
- **`calendar_events`:** the events you share. Your current suitemates can read them, except ones you removed.
  Other suites and signed-out people see nothing.
- **Removed events** stay as a hidden row, so the next import doesn't bring them back.
- **Limits:** 500 events each; only you can add, change or delete yours, and only while you're in a suite
  (deleting works any time). Leaving a suite hides your events from your old suitemates. Deleting your account
  deletes all of it.
- **Test it:** run `0027`, then `rls_check.sql` (485–522 and 550–552 PASS; also needs `0028`).

### Calendar by link (part 1: where links are saved)
For iPhone roommates, who will paste a calendar link on the website. This part is only the storage
(`supabase/migrations/0028_calendar_links.sql`).
- **`calendar_links`:** one row per pasted link. The calendar's name, colour and sharing stay in
  `calendar_sources`, same as a phone calendar.
- **Locked:** a link can open your whole calendar, so it's treated like a password. The app can't read it back,
  not even for you. Only den.'s server can, through two small functions.
- **Limits:** 10 links each, no repeats, and only while you're in a suite. The server saves new ones as "Not shared", then the
  Calendar page sets them to match your other calendars (part 3).
- **Removing:** deleting the calendar or your account deletes the link with it.
- **Test it:** run `0028`, then `rls_check.sql` (523–553 PASS).

### Calendar by link (part 2: the server opens the link)
A web page isn't allowed to open files on other sites, so a small program on Supabase does it: the
`calendar-link` server function. The app's side is part 3.
- **Where:** `supabase/functions/calendar-link/`. `safeOpen.ts` opens the link, `readCalendar.ts` turns the file
  into events, `request.ts` decides what the app may ask, `index.ts` checks who's signed in.
- **Three things it can do:** *check* a link (name, colour, how many events), *add* it (saved as "Not shared"), and
  *read* your saved links (their events, or what went wrong with each one).
- **It's careful:** only normal public websites, never something private inside the server's own network. It gives up
  after 10 seconds, 5 MB, or a repeat rule made to run forever. Links never show up in answers or logs.
- **It never guesses:** if a file is cut off or broken, it says "try again" instead of "fewer events", because den.
  deletes events that are missing from the answer.
- **Your edits stick:** each event gets a key made from its own id (plus its original day, for repeats). The key is
  the same on every device, so a rename in den. survives the next import.
- **Test it:** `node supabase/tests/calendar_link_check.mjs` → every line says PASS.

### Calendar by link (part 3: adding one on the website)
On the website, Profile → **Calendar** now has **Paste calendar link**. The calendar you add works like a phone one:
it starts out shared like your other calendars (titles if it's
your first), you can change that, and den. keeps it up to date.
- **Where:** `src/components/calendar/AddLinkSheet.tsx` (paste it → name it), `src/lib/calendar/links.ts` (talks to the
  server), `src/lib/calendar/sync.ts` (the import), `src/lib/calendarLinkCopy.ts` (all the words, errors too).
- **Importing:** den. asks the server for your links' events, compares them with what's saved, and saves only the
  difference. It does this when den. opens (at most every 10 minutes), after a sharing change, and on **Import updates**.
- **A link that can't be read changes nothing.** Its row says "Link stopped working" or "Couldn't check just now", its
  events stay, and your other calendars still update. Switching it to "Busy" still hides its event names.
- **Sharing less counts at once.** "Not shared" deletes the events and "Busy" wipes their names as soon as you pick it,
  before any link is opened (`hideNow` in `sync.ts`).
- **Remove calendar** (at the bottom of a linked calendar's sheet, tapped twice) deletes the link and its events.
- **Phone and link calendars stay apart:** the website lists Android phone calendars but can't change them. The Android
  app can change and remove linked ones, but not add them.
- **Test it:** `node scripts/test-calendar-merge.mts` → every line says PASS.

### Calendar by link (part 4: finding your link)
Under **Paste calendar link** there's a list, "where's your calendar?": Apple, Google, Outlook, School or something else.
Each opens a sheet with a few short steps.
- **Where:** `src/components/calendar/LinkHelpSheet.tsx`. The steps themselves are `linkHelp` in
  `src/lib/calendarLinkCopy.ts`. Words between `*stars*` come out bold.
- **Stuck while pasting?** The paste sheet has **Where's my link?**, which opens the same list.
- **Google and Outlook need a computer.** So on a phone their button says "Got it" instead of "Paste calendar link".
- **If a company renames its buttons,** change the words in `linkHelp`. The help pages they came from are listed above it.
- **The privacy page** says den. saves the link and opens it from its server.
- **Try it yourself:** add a line to a calendar's `notes` and see it show up at the bottom of its sheet.

### Calendar schedules (part 4: the roommate page reads them)
The roommate page's **Tomorrow** list and **Free this week** grid now come from the database. The fake
schedules are gone from `src/data/mock.ts`.
- **Where:** `src/lib/calendar/events.ts` loads someone's rows (`useRoommateEvents`), and the page hands them
  to the recipe from part 1. The same file has `editEvent` / `removeEvent` for the Calendar screen (part 6).
- **When:** each time the page comes into view, so coming back to it shows fresh rows.
- **Nobody's imported anything yet**, so for now everyone shows a **"No calendar yet."** card. On your own
  page the line points you to your calendar (part 6).
- **Note:** the grid is Sunday → Saturday of *this* week (it used to be Monday → Sunday; see part 8).
- **Try it in the browser:** `scripts/local/fake-session.js` gives the pretend roommate Jordan a few events.

### Google Calendar, straight from Google
A phone's own calendar storage can miss events that Google Calendar shows. So the Android app asks Google itself.
- **Connecting:** Profile → Calendar → **Connect Google Calendar**, once. den. can only read, and Google's access stays
  on your phone (`src/lib/calendar/google.ts`; `googleRead.ts` turns Google's answers into events).
- **Staying up to date:** den. checks each time you open it, and every 30 seconds while it's open (pasted links: every 10 minutes). When an
  import saves something, Home and your week redraw by themselves (`eventsChanged` in `events.ts`).
- **Refreshing:** opening den., reloading the website and pulling down on Home all check every calendar.
- **Taking over:** if the phone's copy of the same calendar was shared, Google's replaces it. Each calendar keeps its
  sharing choice, and events you hid or renamed stay that way (`planGoogleList` and `carryEdits` in `merge.ts`).
- **Your email stays private:** Google names calendars after your email, so den. saves a scrambled version instead.
- **Test it:** `node scripts/test-calendar-google.mts` and `node scripts/test-calendar-merge.mts` → all PASS.

### Google Calendar on the website, and more than one account
Profile → Calendar on the website now has **Connect Google Calendar**. Each Google account gets its own list, titled with
its email, so you can share one calendar from school and keep the personal ones private.
- **Connecting:** the page goes to Google, you tap Allow, and it comes back with a one-time code. `googleReturn.web.ts` keeps
  that code safe, and den.'s server swaps it for the real permission.
- **Adding another:** under **add another** → Google account. Each calendar remembers its account (`0033`), so checking one
  account never touches the other's calendars.
- **Phone and website together:** the Android app reads accounts you connected on the website too. An account that only works
  on your phone shows **Connect it here too** on the website.
- **Disconnect:** tap twice under an account. Its calendars and events leave den. everywhere.
- **Try it without a real account:** `scripts/local/fake-session.js` has a pretend Google.

### Google Calendar on the website (the server's part)
A browser may only read Google Calendar for about an hour. So den.'s server keeps the long-lasting permission, and gives
the browser a short pass each time.
- **Where:** `supabase/functions/google-calendar/`. `seal.ts` locks the permission, `google.ts` talks to Google,
  `request.ts` decides what the website may ask, `index.ts` checks who's signed in.
- **Three things it can do:** *connect* (save the permission, locked), *access* (a new pass), *disconnect* (forget it and
  tell Google).
- **It never sees your events:** the browser asks Google for those itself, with the pass.
- **Two halves, two places:** the locked permission is in the database (`0032`), the key is a Supabase secret. One without the
  other is useless.
- **Test it:** `node supabase/tests/google_calendar_check.mjs` → every line says PASS.

### Calendar schedules (part 5: reading your phone's calendar)
**An event isn't showing up?** In a dev build, Settings → developer → **What's on my phone's calendar?** lists what
Android has for today and tomorrow. Not in there = it never reached den. (check Google Calendar's sync).

den. can now read the calendar on your phone (whatever syncs into it, like Google Calendar) and copy the
shared events into the database. It only ever **reads**: the app isn't even allowed to change your calendar.
- **Where:** `src/lib/calendar/device.ts` talks to the phone, `phoneRead.ts` tidies what comes back, and
  `sync.ts` does the import (using the to-do list from part 2).
- **When:** each time den. opens or comes back to the front, at most every 10 minutes, and only if you
  already allowed calendar access (it never pops up a question by itself).
- **What:** only calendars you've switched on, from this Monday to two weeks ahead. All-day events are skipped.
- **Recognising an event again:** a one-off event keeps its key wherever you move it. Repeating events (a
  weekly lecture) are recognised by day, so moving one to a different day counts as a new event.
- **On the website:** nothing to read, so importing only happens in the app on your phone.
- **Try it:** Profile → **Calendar** (part 6).
- **Test it:** `node scripts/test-calendar-device.mts` → every line says PASS.

### Calendar schedules (part 6: the Calendar screen, "your calendar.")
Profile (Settings → your name) → **Calendar** is where you connect your calendar and choose what your suite sees. Your own roommate
page has a **Connect calendar** button too, when it's empty.
- **Where:** `src/app/calendar.tsx` (the page), `src/components/calendar/` (a calendar's row, the two sheets),
  `src/lib/calendarCopy.ts` (all the words).
- **Connect calendar:** asks Android for calendar access, then lists every calendar on the phone as
  **Shared · titles** and imports them, so your week shows up straight away. The card says so before you tap.
  Calendars you add to the phone later join the next time you open this page, and **copy how you share the
  others**: all "Busy" → "Busy", all Not shared → Not shared. Mixed → what most have; a tie → the more private.
- **Per calendar:** tap it to choose Not shared / Shared · titles / Shared · "Busy" / Shared · team. Each
  choice shows an example row ("they see 10:00 Chem lab Busy"), using a real event name from that calendar
  when den. has one. Picking one saves it and imports straight away.
- **Editing an event** isn't on this page any more: it's in your detailed week (part 9).
- **Import updates** checks your phone calendar now (den. also does it by itself when opened).
  **Hold to reset calendar** forgets everything: the calendar list, pasted links, events and den. edits. You're
  back at **Connect calendar**, and nothing is shared until you tap it. To undo the edits on just one event, use
  "Use my calendar's version" in its Edit sheet.
- **Said no to calendar access?** The page says so, with **Open settings**. Allow it there, come back, and
  the page notices by itself.
- **On the website:** you add calendars by pasting a link instead (see "Calendar by link (part 3)"). Calendars from
  an Android phone are listed there but only change in the app. Editing events works, from your week on Home.
- **Profile's Calendar row** says **Off** or how many calendars are shared.
- **Test it:** `node scripts/test-calendar-schedule.mts` (now also checks the day-by-day list).

### Calendar schedules (part 7: "what your suite sees" preview)
The calendar used to live in Settings → Privacy and only showed your raw events, so you couldn't tell what
roommates actually got. Now it lives on your **Profile**, with a preview.
- **Profile ("you."):** a **"your week, as the suite sees it"** section shows **Tomorrow** and **Free this
  week** exactly as they look on your roommate page, then a **Calendar** row (Off / 2 shared) into "your calendar.".
- **"your calendar." page:** the same preview sits at the top, under **"what your suite sees"**. Change how a
  calendar is shared, or rename / hide an event, and the preview changes at once. The event list below is
  labelled **"only you see this list"**: it's your raw events, with real names.
- **Nothing shared?** The preview shows the **"No calendar yet."** card, because that's what roommates see,
  with a line written to you: "Roommates see this for now. Share a calendar and your week shows up here."
- **Why it can't lie:** the preview uses the same rows roommates read, the same recipe
  (`toSchedule` in `src/lib/calendar/schedule.ts`) and the same two cards. The piece is
  `src/components/calendar/SchedulePreview.tsx`.
- Settings → Privacy now only has Location sharing. Settings' profile card says "name, colour, calendar".
- **Moved again (part 9):** the preview now lives at the bottom of Home, not on Profile or the calendar page.

### Calendar schedules (part 8: the week, Sunday to Saturday, and exact times)
"Free this week" used to run Monday → Sunday, so on a Sunday it showed a week that was almost over.
- **Sunday → Saturday now**, everywhere: the grid, the detailed week, and your phone's import (which now reads
  from this Sunday, so the Sunday column has events too).
- **Where you are in the week:** today's letter sits in a black circle, days already over are washed out, and a
  small black **>───** line sits in today's column at how far through the morning / afternoon / evening it is.
- **"See exact times ›"**: tap the grid (on anyone's roommate page, or your week on Home; on a computer it opens
  the Calendar tab instead, part 10) and a sheet slides up: **"Jordan's week."** (or **"your week."**), Sun–Sat across, all 24 hours down. It opens
  with the time right now in the middle (or as close as it gets near midnight), and scrolls. Each event is a block at its real time in its Busy /
  Free / Team colours; overlapping ones sit side by side. The same **>───** line crosses today at this minute.
- **Tap a block** for its full name, day and exact times in a card at the bottom (names are cut short in the narrow columns).
- **Where:** `src/components/roommate/WeekGrid.tsx` (the grid), `src/app/week/[id].tsx` (the sheet),
  `weekStart` / `weekPlace` / `buildWeekDays` in `src/lib/calendar/schedule.ts` (the maths), `importWindow` in
  `src/lib/calendar/phoneRead.ts`.
- **Test it:** `node scripts/test-calendar-schedule.mts` and `node scripts/test-calendar-device.mts` → all PASS.

### Calendar schedules (part 9: your week on Home, editing from the week)
Profile and the calendar page were both getting long, and the preview was hidden two screens deep.
- **Home → "Your week"** (at the bottom, under Roommates): Tomorrow + Free this week, exactly as roommates see
  them on your page (`SchedulePreview`). Tap the grid for **"your week."**. Nothing shared yet → "No calendar
  yet." with a **Connect calendar** button.
- **Edit from the week:** in *your* week, tap an event → its card has a small **Edit** pill → the same edit
  sheet as before (rename, Busy / Free / Team, hide, show again, undo edits). The block changes at once and
  a toast says "Saved."; if the save fails it goes back. Roommates' weeks have no Edit pill.
- **Hidden events** stay on your own week, faded and crossed out, so you can tap → Edit → **Show it again**.
  Roommates never see them.
- **Profile** keeps only the **Calendar** row. **"your calendar."** is now just: connect, your calendars,
  Import updates, Hold to reset.
- **The small grid's colours** match the blocks: busy slots in the person's colour, free slots near-white.
- **Where:** `src/app/(tabs)/(home)/index.tsx` (`MyWeekSection`), `src/app/week/[id].tsx` (Edit pill +
  `EventSheet`), `buildWeekDays(rows, now, withHidden)` in `src/lib/calendar/schedule.ts`.
- **Known gap:** on a phone the week view shows this week only, but den. imports two weeks. To edit next
  week's events early, use the Calendar tab on a computer (part 10).

### Calendar schedules (part 10: the Calendar tab on a computer)
A computer has room for a whole week, so there it gets its own tab next to List instead of a pop-up.
- **What it shows:** one person's week at a time. It opens on yours; click a face for theirs. The arrows switch
  between this week and next week (den. doesn't import further ahead than that).
- **All 24 hours, scrolling:** every time you come to the tab, the time right now is in the middle (or as close as it
  gets near midnight). Opening a plan and closing it again leaves your scrolling alone.
- **From a roommate's page:** click their week and you land here, on them (`/week?person=<id>`).
- **It fits itself to the window:** about 14 hours show at once, and they stretch in a tall window. In a small one the columns turn into
  the phone's version (one letter per day, one-line names).
- **Click an event** for a small card beside it: **Edit** on your own, **Open plan** on plans you're invited to.
  Escape, or a click on empty space, closes it.
- **Shared with the phone:** the grid (`WeekTimeGrid`) and the editing (`useEventEditor`) in
  `src/components/calendar/` are used by the phone's week too, so a change there changes both.
- **Where:** `src/components/board/BoardCalendar.tsx` (the page), `useSuiteWeeks.ts` next to it (loads
  everyone's events, so switching is instant), its words in `src/lib/calendarCopy.ts` (`boardCalendarCopy`).

---

### Plans (part 1: where they're saved)
"Invite to a plan" needs somewhere to keep plans and answers (`supabase/migrations/0029_plans.sql`).
Part 2 puts them on Home.
- **`plans` and `plan_people`:** one row per plan (name, time, host), and one row per person in it with their
  answer: in, no, or empty.
- **Only invited people can see a plan.** Everyone else in the suite can only find out that someone is busy, from when
  to when. Never the name or the guest list.
- **The app can't change plans directly.** It asks one of four functions (`create_plan`, `update_plan`,
  `answer_plan`, `cancel_plan`), and each checks who's asking. Only the host can change or cancel.
- **A new time clears everyone's answer.** Your answer also says which time you were looking at, so you can't end up
  "in" for a time you never saw.
- **Leaving the suite** deletes the plans you host and takes you off the others. `plan_changes` is a "something
  changed" stamp that tells open apps to fetch again.
- **Test it:** run `0029`, then `rls_check.sql` (554–626 PASS).

### Plans (part 2: tickets on Home)
Every plan you're in is a ticket on Home, between your status card and Roommates. No plans, no section.
- **The stub's colour is your answer:** coral = waiting for you, black = you're in, grey = you're out. On the faces, a
  green check = in, faded = can't make it, plain = hasn't answered.
- **Answering shows at once** and saves in the background. Your answer is laid *over* the plan from the database, so if
  the save fails it's just lifted off again, with "Couldn't reach den. Try again."
- **If the host changes the time just as you answer,** the database says no. The ticket turns coral again with the new time.
- **Live:** the database only says "some plan changed", and the app fetches your plans again. A finished plan
  leaves by itself, because the app checks the clock every minute.
- **Tap a ticket** for everyone's answer. The host sees "Cancel plan" (tap twice) and "Change it", everyone else can change their answer.
- **Where:** `src/state/Plans.tsx` (shared memory), `src/lib/plans/` (database, times), `src/lib/planCopy.ts` (words),
  `src/components/plans/` (ticket, section), `src/app/plan/[id].tsx` (the sheet).
- **Test it:** `node scripts/test-plans.mts`.

### Plans (part 3: making one)
Open it from the + menu ("New plan"), from a roommate's page ("Invite to a plan", they're picked already), or from your
own plan's sheet ("Change it"). It's one sheet with two steps.
- **Step 1, what and who:** a name (or tap an idea) and faces. The button says what's missing. What you typed is kept by
  the screen, not by the step, so going back loses nothing. From a roommate's page there's also "or add Jordan to Movie
  night" if you're hosting something they aren't in.
- **Step 2, when:** one day, one column per person. Tap a spot to put the plan there, drag it to move it, pull its bottom
  edge for the length. Any time of day, on half hours, never in the past, never past midnight.
- **Who's busy** comes from everyone's calendar plus their plans. For a plan you're not in, you only see "Busy". Striped =
  no calendar, or it couldn't be loaded: den. never calls those people free. A clash is only a heads-up.
- **Sending waits for the server.** If it fails, the sheet stays open and says why. Moving a plan clears everyone's
  answer, so the sheet warns you first.
- **Where:** `src/lib/plans/pick.ts` (the rules), `src/app/plan/new.tsx` (the screen), `src/components/plans/`:
  `WhatStep`, `WhenStep`, `DayCalendar` (the calendar and its dragging), `usePeopleCalendars` (loading).
- **Test it:** `node scripts/test-plans.mts`.

### Plans (part 4: in everyone's schedule)
Once someone says "I'm in", the plan takes up their time everywhere den. shows it: Tomorrow, Free this week and the
detailed week, on their page and in your own week on Home.
- **Invited:** you see its name with a black **Plan** tag. **Not invited:** just "Busy", in that person's colour.
- **Only a yes counts.** Not answered, or "can't make it", leaves their time alone.
- **No calendar shared?** Tomorrow shows only the plan, and "No calendar yet." takes the place of the free grid. den.
  doesn't know the rest of their time, so it never calls it free.
- **In the detailed week** you can tap a plan for its times, but there's no Edit pill: change it from its ticket on Home.
- **Where:** `src/lib/plans/slots.ts` (whose time is taken), then `src/lib/calendar/schedule.ts`, which treats a plan like
  any other event.
- **Test it:** `node scripts/test-calendar-schedule.mts`.

### Plans (part 5: pings)
"Dinner tonight?" / "Eric's asking. 7:00 pm. You in?" lands on your phone, even if whoever asked has closed den.
- **The database writes the notes.** When someone is asked, a plan moves, a guest answers, or the host cancels, a trigger
  (code the database runs by itself) adds a row to `plan_pings`: "tell this person". The app never sends a ping.
- **A short wait merges changes of mind.** Moves and answers wait 10 seconds, so in → out → in is one ping. Asking and
  cancelling go at once. If you cancel before the ask went out, nobody hears a thing.
- **`send-pings` empties the pile** every 5 seconds, the same helper that sends status pings. Taking a row deletes it, so
  nothing is sent twice. Old news is skipped: you were taken off the plan, it's over, or you already answered.
- **Asleep or in quiet hours?** It still arrives, silently. Muting someone, or Settings → Notifications → **Plans**, stops it.
- **Tapping one opens the plan.** If den. hasn't heard of it yet, it asks the database first. Gone: "That plan's gone."
- **Where:** `supabase/migrations/0030_plan_pings.sql` (the pile), `supabase/functions/send-pings/planPings.ts` (the words),
  `src/components/PingTapOpener.tsx` (the tap).
- **Test it:** `node supabase/tests/plan_pings_check.mjs`. In a development build, Settings → developer → "…about a plan".

### The release version (the APK people download)
- **The saved login is locked.** `src/lib/encryptedStorage.ts` scrambles it before saving. The key sits in Android's
  Keystore, a separate safe, so copying den.'s files gets you nothing readable. The website still uses
  localStorage: a browser has nowhere safe to put a key.
- **If the key is ever lost, you're just signed out.** An old, unscrambled login gets scrambled the first time den. opens.
- **Android doesn't copy den. to Google Drive** (`allowBackup: false` in `app.json`).
- **Three kinds of build** (`eas.json`): development and preview use `den-dev`, production uses the real database, comes
  out as an APK, and numbers itself.
- **The database backs itself up every Sunday** to this computer: Windows checks once a day whether there's been a
  backup since Sunday (`scripts/backup-den.ps1`, switched on by `scripts/schedule-backup.ps1`). *Test it all:*
  `node scripts/test-encrypted-storage.mts` and `node scripts/test-app-config.mts`. Steps: `docs/android-release.md`.

## 13. The Map tab

The plan (ROADMAP.md, "Features for later") has six steps. **Done: steps 1–5**: a real map in the
browser with you and your real suitemates. Switch sharing on and your spot goes to the database, and
your suitemates' pins move live. The suite's owner pins the real home spot. Phones: step 6.

**The pieces**
- `src/data/mockMap.ts`: the shapes the Map uses, and `START_VIEW` (where the map starts if there's
  no home spot and nobody's sharing).
  Positions are `[longitude, latitude]`, MapLibre's order (the opposite of how people say it).
- `src/lib/mapCopy.ts`: the rules. Under 5 min old = **live** (pulsing ring). Over 24 h = **idle**
  (faded pin, hollow grey ring on the avatar). Not sharing = **off**: no pin at all, just a faded avatar in the row (decided 2026-12-08: parked grey pins looked like random bubbles).
  Also "12m ago", and the card's line ("at home · 1 min ago": within 100 m of home counts as home).
- `src/components/map/DenMap.web.tsx`: the map in the browser. **MapLibre** draws the streets using our
  "den. muted" style (`den-map-style.json`, made with `design/map-style/make_den_style.py`). The street
  tiles come free from **OpenFreeMap** (no account, no key).
- `src/components/map/DenMap.tsx`: what phones get for now, a "coming soon" card. The phone map needs
  native code, so it waits for the development build (step 6). Expo picks `.web.tsx` in the browser
  and the plain `.tsx` file everywhere else, so the Map screen doesn't care which one it gets.
- `MapPin.tsx` (pins + the black home pin), `MapAvatarRow.tsx` (the floating row), `MapPersonCard.tsx`,
  `MapHomeCard.tsx` (the home card / "no home spot yet" prompt), `MapHomePicker.tsx` (the picker).

**How the pins get onto the map:** MapLibre has "markers", small HTML boxes that stay stuck to a spot
as you drag and zoom. We make one empty box per person and let React draw our own pin into it
(`createPortal`). So pins are normal React Native views, with Reanimated animations like the rest of den.

**Flying:** tapping an avatar or pin sets `flyTo`, and the map glides there (800 ms: longer than our
usual 150–300 ms, because the map moves a long way). `padding` keeps the target out from under the
title, card and island.

**Your own location (step 2): `src/state/MyLocation.tsx`**
- It sits at the top of the app (`src/app/_layout.tsx`), not in the Map screen, so it keeps following
  you on any tab, the way the plan says ("while den. is open").
- **Off by default.** You choose Precise, Approximate or Off in Settings → Location sharing
  (`src/app/location-sharing.tsx`). Your own card on the Map has a button that opens that page.
- **Your choice and the permission are separate.** The phone or browser can forget the permission; your choice
  stays. If it was forgotten, den. asks once when you open the Map, then carries on. Said no? The Map card
  and the page say why (`locationProblemLine` in `mapCopy.ts`).
- **Approximate** rounds to 2 decimal places (about 1 km). The database rounds again (`0031_approx_locations.sql`),
  and the Map draws a wide circle under the pin (`src/lib/roughCircles.ts`).
- While it's on and den. is in front, `followMe` (`src/lib/followMe.ts`) calls back as you move. Browsers get their
  own version (`followMe.web.ts`), because the library's web version never finds you in Safari. If a browser can't
  find you within 20 seconds, the "can't find you" card shows, and it keeps trying.
  When den. (or the browser tab) goes to the background, `AppState` notices and we stop following.
- Precise spots are rounded to 4 decimal places (about 10 m) straight away, so a more exact one never travels further.
- Turning it off forgets your spot at once. The choice itself is remembered on the device
  (`deviceCache.ts`, tagged with your account), so it's the same next time you open den.
- The first time it finds you after you switch on, the map flies to your pin.
- Browsers only allow location on `https://` pages or `localhost`. So testing on your computer works;
  opening the dev server from your phone's browser (`http://192.168…`) won't let it ask.

**The database side (step 3): `supabase/migrations/0010_locations.sql`**
- One row per person in `locations`: `lat`, `lng`, `updated_at`. Each save overwrites it: no history.
- A trigger rounds every spot to 4 decimal places on the server too, so even a tampered app can't store
  a more exact one. It also sets `updated_at` from the server's clock ("12m ago" can't be faked).
- Only you can write your row, and only while you're in a suite. You and your current suitemates can read it.
- **Pause = wipe, not delete.** Turning sharing off will set `lat`/`lng` to empty. Realtime can't check who
  may hear about a *deleted* row, so a delete would go to every suite; an update only reaches your suitemates,
  and their maps can show "not sharing" live.
- Leaving or being removed deletes your row (a trigger on `suite_members`).
- Tests 110–133 in `rls_check.sql` try to break all of this.

**The suite's home spot (step 5): `supabase/migrations/0011_suite_home.sql`**
- Two columns on the suite's own row: `home_lat`, `home_lng`. Both empty = not set yet.
- Only the **owner** sets it, through `set_suite_home(lat, lng)`. The app can't write the columns directly.
  It's rounded to ~10 m. A spot that's half missing or not on Earth stops with `bad_spot`.
- Every member can read it (it's part of the suite row they can already read), and a change arrives live.
- Tests 134–145 in `rls_check.sql` try to break this.

**Pinning the home spot (step 5b)**
- The spot comes with the suite (`src/lib/suite.ts`: `MySuite.home`, `[lng, lat]` or null), so it loads,
  caches and updates live exactly like the suite's name and code. The home pin's label is the suite's name.
- **No spot yet:** no home pin, and no home button in the avatar row. The card line says "on the map · 2 min ago" instead of "at home / out and about".
  The owner sees a "no home spot yet. [Set it]" card.
- **The picker** (owner: "Set it", or tap the home pin → "Move"): the avatar row and cards step aside,
  a home mark sits still in the middle, and you **drag the map under it**. The mark is drawn in the middle
  of the same `padding` space the map uses, which is exactly what MapLibre calls the map's centre. The
  map reports its centre each time it stops moving (`onCenterChange`), and "Set here" saves that spot
  (`setHome` in `Suite.tsx` → `set_suite_home`). Roommates' maps move the pin live.
- **Jump to me** (`src/lib/findMeOnce.ts`): asks where you are once and flies there. It doesn't turn
  sharing on and sends nothing to the server. Already sharing? It just uses your current spot.

**Sharing for real (step 4)**
- **Sending** (`MyLocation.tsx` → `saveMySpot` in `src/lib/locations.ts`): only while sharing is on, den. is in
  front, and you're in a suite. When you move, at most once every **15 s** (the newest spot waits for the
  15 s to be up). Standing still sends nothing new, so every **2 min** it re-sends "still here", which keeps
  your pin live for others. Your own pin always counts as live while sharing: den. is following you.
- **The device in front decides** (decided 2026-12-08): the switch is remembered per device, but your spot
  on the server is per account. So when den. opens on a device where the switch is off, it wipes any spot
  your account left behind (from another browser, or hours ago). That keeps "roommates can't see you"
  true. `wipeMySpot` only touches a row that still has a spot, so roommates don't get empty live updates.
- **Pausing** (`wipeMySpot`): empties your spot on the server. If that fails (offline), it retries every 30 s,
  and the "still need to wipe" flag is saved on the device (`den.mapWipePending`), so it finishes even if
  you close den. first. Permission taken away in settings wipes it too.
- **Roommates** (`src/state/RoommateSpots.tsx`): loads everyone's spot when your suite loads, then each
  new / changed `locations` row arrives live (`realtime.ts` listens for INSERT and UPDATE; `LiveUpdates.tsx`
  passes it on). A paused person's row arrives with no spot, so their pin disappears (they stay, faded, in the avatar row).
  Spots are never saved on the device, on purpose.
- **Who's on the map:** you, then the suite's member list (same as Home). Someone who leaves drops off
  because the member list updates live; their spot was deleted by the database anyway.
- **No status right now** (never set one, or it ran out): no colour, so a plain outline and no pill.

**Why maplibre-gl v5 and not v6:** v6 loads a separate helper file (its "worker") from next to itself,
which Expo's bundler doesn't keep. v5 has the worker built in.


**On Android (step 6): the development build**
- The phone map uses `@maplibre/maplibre-react-native`, which has its own **native** (Android) code.
  Expo Go can't load new native code, so den. gets its own "Expo Go": a **development build**, a real
  app called den. (`ca.ericzhong.den`) with that code baked in. It still connects to `npx expo start`.
- **Rebuild only when** you add a library with native code, change `app.json`, or upgrade Expo.
  Changes to `.ts` / `.tsx` files just reload, same as before.
- `eas.json` → profile `development`: built in Expo's cloud (EAS), `developmentClient: true`
  (it opens the dev-server picker), `distribution: internal` + `apk` (an installable file, not for the Play Store).
- `app.json` plugins: `@maplibre/maplibre-react-native`, and `expo-location` with background location
  and the foreground service **off** (den. only uses location while it's open). The sentence there is
  shown by iOS later; Android uses its own standard pop-up.
- **Why `plugins/withGradleProjectName.js`:** Android's build tool (Gradle) borrows the app's name as its
  project name, and it refuses names ending in a period ("den."). This tiny plugin gives Gradle `den`
  instead. The name under the app icon is a separate setting and stays "den.".
- `expo-system-ui` is there so `"userInterfaceStyle": "light"` also works on Android (stays light in dark mode).
- **The phone map (step 6c): `src/components/map/DenMap.tsx`.** Same job as `DenMap.web.tsx`, different
  engine: `Map` (with `mapStyle` = our den. muted style), `Camera` (fit everyone at the start, `flyTo` on a
  tap), and one `Marker` per pin holding the same `MapPin` / `HomePin` views as the browser. Each pin sits in
  a wider box so its "12m ago" tag isn't cut off; `anchor` + `offset` put the middle of the pin on the spot.
  Every camera move passes `padding`, so the picker's "middle" matches the browser. Expo picks
  `DenMap.web.tsx` in the browser and `DenMap.tsx` on the phone, so the screen code didn't change.
- How den. reaches real users (Play Store, APK link, over-the-air updates) is **not decided yet**.
  Nothing in step 6 locks that in.
