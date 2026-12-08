# den. × Supabase — backend plan

Supabase project: `den-dev`. Plan approved 2026-12-03.

## Progress
| step | what | status |
|---|---|---|
| 0 | Dashboard tour, `.env.local`, email sign-in on | ✅ done |
| 1 | Database file (`supabase/migrations/0001_init.sql`, `0002_lock_rls_auto_enable.sql`) | ✅ done |
| 2 | Prove the RLS rules work in the SQL Editor | ✅ done |
| 3 | Connect the app (`src/lib/supabase.ts`) | ✅ done |
| 4 | Sign in with email code | ✅ done |
| 4b | Custom SMTP (Resend, `den.ericzhong.ca`) | ✅ done |
| 5 | Save the profile | ✅ done |
| 6a | Routing on open + sign-out | ✅ done |
| 6b | Create / join a suite (real codes) | ✅ built, needs your real test |
| 7 | Real Home screen | ✅ done |
| 7b | Leave suite (Settings) | ✅ done |
| 7c | Dev "Pretend I'm offline" switch (error testing) | ✅ done |
| 8 | Real status changes (optimistic save, rollback + toast, server time) | ✅ done 2026-12-05 |
| 8b | Expired-status look + "still studying?" card (keep going for…) + Custom time picker | ✅ done 2026-12-05 |
| 9 | Real shopping list (+ `0003_hide_list_items.sql`) | ✅ built, needs your test |
| 10 | Live updates (Realtime) (+ `0004_realtime.sql`) | ✅ built, needs your test |
| 11 | Security batch 1 (`docs/security-review.md`): `0005_security_batch_1.sql`; private live channel (`0006_realtime_private_channel.sql`) + public channels off | ✅ done 2026-12-06 |
| 12 | Security batch 2: owner removes members, owner makes a new invite code, 10 wrong codes/hour (`0007_security_batch_2.sql`) | ✅ done 2026-12-06 (database + join screen) |
| 12b | Owner buttons: **Remove** on the roommate screen, **New code** on the Invite screen, "you were removed" notice (+ `0008_removed_notice.sql`) | ✅ built, needs your test |
| 12c | Live joins and leaves: others' Home updates without refreshing (+ `0009_live_joins_and_leaves.sql`) | ✅ built, needs your test |
| Map 3 | `locations` table for the Map (+ `0010_locations.sql`, `rls_check.sql` tests 110–133) | ✅ built, needs your run |
| Map 4 | Real spots: send mine (15 s / 2 min), pause wipes, suitemates' pins live (`src/lib/locations.ts`, `src/state/RoommateSpots.tsx`) | ✅ built, needs your test |
| Map 5a | Suite home spot in the database: `suites.home_lat/home_lng`, owner-only `set_suite_home()` (+ `0011_suite_home.sql`, `rls_check.sql` tests 134–145) | ✅ done 2026-12-08 |
| Map 5b | Owner picks the home spot on the map (drag-under-a-pin + "jump to me"); app reads it instead of the fake one (`MapHomePicker.tsx`, `MapHomeCard.tsx`, `findMeOnce.ts`); non-sharers off the map; device in front wipes stale spots | ✅ done 2026-12-08 |
| Profile 1 | Settings → Profile ("you."): name + 7 colours, optimistic auto-save, live for roommates (+ `0012_live_profiles.sql`, `rls_check.sql` tests 146–157) | ✅ built, needs your run |

## Where we stopped (2026-12-06, later)
- **Step 12b is built** (details under Step 12b below), not committed. Needs you to run
  `0008_removed_notice.sql`, re-run `rls_check.sql` (tests 90–99 are new), then the two/three-account test.
  ⚠️ Run `0008` before opening the updated app: it asks Realtime for `suite_removals` changes.
- **Step 12c is built** too, same commit: joining or leaving now updates everyone's Home live.
  `0009_live_joins_and_leaves.sql` adds `suites.members_changed_at`, a trigger on `suite_members`
  (insert/delete) that stamps it, and `suites` to the Realtime publication. The app listens for
  UPDATE on its own suite's row → `refreshMembers()` + `recheckSuite()` (so a new code arrives live too).
  Run `0009` after `0008`, then `rls_check.sql` (tests 100–109 are new).
  ⚠️ Run `0009` before opening the updated app: it asks Realtime for `suites` changes.

### Earlier (2026-12-06)
- **Security batches 1 and 2 are done, tested and committed** (`6b7f210`, `5500e80`, `6866768`).
  `0007_security_batch_2.sql` is run and every `rls_check.sql` line says PASS.
- **Next: Step 12b, the owner buttons.** The database side already exists (`remove_member(person)`,
  `reset_suite_code()`, owner only). What's missing is the app: `removeMember()` / `resetSuiteCode()`
  in `src/lib/suite.ts`, a **Remove from suite** action on the roommate screen
  (`src/app/(tabs)/(home)/roommate/[id].tsx`, only shown to the owner, not on your own page), and a
  **New code** button on the Invite screen (owner only). Friendly words for the new error words
  (`not_owner`, `not_in_suite`, `use_leave`) go in `src/lib/suiteCopy.ts`. Also decide what a removed
  person sees (today their app just finds "no suite" on the next fetch and goes to Find your suite).
- **CAPTCHA moved to "before public release"** (see the list in `docs/security-review.md`).
- **Open, not reproduced:** one `[den] live: CHANNEL_ERROR … socket closed: 1001` on startup, in an
  incognito browser window after a reload. It recovered by itself. A browser repro with a valid and
  with an expired saved login showed the first join already waits for the fresh token, so no code was
  changed. If it comes back, copy the full `[den] live:` and `[den] auth:` lines from the console.

### Earlier (2026-12-05)
- **Step 10 (live updates) is built** (details under Step 10 below). It needs you to run
  `0004_realtime.sql` and do the two-browser test. Step 9's real test can be done at the same time.
- **Steps 8 and 8b are done, tested and committed** (`1425b8d`, `395c870`, `a99c3bc` for "Until I change").
  Nothing in Supabase changed for 8b.
- **Step 9 (real shopping list) is built**, and needs you to run `0003_hide_list_items.sql`, re-run
  `rls_check.sql`, and test it. Then Step 10 (live updates).
- 8b ended up with: the ran-out card (`src/components/home/RanOutContent.tsx`), the fade + height glide
  (`MyStatusCard.tsx`, `src/components/AutoHeight.tsx`), `extendMyStatus()` in `src/state/MyStatus.tsx`,
  a `useMyProfile()` hook (List / invite / onboarding use it instead of `useMyStatus()`), and a shared
  time picker `src/components/TimeStepper.tsx` (− / + and typeable [h] : [mm] [am/pm] boxes, read by
  `src/lib/typedTime.ts`) used by the ran-out card and by Custom on the Change status sheet.
- Web gotchas found along the way: `PressableScale` styles its *inside*, so `flex: 1` on it doesn't stretch
  it (wrap it in a View); react-native-web ignores `submitBehavior` on TextInput and only reads `blurOnSubmit`.

## Context
Right now everything in den. is fake: `src/data/mock.ts` holds the suite, roommates and list, and three
"state" files (`src/state/MyStatus.tsx`, `Suite.tsx`, `ShoppingList.tsx`) keep changes in memory only.
Close the app and it's all gone, and your roommates never see your status. We're connecting the
`den-dev` Supabase project so data is real, shared, and **only visible to the people in your suite**.
The good news: the screens were built so they only talk to those state files. Most of the work happens
inside those files, and the screens barely change.

---

## 1. What Supabase is (beginner version)
- **A database in the cloud.** It's Postgres, a very common database. Think of it as a set of
  spreadsheets (called *tables*) living on a server instead of on your phone.
- **Sign-in built in ("Auth").** It handles accounts (email, Google). Each person gets a
  permanent ID (a long random string called a UUID), and the database always knows *who* is asking.
- **An automatic API.** The app doesn't need its own server. It talks straight to the database
  using the `supabase-js` library: "give me my suite's list items", "set my status to sleeping".
- **Live updates ("Realtime").** The app can subscribe to changes, so when Jordan goes to sleep,
  your Home screen updates without refreshing.
- **The catch:** since the app talks *straight* to the database, the database itself has to be the
  bouncer. That's what Row Level Security (section 3) is for.

---

## 2. The tables

Everything uses UUIDs for IDs. "auth.users" is Supabase's own hidden table of accounts; our tables
point at it.

### `profiles`: one row per person
| column | type | what it's for |
|---|---|---|
| `id` | uuid, primary key, references `auth.users` | Same ID as the person's login. One profile per account. |
| `name` | text, 1–30 characters | Shown on Home, the list ("added by"), invites. |
| `color` | text, must be one of the avatar colour keys (butter, lavender, mint, pink, grey…) | Avatar colour picked in onboarding. |
| `created_at` | timestamp, set automatically | Bookkeeping. |

### `suites`: one row per suite
| column | type | what it's for |
|---|---|---|
| `id` | uuid, primary key | The suite's internal ID. |
| `name` | text, 1–40 characters | "Suite 4B". |
| `code` | text, 6 characters, **unique** | The invite code (e.g. `K7Q2MX`). Made by the database, not the app, so it can't clash. Uses letters/numbers that don't look alike (no 0/O, 1/I). |
| `created_by` | uuid → profiles, **optional**, `on delete set null` | Who started it (history only). If that account is deleted this becomes empty, and the suite carries on. Ownership lives in `suite_members.role`, not here. |
| `created_at` | timestamp | Bookkeeping. |

### `suite_members`: who belongs to which suite
| column | type | what it's for |
|---|---|---|
| `suite_id` | uuid → suites | Which suite. |
| `user_id` | uuid → profiles, **unique** | Which person. Unique = **one suite per person** (see decision below). |
| `role` | text, `'owner'` or `'member'`, default `'member'` | Who runs the suite. `create_suite` makes the creator `owner`. Nobody can change roles from the app (no UPDATE grant). Only the `owner` can remove someone (`remove_member`) or make a new invite code (`reset_suite_code`), since `0007`. |
| `joined_at` | timestamp | Order people on Home, and decides who inherits ownership. |
| primary key | (`suite_id`, `user_id`) | Can't join the same suite twice. |
| extra rule | at most one `owner` per suite (a "partial unique index") | The database itself refuses a second owner. |

**Passing ownership on (change 2).** A database *trigger* (code that runs automatically when a row
changes) runs whenever a `suite_members` row is deleted. That happens when someone leaves *and* when
their account is deleted, because the delete cascades down from `auth.users` → `profiles` → `suite_members`.
If the departing person was the owner, the trigger promotes the remaining member with the earliest `joined_at`
(ties broken by ID, so it's always predictable). If **nobody is left**, the suite and its list are deleted
so an empty suite with a working invite code doesn't hang around. Separately, `suites.created_by` is
set to empty by `on delete set null`, so nothing breaks.

This "joining table" is the heart of the security rules: *"are you and this row in the same suite?"*
is always answered by looking here.

### `statuses`: each person's current status (one row per person, overwritten on change)
| column | type | what it's for |
|---|---|---|
| `user_id` | uuid, primary key → profiles | Whose status. Primary key = only one current status each. |
| `status` | text, must be one of `home, sleeping, studying, guests, out, hang` | Matches `StatusKey` in `src/theme.ts`. The database refuses anything else. |
| `ends_at` | timestamp, optional | "until 11:00 pm". We store the real time and let the app write the friendly words (`noteFor` in `src/lib/statusCopy.ts` already does this). Empty = no end time. |
| `note` | text, optional, max 60 characters | Free text like "2 friends over". |
| `updated_at` | timestamp | "since 8:40 pm", and lets Realtime/refresh know what's newest. |

What `ends_at` gets set to: 30 min / 1 hour → now + that; **Tonight → 9:00 am the next morning**;
Custom → empty for now (until there's a time picker).

**Expired statuses (change 3).** Nothing is deleted. The app compares `ends_at` with the clock
when drawing the screen. A status counts as **expired** when `ends_at` has passed, **or** when
there's no `ends_at` and `updated_at` is more than 12 hours old (so "custom" can't stay "current" forever).
**Changed 2026-12-05 (user's decision):** a status with no `ends_at` is now "Until I change" and **never**
expires. Roommates see how old it is ("since yesterday", "since Tuesday"); after 24 hours only *my own*
card asks "still home?" (ran-out style). Custom now always saves a real time, so nothing else writes a null.
A small `useNow()` hook re-draws Home once a minute, so things expire without you refreshing.
Proposed look on Home (matches the design rules: colour only where it means something):
- **Roommate row:** the pill switches to the neutral "Out" greys (`#ECEDEF` / `#50535B`) with a
  *hollow* dot outlined in the old status colour. Name stays black, note line goes muted.
- **Copy:** "was studying · ended 11:00 pm", or for the 12-hour case "last seen studying · 14h ago".
- **Order:** expired people sort below everyone with a current status, and don't count in the
  "who's home" banner (`VibeBanner`).
- **My own card:** "your status ran out. still studying?" with two pills: **still** (one tap, same
  status, fresh time) and **change** (opens the status screen). The centre island button shows a hollow dot.
- **Motion:** fade from colour to grey over ~250 ms with eased timing (no bounce, which is reserved for
  *setting* a status).

Why not put status inside `profiles`? Status changes many times a day, profile almost never. Keeping
them apart makes the live-update subscription tidy (we listen to `statuses` only).

### `shopping_items`: the shared list
| column | type | what it's for |
|---|---|---|
| `id` | uuid, primary key | Item ID. |
| `suite_id` | uuid → suites | Which suite's list. **Every item belongs to exactly one suite.** |
| `name` | text, 1–80 characters | "Dish soap". |
| `added_by` | uuid → profiles, defaults to whoever is signed in | "added by Sam". |
| `done` | boolean, default false | Need vs Got it. |
| `done_at` | timestamp, optional | Sorting the Got-it section (newest on top). |
| `created_at` | timestamp | Sorting the Need section (newest on top). |

Not in this round: schedules / week grid and plans. They stay as fake data and get their own tables later.

**Deleting:** if a suite is deleted, its members and list items go with it ("on delete cascade").
If an account is deleted, its profile, status and membership go too.

---

## 3. Row Level Security (RLS), the bouncer

**The idea:** RLS is a rule attached to each table that the database checks on *every single row*,
for *every request*. If the rule says no, that row simply doesn't exist as far as that person
is concerned. It doesn't matter what the app code asks for, or whether someone pulls the key out of the app
and writes their own requests. The database itself is enforcing it.

You turned on "RLS on new tables" ✅. With RLS on and **no rules**, nobody can read anything. So we
start from "locked" and open exactly the doors we need.

**Two layers, because you turned off automatic API access** (also good):
1. **GRANT**: "is this kind of user allowed to touch this table *at all*?" We grant only to the
   `authenticated` role (signed-in users). We grant **nothing** to `anon` (not signed in), so a
   stranger with the app key can't even try.
2. **RLS policy**: "...and *which rows*?" That's the suite rules below.

Both must say yes. If we forget a GRANT, you get a "permission denied" error (safe, just annoying).
If we forget a policy, you get no rows (also safe).

### A helper the rules share
`private.my_suite_id()` returns the suite ID of whoever is asking (or nothing).
It lives in a `private` schema the API can't see, and runs with elevated rights (`security definer`)
only so it can read `suite_members` without the rule checking itself in a loop. It can only ever answer
about *you* (it uses `auth.uid()`, the signed-in person's ID, which can't be faked from the app).

### The exact rules
| table | read (SELECT) | add (INSERT) | change (UPDATE) | delete |
|---|---|---|---|---|
| `profiles` | me, **or** anyone in my suite | only my own row (`id = auth.uid()`) | only my own row; only `name`, `color` | nobody |
| `suites` | only the suite I'm in | nobody directly (via `create_suite`) | only `name`, only if I'm a member | nobody (for now) |
| `suite_members` | rows of my suite | nobody directly (via `create_suite` / `join_suite`) | nobody | only my own row (= leave suite); the owner removes others only through `remove_member` |
| `statuses` | mine, or anyone in my suite | only my own row | only my own row; `status`, `ends_at`, `note` | nobody |
| `shopping_items` | items whose `suite_id` is my suite | only into my suite, and `added_by` must be me | items in my suite; only `name`, `done`, `done_at` | items in my suite |

"Only these columns" is done with a column-level GRANT, e.g. `grant update (name, done, done_at) on shopping_items to authenticated`.
That stops sneaky stuff like moving an item into another suite or claiming someone else added it.

### Why joining/creating a suite goes through two special functions
Problem: to join by code you'd need to look up a suite you *can't see yet* (you're not a member).
And if we let people insert into `suite_members` directly, someone could insert themselves into
*any* suite ID. So instead we write two small database functions the app calls by name:
- **`create_suite(name)`**: makes the suite, generates a unique code, adds you as a member, returns
  the suite. All in one step, so you can't end up with a half-made suite.
- **`join_suite(code)`**: finds the suite with that exact code and adds you. A wrong code gives back
  no suite (and is counted: 10 wrong codes per account per hour, then `too_many_tries`; since `0007`),
  so it can't be used to browse other suites. Refuses if you're already
  in a suite or the suite is full (cap of 8 people).

These are the only ways into `suite_members`, which is why that table has no INSERT rule.

**One honest limit:** anyone who learns your invite code can join. That's how invite codes work.
6 characters from 32 symbols is ~1.07 billion combinations. Since `0007`, the owner can make a new code
(the old one stops working at once), removing someone changes the code automatically, and wrong guesses
are limited to 10 per account per hour. Codes don't expire.

---

## 4. The keys: which goes in the app, which never leaves the dashboard
Dashboard → **Project Settings → API Keys** (Supabase renamed these in 2025; I'll confirm the
exact menu names against the docs with you when we get there).

| What | Looks like | Where it goes |
|---|---|---|
| **Project URL** | `https://xxxx.supabase.co` | ✅ In the app. |
| **Publishable key** (older projects call it the **`anon` key**) | `sb_publishable_…` | ✅ In the app. It's *meant* to be public: anyone can dig it out of an installed app. It only lets people knock on the door. RLS decides what they get, which is why section 3 matters so much. |
| **Secret key** (older name: **`service_role` key**) | `sb_secret_…` | ❌ **Never.** Not in the app, not in git, not in a chat message (including to me), not in a screenshot. It **skips RLS entirely**, so it's a master key to every suite. |
| **Database password** (set when you made the project) | | ❌ Never. Same deal. |

Where they live in the repo: a file called **`.env.local`** at the project root:
```
EXPO_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
EXPO_PUBLIC_SUPABASE_KEY=sb_publishable_...
```
Your `.gitignore` already ignores `.env*.local` (checked), so it won't be committed. The
`EXPO_PUBLIC_` prefix tells Expo "bake this into the app", so **only ever put the publishable key
behind that prefix**. If a secret key ever leaks: rotate it in the dashboard immediately.

---

## 5. The steps, in order (one small thing each, test, commit, then the next)

**Step 0 — Dashboard tour (no code). ✅ Done.** Find the URL + publishable key, paste them into `.env.local`
yourself. Turn on Email sign-in under Authentication → Sign In / Providers. (Google sign-in on Android
needs extra Google Cloud setup, so it comes later as its own step.)

**Email limits while testing (change 4, from the Supabase docs as of today).** With the built-in
email sender:
- **2 auth emails per hour for the whole project** (Supabase says this "can change without notice").
- **Only addresses on your Supabase team get mail.** Anyone else gets the error "Email address not
  authorized". For a second test account, invite your second email address to your organization under
  **Organization settings → Team**.
- **60 seconds** minimum between codes for the same address.
- It's best-effort, meant for testing, and has no delivery guarantee.
→ So: test sign-in sparingly (stay signed in rather than signing out over and over), and **before any
real roommate signs up we must set up custom SMTP** (e.g. Resend or Postmark), which starts at 30/hour
and is adjustable under **Authentication → Rate Limits**. I've added this as Step 4b.

**Step 1 — The database (SQL only). ✅ Done 2026-12-04.** (Plus `0002_lock_rls_auto_enable.sql`, which stops anyone but `postgres` running Supabase's auto-RLS helper; Security Advisor now shows only the expected `create_suite` / `join_suite` warnings.) I write `supabase/migrations/0001_init.sql` in the repo
containing: the 5 tables, constraints, the `private.my_suite_id()` helper, `create_suite` /
`join_suite`, GRANTs, and every RLS policy from section 3. You read it with me, then paste it into the
dashboard's **SQL Editor** and run it. Keeping it as a file in git means we always know exactly what
the database looks like.
*Test:* Table Editor shows 5 tables, each with "RLS enabled"; Security Advisor shows no warnings.

**Step 2 — Prove the bouncer works, before any app code. ✅ Done 2026-12-04** (every check PASS, including one you added). In the SQL Editor, pretend to be two
different users in two different suites and check each sees only their own. If this fails, we stop here.
Script: `supabase/tests/rls_check.sql` (paste, run, every line must say PASS).

**Step 3 — Connect the app. ✅ Done 2026-12-04** (connection check passed; the temporary check was removed in Step 4). Installed `@supabase/supabase-js` and
`@react-native-async-storage/async-storage` (the pair the Supabase Expo tutorial installs, checked 2026-12-04).
`src/lib/supabase.ts` makes one shared client from the `.env.local` values.
- **Session storage: AsyncStorage** (Supabase's default for Expo). On Android it's the app's private
  storage, which other apps can't read. On web it's the browser's localStorage, so it works in the
  browser view too. The docs also offer an encrypted option (`LargeSecureStore`: `expo-secure-store` +
  `aes-js` + `react-native-get-random-values`). We skipped it for now because it doesn't work on web and
  the docs warn that hand-modified crypto code is easy to get subtly wrong. Revisit before a public release.
  Switching later is easy: everyone just signs in once more.
- No `react-native-url-polyfill`: Expo already installs `URL` itself (`expo/src/winter`).
- `AppState` listener: start/stop the token auto-refresh when the app is opened/backgrounded
  (phone only), as the `supabase-js` docs comment recommends.
- Temporary `checkSupabaseConnection()` (called from `src/app/_layout.tsx` in dev). Removed in Step 4.
*Test:* app runs exactly as before. Console shows `[den] Supabase connected ✅`. (Checked from the terminal:
signed-out requests get `permission denied` on all 5 tables and on `join_suite`.)

**Step 4 — Sign in with email. ✅ Done 2026-12-04** (real email arrived with a 6-digit code, and it signed in). Welcome → `onboarding/email.tsx` →
`onboarding/code.tsx` → Profile (or Home, via "Sign in"). Calls live in `src/lib/auth.ts`, words in
`src/lib/authCopy.ts`, digit boxes in `src/components/onboarding/CodeBoxes.tsx`.
- Code length is a project setting ("Email OTP Length"); den-dev = 6 → `EMAIL_CODE_LENGTH`.
- Email templates "Magic link" and "Confirm signup" must contain `{{ .Token }}`, or Supabase sends a link.
  **The dashboard locks templates until custom SMTP is set up, so Step 4b has to happen before Step 4 can be tested.**
- Checked 2026-12-04 against the real server: a wrong code returns 403 `otp_expired` (same as an
  expired one). The per-person 60s limit and the hourly cap share one code,
  `over_email_send_rate_limit`; only the message ("after N seconds") tells them apart.
- Not yet: the app doesn't redirect based on "am I signed in?" (Steps 5–6), and Google sign-in.
*Test:* you get an email, enter the code, and you're signed in (a user appears under Authentication → Users).

**Step 4b — Custom SMTP. ✅ Done 2026-12-04.** Needed early: it's what unlocks editing the email templates.
- Sender: Resend, domain `den.ericzhong.ca` (a subdomain, so the main domain's email reputation stays
  separate). Only new DNS records under `den.ericzhong.ca` were added; nothing existing was changed.
- Supabase → Authentication → Emails → SMTP Settings: sender `codes@den.ericzhong.ca`, name `den.`,
  host `smtp.resend.com`, port 465, user `resend`, password = a Resend API key (lives only in Supabase,
  never in the repo).
- Supabase → Authentication → Rate Limits: emails per hour lowered to 10 (Resend free plan: 100/day).
  The 60-second per-person OTP window is unchanged, which matches the app's resend timer.
- Templates "Magic link" and "Confirm signup" come from `supabase/email-templates/` (see its README).

**Step 5 — Save the profile** (`src/app/onboarding/profile.tsx` → `updateProfile` in
`src/state/MyStatus.tsx` → `saveMyProfile` in `src/lib/profile.ts`). *Test:* row appears in `profiles` in the Table Editor.
- Save = `update` my row, then `insert` if there wasn't one. Not `upsert`: the grants allow updating
  only `name`, `color`, and an upsert's `on conflict do update` can try to set `id` too.
- After the code is accepted, `code.tsx` calls `loadProfile()`: profile found → skip the profile screen;
  none (or the check failed) → profile screen, even from "Sign in". `MyStatusProvider` also loads the
  profile once on app open if there's a saved session.
- On-device copy (`den.myProfile` in AsyncStorage, tagged with the user id) is shown first on app open,
  and `MyStatusProvider` renders nothing until it's read, so the mock name never flashes. Fixed after the
  user saw "Maya" swap to their name on refresh.
- Checked in the web view with faked Supabase replies (2026-12-04): new user (update finds nothing → insert),
  offline save (toast, name kept, retry works), returning user with a profile (straight to Home),
  "Sign in" without a profile (profile screen first).

**Step 6b — Create / join a suite** (`name-suite.tsx`, `suite.tsx`, `src/state/Suite.tsx` calls
`create_suite` / `join_suite`). Invite screens show the real code. *Test:* second account (a second
email) joins with the code.
- **Built 2026-12-04.** `createSuite` / `joinSuite` in `src/lib/suite.ts` call `supabase.rpc(...)`. A
  `raise exception 'bad_code'` comes back as HTTP 400 with `code: 'P0001'` and the word as `message`;
  we map `bad_code` / `suite_full` / `already_in_suite` / `no_profile` / `not_signed_in`, and status 0 = offline.
  Words in `suiteErrorCopy` (`src/lib/suiteCopy.ts`).
- `already_in_suite` isn't treated as a failure: the app fetches the suite you're in and takes you Home.
- After creating, Invite *replaces* Name-your-suite, and Invite's back arrow goes Home (no way back into setup).
- `suite` in `Suite.tsx` is now the real name + code (Home subtitle, both invite screens). The Invite sheet's
  member list is still the fake roommates until Step 7.
- Checked in the web view with faked replies: create → Invite with the code → "later" → Home, and stays Home
  after a refresh; Invite back arrow → Home; bad code (shake + red), full, already in one (→ Home),
  offline (join line / create toast, name kept); join → Home with the joined suite's name.

**Security Advisor: 3 warnings, all expected** (checked 2026-12-04).
- "Signed-in users can execute SECURITY DEFINER function" on `create_suite` and `join_suite`: on purpose,
  they're the only way into a suite and check everything themselves. Don't revoke.
- "Leaked password protection disabled": den. has no passwords (email codes, Google later). Harmless.
Also in Step 6 (agreed 2026-12-04):
- **Routing on app open, based on sign-in.** Signed out → Welcome. Signed in but no profile → Profile.
  Profile but no suite → Find your suite. Otherwise → Home. Until this exists, a signed-out app still
  opens on the fake Home ("Maya"). (`mock.ts` itself goes away in Step 7, so "me" starts empty, not "Maya".)
- **Clear on-device data when the session ends.** Listen with `supabase.auth.onAuthStateChange` and,
  on the signed-out event (check the exact event name in the docs first), remove `den.myProfile`
  (and anything else den. caches later). Listening, not a button handler, so it also covers expired or
  revoked sessions.

**Step 6a — built 2026-12-04** (split from 6b at your request; sign-out button added after all).
- `src/state/Session.tsx`: `onAuthStateChange` (events checked in the installed auth-js: `INITIAL_SESSION`,
  `SIGNED_IN`, `SIGNED_OUT`, `TOKEN_REFRESHED`, …). On `SIGNED_OUT`, or `INITIAL_SESSION` with no session,
  removes every `den.*` key (`clearDeviceCache()` in `src/lib/deviceCache.ts`).
- `src/lib/suite.ts`: `fetchMySuite()` = `select id, name, code from suites` (RLS returns only mine);
  cached as `den.mySuite`.
- `src/state/startRoute.ts`: the routing rule; `(tabs)/_layout.tsx` redirects with `<Redirect>`, `code.tsx`
  navigates with it after sign-in (replaces the old `returning` branch; `returning` now only changes the
  email screen's words).
- Sign out = `supabase.auth.signOut({ scope: 'local' })` (default is `global` = every device). Two taps.
- Checked in the web view with faked Supabase replies: signed out → `/onboarding` (leftover `den.` copy wiped);
  no profile → `/onboarding/profile`; no suite → `/onboarding/suite`; all set → `/`; sign out → `/onboarding`
  with `den.myProfile`, `den.mySuite` and the session gone and `logout?scope=local` called; sign in via
  code → suite screen or straight Home.
- Not covered: on **web**, refreshing the page on an onboarding address (e.g. `/onboarding/suite`) stays there
  even if that's the wrong step; only opening the app (`/`) routes. Phones always open at `/`.

**Step 7 — Real Home screen. ✅ Done 2026-12-05.** Load suite members + profiles + statuses, replacing `roommates` from
`mock.ts`. `refreshSuite()` (pull-to-refresh) does a real fetch. *Test:* both accounts appear.
- **Built 2026-12-04.** `fetchSuiteMembers()` in `src/lib/members.ts`: three plain selects at once
  (`suite_members` ordered by `joined_at` then `user_id`, `profiles`, `statuses`), joined in the app by user id.
  No suite filter: RLS only returns my suite. Cached as `den.suiteMembers`, tagged with the suite id.
  (Not PostgREST embedding: `statuses` has no foreign key to `suite_members`, and three plain queries are easier to read.)
- `Suite.tsx` now also holds `members` (null until there's something to show), `membersFailed` and
  `refreshMembers()`. Loads on every suite change: device copy, then database. Includes me; Home filters me out.
- **The roommate half of the expired design (8b) is in now**, because Home needed it: `describeStatus()` in
  `statusCopy.ts` gives current / expired / none plus the line; `useNow()` (`src/lib/useNow.ts`) re-draws once a
  minute. `StatusPill` has `expired` (Out greys, hollow dot in the old colour, 250 ms CSS-style fade).
  Expired sorts last and doesn't count in the banner or headcount. Note text, if any, replaces "until…/since…".
- **No status yet:** "no status yet" under the name, no pill, sorted between current and expired.
- **States on Home:** shimmer rows (`ShimmerRow`) only when nothing's cached and the first fetch hasn't answered;
  `SuiteNoteCard` for "just you so far." (+ Invite button → `/invite`) and for "can't reach den. right now."
  (failed with nothing cached). A failed pull-to-refresh keeps the rows and says "couldn't check. try again?"
  (`PullToRefresh`'s `onRefresh` may now return a line).
- Also moved to real members: the roommate page (expired / none → grey pill + "Say hi"; the fake schedule
  shows for no real person) and the Invite sheet's member list. `refreshSuite()` is gone from `mock.ts`;
  `roommates` stays there only for the fake list's "added by" names until Step 9.
- Checked: type check, lint, web bundle, and `describeStatus` against 7 sample times (all PASS).
  **Tested 2026-12-05, all passing:** real roommates, statuses edited in the Table Editor, "no status yet",
  expiry, loading placeholders (shimmer), and offline pull-to-refresh (via the Step 7c switch).

**Step 7b — Leave suite. ✅ Done 2026-12-05.** (Requested 2026-12-04.) A "Leave suite" row in Settings → Account, under Sign out.
Needs Step 7 first, because the warning names your roommates.
- **Same tap-twice confirmation as Sign out** (`SignOutRow` in `settings.tsx`): first tap turns the row red with a
  warning, second tap within 3 seconds leaves. Worth pulling the shared part into one small component.
- **The warning depends on the situation** (words go in `suiteCopy.ts`):
  - *Last one in the suite:* the suite **and its shopping list** are deleted, e.g.
    "You're the last one here. Room 12 and its list will be deleted."
  - *Owner, others still here:* name who becomes owner, e.g. "Jordan becomes the owner." Work it out the same
    way the database trigger does (`handle_member_left` in `0001_init.sql`): the other member with the earliest
    `joined_at`, ties broken by `user_id`. Needs `role` and `joined_at` from `suite_members`, which Step 7 loads.
  - *Regular member:* "You'll need a new code to get back in."
  - Worked out at the moment you tap, from what the app has loaded. If someone joins or leaves at that exact
    moment, the warning could be slightly out of date; the database still does the right thing.
- **Leaving** = `delete from suite_members where user_id = me` (already allowed: `grant delete` + the
  "leave (delete only my own row)" policy). The trigger handles passing ownership on, or deleting an empty suite.
  **No new migration needed.**
- **After leaving:** remove `den.mySuite` from the device (and any suite data Step 7 caches), then tell
  `Suite.tsx` you're in no suite. The tabs' routing rule then sends you to Find your suite by itself.
- **If it fails** (offline etc.): stay put, show a friendly line, nothing cleared.
- Left alone on purpose: your status row (only suitemates can read it, and you have none now) and list items
  you added (they stay on the suite's list, still "added by" you).
- *Test:* two accounts in one suite. (1) The member leaves → owner's Home loses them. (2) The owner leaves with
  the warning naming the other person → in `suite_members` that person is now `owner`. (3) The last person
  leaves with the "will be deleted" warning → the suite and its `shopping_items` rows are gone.
- **Built 2026-12-04.** `leaveSuite()` in `src/lib/suite.ts` (delete my `suite_members` row, then remove
  `den.mySuite` + `den.suiteMembers`); `leaveSuite()` in `Suite.tsx` forgets the suite only if that worked, and the
  tabs' redirect does the navigating. Warning: `leaveWarning()` + `leaveCopy` in `suiteCopy.ts`. The next owner is
  the first other person in `members`, which `members.ts` already loads in the trigger's order. Members not loaded
  yet → the general "new code" line.
- Shared tap-twice row: `src/components/ConfirmRow.tsx` (Sign out uses it too). New: a failure calms the row and
  shows the problem in red until the next tap.
- No `.select()` after the delete on purpose: returning the deleted row would also need the SELECT rule to pass.
  We only need to know there was no error.
- Checked: type check, lint, web bundle, `leaveWarning` for 5 situations (all PASS). Not yet against the real database.
- **Changed same day (your request): hold to leave instead of tap twice**, in its own "Suite" section below Account.
  `src/components/HoldToConfirmRow.tsx`: hold ~3 s; a pink fill sweeps across, haptic ticks go from 320 ms to
  60 ms apart, the shake grows with the fill (amplitude × fill²); full → success + heavy buzz → leave. Letting go
  early → fill eases back (250 ms, no spring, per the no-wobble rule) + soft haptic. Sign out stays tap-twice.
- **Screen readers** get the tap-twice row instead (`ConfirmRow`), on phones only: react-native-web's
  `isScreenReaderEnabled()` always answers `true`, so on web we don't ask and always show the hold row.

**Step 7c — Dev "Pretend I'm offline" switch. ✅ Done 2026-12-05.** Development only (`__DEV__`), never in a
release build. `src/lib/devNetwork.ts` gives Supabase its own `fetch` (`global.fetch` in `createClient`); when the
switch is on, every request waits 0.6 s and fails like a phone with no signal, so every screen shows its real
offline message. In memory only: reloading turns it off. Switch it from Settings → For development, or the tiny
wifi button in the top-right of every screen; an amber "pretend offline · tap to stop" pill shows while it's on
(`src/components/FakeOfflineBadge.tsx`), so you can't get stuck after signing out. Same commit: the pull-to-refresh
pill no longer flashes "pull to check in…" while it fades out.

**Step 8 — Real status changes. ✅ Done 2026-12-05.** (`updateMyStatus` saves to `statuses` with `ends_at`). *Test:* change on one,
pull to refresh on the other.

**Step 8b — Expired look** (the change-3 design above). Roommate rows already done in Step 7. My own card
follows the newer design instead (`design/Status ran out — still studying@2x.png`): "your status ran out at
11:00 pm / still studying?" + keep going for 30 min / 1 hour / 2 hours / Custom (− / + row) + "Doing something
else". The island keeps a solid dot, as in that design. *✅ Done 2026-12-05 (`395c870`).*
Also in 8b (added 2026-12-05 while checking): **Custom on the Change status sheet** now opens the same
− / + time row (shared `TimeStepper`) and saves the picked end time, instead of saving no end time.
The time is typeable boxes, [h] : [mm] [am/pm] (`src/lib/typedTime.ts`: never in the past, rolls to the next time it comes round).
Also in 8b: end times on another day say "tomorrow"; `useNow` ticks on the minute; and an **Until I change**
option (no end time, never expires, 24-hour "still home?" check-in on my own card only; see change 3 above).
*Test:* set a 30-min status, temporarily set `ends_at` to the past in the Table Editor, and watch it fade
to grey within a minute.

**Step 9 — Real shopping list** (`src/state/ShoppingList.tsx`: add / toggle / delete / undo write to
`shopping_items`). Keeps the instant-feeling animations by updating the screen first, then saving
("optimistic update"); if the save fails, it rolls back and shows a toast.
- **Built 2026-12-05.** `src/lib/list.ts` (fetch / add / setItemDone / setItemHidden, device copy
  `den.shoppingList` tagged with the suite id), `src/lib/listCopy.ts` (toast words, worded so plural
  names read right). "Added by" = `useSuite().members`; me = "You"; anyone not in the suite = "Someone" (grey).
- **Delete = hide (your decision, 2026-12-05).** Undo must restore the same id and the same added-by, but
  the insert rules only allow `added_by = me` and a fresh `created_at`. Options were: hide (chosen), a
  recycle bin + `restore_shopping_item()` function, or delaying the delete until the Undo toast closes.
  `supabase/migrations/0003_hide_list_items.sql` adds `deleted_at` + `grant update (deleted_at)`; the
  existing UPDATE policy already limits it to my suite. The app fetches `deleted_at is null` only.
  `rls_check.sql` gained lines 15–18 (Alice hides / un-hides in her suite), 38–39 (not Bob's) and 79 (not anon).
- **Later: clean up old hidden rows.** They stay in the table for now (tiny). Some day: delete rows hidden
  for more than, say, 30 days (a scheduled job, e.g. `pg_cron`, or a cleanup when someone opens the list).
  Hidden rows still disappear with their suite (cascade).
- Ids made on the phone (`expo-crypto` `randomUUID()`, installed this step), so optimistic rows keep their key.
  `created_at` comes back from the insert, so sorting matches the server.
- Saves for one item run in order (a per-item queue). A fetch that overlaps a local change is thrown away
  and re-run after the saves finish. A new item whose insert failed is dropped, and later saves for it are skipped.
- Order: Need by `created_at` newest first, Got it by `done_at` newest first; every change re-sorts (unchecking
  now returns an item to its old spot instead of the top of Need). The List tab refetches on focus until Step 10.
- `roommates`, `getRoommate`, `listItems` and `ListItem` removed from `mock.ts`.
- Checked in the web view with faked REST replies: load (hidden row left out, "Someone" for a non-member), add
  (POST has id / suite_id / name, no added_by), add offline (rolls back + toast), check, check offline (rolls
  back), swipe → PATCH `deleted_at`, Undo → `deleted_at: null` with the row unchanged (same id, added_by Sam),
  swipe offline (comes back + toast), reload. Type check + lint clean.
- *Your test:* run `0003` in the SQL Editor, re-run `rls_check.sql` (all PASS), then with two accounts: add on
  one, open the List tab on the other; swipe + Undo a roommate's item and check the Table Editor row keeps
  its `id` and `added_by`; try each action with "Pretend I'm offline" on.

**Step 10 — Live updates** with Realtime on `statuses` and `shopping_items` (Realtime respects RLS,
so you still only hear about your own suite).
- **Built 2026-12-05.** Kind: *Postgres Changes* (Realtime reads the database's change log and checks each
  row against the table's SELECT policy as the listener). The alternative, *Broadcast from the database*
  (triggers + private channels + policies on `realtime.messages`), scales further but is much more
  machinery; worth it only with many thousands of users. Switching later is client code + a migration.
- `supabase/migrations/0004_realtime.sql`: `alter publication supabase_realtime add table statuses,
  shopping_items`. Replica identity left at the default (we only need the new row).
- **INSERT and UPDATE only, never DELETE:** Realtime can't apply RLS to deleted rows, so DELETE events
  would leak the ids of other suites' deleted rows. den. doesn't delete anyway (hide = UPDATE).
- `src/lib/realtime.ts` (`listenToSuite`): one channel per suite, a fresh name each start (asking for a
  name still in use returns the old channel). The `shopping_items` bindings filter on `suite_id` (saves the
  server work; RLS is what actually protects). `onConnected` runs on every (re)join, checked in the
  library: phoenix's rejoin re-sends the join, whose `ok` hook fires `SUBSCRIBED` again.
- Reconnect: supabase-js retries a dropped socket by itself; we also restart on AppState background →
  active, on the browser's `online` event, and with the dev Pretend-offline switch (`watchFakeOffline`).
  Each (re)join refetches members, my status and the list (Realtime has no replay).
- `src/state/LiveUpdates.tsx` routes changes: `Suite.applyLiveStatus` (newer `updated_at` only; unknown
  person → refetch members), `MyStatus.applyLiveStatus` (+ `refreshMyStatus`), `ShoppingList.applyLiveItem`.
- List rules: an item with my saves queued ignores live news (refetch after, if it disagreed); a check
  from afar sets `checkingFromAfar` for `CHECK_HOLD` (450 ms) before moving; new arrivals from others are
  `fresh` for 1.6 s (row tint). `toggleItem(id, done)` now says which way, so a roommate's check a moment
  earlier can't turn my check into an uncheck. `load()` loops (max 3) if something changed while fetching.
  The List tab no longer refetches on focus.
- Look: `StatusPill` morphs (colour fade, dot pop 1.45×, word swap, width glide); `RoommateRow` note uses
  `SwapText`, a first pill fades in; Home rows have a `LinearTransition` glide.
- Checked in the web view with a fake REST API and a fake Realtime server (Playwright `routeWebSocket`,
  Phoenix v2 frames): bindings sent, pill morph sampled per frame (Home→Sleeping 77→94 px, Studying→Down to
  hang 97→127 px, done by ~420 ms), stale status ignored, unknown member → refetch, item glow (holds
  350 ms, fades ~1 s), check from afar (ticks, moves at ~500 ms), my check + echo (no extra fetch),
  hide / undo / uncheck from afar, socket dropped → rejoin + catch-up (incl. an item missed meanwhile),
  tab hidden → visible, `online` event, Pretend offline on/off (always exactly one channel open).
  Type check + lint clean. **Not yet against the real database.**
- *Your test:* run `0004` in the SQL Editor (and its check query: 2 rows). Two accounts in one suite, two
  browsers side by side: change status, add / check / uncheck / swipe / Undo on one, watch the other.
  RLS check: a third account in a *different* suite must hear nothing (its console shows
  `[den] live: SUBSCRIBED` but nothing changes).
  If it never says SUBSCRIBED: Dashboard → Realtime → Settings, check public channels aren't switched off
  (we use a public channel; the table rules are what protect the data).

**Step 12b — Owner buttons + "you were removed".** (Built 2026-12-06.)
- **Remove:** "Hold to remove" on a roommate's page, owner only, never on your own page. Same
  `HoldToConfirmRow` as Leave (your choice, instead of a confirm dialog). `remove_member(target uuid)` →
  nothing back. On yes: they're filtered out of `members` at once, then members + suite are fetched again
  (the code changed). The page keeps drawing them while it flies back to Home. `not_in_suite` (already gone)
  counts as done.
- **New code:** a tap-twice pill under the code on the Invite sheet (your choice), owner only. Not on the
  onboarding Invite screen. `reset_suite_code()` → the new code as text; swapped into the suite, its device
  copy, the code (fades via `SwapText`) and the QR (draws again).
- **Error words** → `OwnerProblem` in `suite.ts`: `not_owner` → `notOwner`, `not_in_suite` → `notInSuite`,
  `use_leave` → `useLeave`, `not_signed_in` → `signedOut`, status 0 → `offline`. Words in `suiteCopy.ts`.
- **`0008_removed_notice.sql`:** new table `suite_removals` (one row per person: `user_id` pk → profiles,
  `suite_id` with no foreign key so the note outlives the suite, `suite_name`, `removed_at`). Select-only
  grant to `authenticated`; read rule = `user_id = auth.uid()` **or** `suite_id = my_suite_id()` (your
  decision: the rest of the suite hears about it live too). The first half is what lets the removed person
  read their note after they're out. Suitemates only see an account id + time (they can't read that
  profile any more). `remove_member` is replaced (same signature, so grants stay) to upsert the note.
  Added to the `supabase_realtime` publication. Undo SQL is at the top of the file.
- **App:** one more binding on the live channel: INSERT + UPDATE on `suite_removals`, filtered
  `suite_id=eq.<my suite>`. Note about me → `forgetSuite()` with the notice; about someone else →
  `refreshMembers()` + `recheckSuite()`. `recheckSuite()` (fetch my suite: same → newest code; none → read
  the note) also runs on every (re)connect and on `CHANNEL_ERROR`, in case Realtime refuses the channel
  once I'm out (not checked whether it does). On app open: remembered suite gone → read the note first,
  so Find your suite opens with the notice already there; a note older than my `joinedAt` is ignored.
- Someone who *leaves* (Settings) now drops off others' Home live too: Step 12c (`0009`).
  The notice lives in memory only.
- Checked: type check, lint, web bundle. **Not yet in the browser or against the real database.**
- *Your test:* run `0008` (its check queries: 3 tables in the publication, 1 policy), re-run
  `rls_check.sql` (all PASS, incl. 90–99). Then three accounts in one suite (owner, A, B) in three browsers:
  owner holds Remove on A's page → A lands on Find your suite with "You were removed from …", B's Home drops
  A, the owner's Invite sheet shows a new code. Owner: New code (tap twice) → code + QR change. A plain
  member: no Remove row, no New code pill. With A's browser closed during the removal, opening it later
  should still show the notice.

Each step: I explain first, you run it, I tell you what you should see, you commit, and
`HOW-IT-WORKS.md` gets a "Backend" section updated as we go.

## Decisions I've assumed (tell me if you disagree, these are hard to undo later)
- **One suite per person.** Simpler rules and screens. Allowing several later means a migration.
- **Suite cap of 8.**
- **Email code first, Google later.**
- **Status is "current only"** (no history kept).

## Verification (overall)
- Step 2 SQL checks: user A cannot see suite B's members, statuses, or list items, and cannot insert into suite B.
- Step 2 ownership checks: deleting the owner's test user promotes the longest-standing member and leaves
  `created_by` empty. Deleting the last member removes the suite. A member can't make themselves owner.
- Two real accounts in two different suites on two devices/browsers: each sees only their own suite.
- Dashboard **Advisors → Security** shows no "RLS disabled" or "exposed" warnings.
- `git status` never shows `.env.local`.
