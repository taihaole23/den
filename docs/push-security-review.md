# den. push notifications: security review (red team), 2026-12-18

**Who's attacking:** someone who has the app, its publishable key, and one or more normal accounts
(sign-ups are capped at 10 emails an hour, see `security-review.md` #2). They can call the database
API directly with their own session, not just through the app's screens. No admin access, no secret key.
**Target:** everything push (steps A1–B6): `0017`–`0022`, the `send-pings` Edge Function, the cron kick,
`src/lib/push.ts`, `PingTapOpener`, and the Expo / Firebase setup.

## How this was checked

| How | What |
|---|---|
| **Reading the SQL** | `0017`–`0022`: every grant, policy, trigger and `security definer` function |
| **Reading the code** | `supabase/functions/send-pings/`, `src/lib/push.ts`, `src/components/PingTapOpener.tsx`, `src/lib/notificationPrefs.ts`, `src/lib/status.ts` |
| **Expo's docs** | push sending, request errors, rate limits, access tokens and robot roles (links in each finding) |
| **`rls_check.sql`** | tests 211–418 already cover who can read or change each push table (they all PASS per the user) |
| **Local Postgres (PGlite)** | `0023` run before / after, to prove it really takes the sender's rights away |
| **B6 test (2026-12-18)** | a send without our Expo access token is refused (`401 UNAUTHORIZED`) |

Nothing was run against den-dev. Labels: **Code** = certain from reading the SQL / code. **Docs** = what
Expo documents, not tried live.

---

## Summary, most serious first

| # | Severity | Finding | Proof | Status |
|---|---|---|---|---|
| 1 | 🟠 Medium | One bad phone address can wipe out other suites' pings | Code + Docs | **Fixed: send-pings (B7 fixes)** |
| 2 | 🟠 Medium | A roommate can ping the whole suite ~4 times a minute, all night | Code | **Fixed: `0024` (2-min cooldown)** |
| 3 | 🟡 Low | The Expo access token in Supabase can do far more than send pings | Docs | Before release |
| 4 | 🟡 Low | Someone who learns a phone's push address can redirect its pings | Code | Accept (by design) |
| 5 | 🟡 Low | Pings show on the lock screen: "Jordan's out." to whoever picks the phone up | Code | Decided: leave it |
| 6 | ⚪ Info | The sender still had direct rights on `ping_queue` it never uses | Code | **Fixed: `0023`** |
| 7 | ⚪ Info | A signed-out phone can keep getting pings in one rare case | Code | Accept |
| 8 | ⚪ Info | Uninstalled phones aren't cleaned up well (no receipts yet) | Docs | Known TODO |
| 9 | ⚪ Info | Anyone can call the `send-pings` address (refused, but each call counts) | Code | Accept |
| 10 | ⚪ Info | A missing ping hints that a change was quiet | Code | Accept |

**What held up** is listed at the end. In short: nobody can read push tokens, ping as someone else,
ping anyone outside their suite, or send through Expo without our token.

---

## 1. 🟠 One bad phone address can wipe out other suites' pings

**What's wrong.** `send-pings` puts up to 100 messages from **every** suite into one request to Expo.
Expo refuses the **whole** request if its addresses belong to more than one Expo project:

> `PUSH_TOO_MANY_EXPERIENCE_IDS`: You are trying to send push notifications to different Expo
> experiences … Check the `details` field for a mapping of experience names to their associated push
> tokens from the request, and remove any from another experience.

That's listed under errors with "the entire request", and as one that "will not resolve itself"
([Expo: sending notifications](https://docs.expo.dev/push-notifications/sending-notifications/)).
`save_push_token` only checks the **shape** (`ExponentPushToken[…]`), so it accepts an address from any
Expo app. Pings are sent at most once (`0019`), so a refused batch is lost for good.

**Attack.**
1. Mallory makes two accounts and puts them in their own suite.
2. On account B she saves an address from a **different** Expo app (any Expo app she builds or runs gives
   her one), by calling `save_push_token` directly with B's session.
3. Account A flips Home ↔ Out every ~11 s (finding 2). Every ping of A's goes to B's foreign address.
4. Every 5-second tick that includes A's ping fails as a whole, so **every other suite's pings in
   that tick are lost**. With a few such suites, staggered, almost every tick contains one.

Nobody gets an error. Pings just quietly stop arriving for everyone.

**Fix (send-pings only: a redeploy, no migration, no app update):**
- **One Expo request per ping** (one person's change → their suitemates' phones, at most 7 × 10).
  A bad address then only breaks its own suite. Today's traffic is 0–3 pings a tick, so that's
  0–3 small requests instead of 1, far under Expo's 600-a-second limit.
- **If Expo still says `PUSH_TOO_MANY_EXPERIENCE_IDS`:** read `details`, keep only the addresses filed
  under den.'s own project (`@<owner>/den`, put in a function secret), forget the others with
  `forget_dead_push_tokens`, and send to the rest once more. The ping still arrives.
- ⚠️ The exact shape of `details` isn't documented beyond "a mapping of experience names to tokens".
  Check it with one real test before relying on it.

**✅ Fixed (2026-12-18), `supabase/functions/send-pings/` (redeploy, no migration, no app update).**
What was built differs a little from the proposal above, to avoid needing a new secret:
- **One Expo request per ping** (`index.ts`), 4 pings at a time. Suites are never mixed in a request.
- **Recovery without knowing our own project name** (`expo.ts`, `sendPing`): on
  `PUSH_TOO_MANY_EXPERIENCE_IDS` the ping is split by the groups in `details`. Because the docs don't
  show `details`' shape, anything unreadable falls back to **one request per phone**. Each group is sent
  again. Groups that go through are delivered. A group still refused as a whole (a 4xx other than 429)
  **while another group went through** belongs to another project: those addresses are deleted with
  `forget_dead_push_tokens` (so a re-saved one is kept). If **no** group goes through, **nothing** is
  deleted: the problem is then probably ours (say, a revoked access token), and deleting real phones
  would make it worse.
- **Tests:** `supabase/tests/send_pings_check.mjs` (19 checks, a pretend Expo, run with Node: all PASS),
  including the attack the old way (whole batch lost) vs the new way (the other suite untouched, the
  attacker's suite still delivered, only the foreign address deleted), the three `details` shapes,
  and "everything refused → nothing deleted".
- **Left as is (harmless):** a ping that goes **only** to a foreign address (Mallory pinging her own
  second account) is refused and not deleted (nothing to compare it with). Nobody real misses out.
  If a foreign project doesn't use Enhanced Security, Expo might accept our request for it and send
  den.'s ping to that other app. Then the address stays, but it only ever gets Mallory's own suite's
  pings, which she can see anyway, and it costs 3 requests instead of 1 for her suite's pings.
- ⚠️ Still not tried live: what Expo really returns for a foreign address. The code doesn't depend on it.

## 2. 🟠 A roommate can ping the suite ~4 times a minute, all night

**What's wrong.** The only brakes are the 10 s debounce and "skip a repeat of the last ping". Switching
between **two different** statuses beats both: Home → Out → Home → Out, one change every ~11 s, is a
new ping each time. With a script and your own session it doesn't even need the app. That's ~300
buzzes an hour to every roommate. It's an insider problem (you have to be in the suite), but a
roommate fight or a stolen phone is exactly when it happens.

**What helps today:** each roommate can mute that person, turn pings off, or set quiet hours.
Each one has to find that setting themselves, while their phone keeps buzzing.

**Fix (needs your decision on the number):** a **cooldown per person**. After someone's ping is sent,
their next one waits until the cooldown is over; changes in between merge into one ping for the
latest status (nothing is lost, only bunched). New `last_sent_at` column on `ping_queue`, and the
trigger sets `send_after = greatest(now() + debounce, last_sent_at + cooldown)`. The cooldown lives in
`private.ping_timing` next to the other two numbers, so it can be tuned without a migration.
Suggested: **2 minutes** (≤ 30 pings an hour, and normal use never notices it).

**✅ Fixed (2026-12-18), `0024_ping_cooldown.sql`: 2 minutes.** `private.ping_timing.cooldown_seconds = 120`
(0–1800 allowed, 0 = off; one `update` changes it). `ping_queue.last_sent_at` is set by
`claim_due_pings` when a ping is really sent (not for skipped ones). The trigger waits until
`greatest(now() + debounce, last_sent_at + cooldown)`. Changes during the cooldown overwrite the one
waiting row, so the suite gets **one ping for the latest status** when it ends; going back to the status
the suite last heard cancels it. A quiet change cancels what's waiting but **doesn't reset the cooldown**.
Worst case now 30 pings an hour (was ~300). Tests: `rls_check.sql` 420–444 (and 416), also run on local
Postgres (PGlite): all pass with `0024`, 21 fail without it. `claim_due_pings` stays `service_role` only (443).

## 3. 🟡 The Expo access token in Supabase can do far more than send pings

**What's wrong.** Enhanced Security for Push (B6) uses your **personal** access token. Expo:
"Anyone with this token can perform actions on your behalf", for everything in your account
([Expo: programmatic access](https://docs.expo.dev/accounts/programmatic-access/)). That includes
building and **publishing over-the-air updates**. Someone with it could push their own JavaScript to
every phone running den.

**How likely:** low. It's only in Supabase's Edge Function secrets. Only people with access to your
Supabase dashboard can read it, and `send-pings` never prints or returns it.

**Fix, before real users (B6 left it as a "consider"; I recommend making it a "do"):**
- Use a **robot user** token with the smallest role that can still send pings. Expo's docs don't say
  which role that is (Viewer is described as read-only), so try the lowest role first and run one ping test.
- At minimum, limit the personal token to "Only selected accounts".
- Later, with the release build: **code signing for updates** (expo-updates), so a phone refuses any
  update that isn't signed by you. It goes into the build itself.

## 4. 🟡 Someone who learns a phone's push address can redirect its pings

**What's wrong.** `save_push_token` moves an address to whoever saves it last (on purpose, for a phone
that changes hands, `0017`). If Mallory learns Jordan's address, she saves it to her account: Jordan's
phone stops getting his suite's pings and gets Mallory's suite's pings instead, including her name in
the title (≤ 30 characters, e.g. "den. support: reply STOP").

**Why it's Low:** the address can't be read from the database, it's never logged or shown, and since
B6 it can't be used to send pings directly. Getting it means getting into Jordan's unlocked phone.
**Decision: accept.** The shared-phone case matters more.

## 5. 🟡 Pings show on the lock screen

**What's wrong.** The "status" channel doesn't set a lock-screen visibility, so the phone's own setting
decides, and many phones show everything by default. "Jordan's out." / "Sam's asleep." on a locked
phone tells anyone holding it when the room is empty (the same safety worry as `security-review.md` #1).

**Options:**
- **Leave it** (recommended). A quick glance is the whole point of a ping, and Android already has a
  per-app "hide sensitive content" setting.
- Or hide the text on the lock screen (`lockscreenVisibility: PRIVATE`, the lock screen shows "den."
  only). Android won't let an app change an existing channel, so this needs a **new channel id**: JS
  plus a send-pings change, no build. Everyone's custom sound / importance for the old channel resets.

**Decided (2026-12-18): leave it.** Lock-screen text stays as it is.

## 6. ⚪ The sender still had direct rights on `ping_queue` (fixed)

`0018` let `service_role` read `ping_queue` and update its "sent" columns. Since `0019` the sender only
uses `claim_due_pings` and `forget_dead_push_tokens`, so these rights were unused. If the secret key
leaked, they'd let someone read every queued status. **Fixed in `0023_revoke_sender_queue_grants.sql`**
(tested on local Postgres: before = allowed, after = permission denied, no grants left).
`rls_check.sql`: 245 and new 419 now expect the sender to be blocked; 246 does its setup as admin.

## 7. ⚪ A signed-out phone can keep getting pings in one rare case

Sign-out forgets this phone's address first. If the server says the session is **already** dead
(`401`), den. signs out anyway, and the address stays with the old account until someone signs in on
that phone. Every common way a session dies is already covered: "sign out everywhere" deletes all
addresses first, and deleting the account deletes them too. What's left is Supabase revoking a session
on its own. **Accept.**

This also closes the ⚠️ from B1 about Expo re-registering a phone by itself: pings only ever go to
addresses in `push_tokens`, so once the row is gone, re-registering with Expo changes nothing.

## 8. ⚪ Uninstalled phones aren't cleaned up well

Expo mostly reports `DeviceNotRegistered` in **receipts** (checked ~15 min later), and send-pings only
reads tickets. Addresses of uninstalled phones stay until the person's 11th phone pushes them out.
Harmless (Expo just drops those messages), but it's waste. Already the "receipts" TODO in TECH-NOTES B3b.

## 9. ⚪ Anyone can call the `send-pings` address

It's a public URL with the JWT check off (cron sends our own secret instead). Without the secret it
answers `401` after one constant-time comparison and does nothing. Each call still counts as an Edge
Function invocation against the monthly quota. The same goes for `delete-account`. **Accept** for now;
watch the usage page once real people use den.

## 10. ⚪ A missing ping hints that a change was quiet

`let_suite_know` can't be read back (`0018`), but a roommate who sees your status change on Home and
gets no ping can guess it was quiet. It could also be their own mute, quiet hours or Sleep time, so
it's only a guess. **Accept:** that's what quiet means.

---

## What held up

- **Nobody can read push tokens**, not even their own: no grants on `push_tokens`, for the app or the
  sender (tests 211–230, 285). Tokens are never logged and never sent back to the app.
- **Nobody can ping as someone else.** Only your own `statuses` row is writable (RLS), and the queue
  trigger also checks `auth.uid()` is that row's owner. Admin edits and scripts never ping (231–273).
- **Nobody can ping outside their suite.** Who gets it is worked out inside the database, at send
  time, from `suite_members`. Leaving stops pings at once (`no_suite`) and clears mutes both ways.
- **The app can't reach the sender's functions** (`claim_due_pings`, `forget_dead_push_tokens`:
  `service_role` only, 274–317).
- **The cron → function door:** a 64-character random secret from Vault, compared in constant time.
  It isn't Supabase's secret key, and it isn't in the cron history.
- **Expo:** Enhanced Security is on, and a send without our token is refused (B6 test). A leaked push
  address alone can't be used to send.
- **What a ping can say:** fixed lines per status. Only the sender's name varies (1–30 characters,
  no leading/trailing spaces, `0005`). No links, no pictures.
- **Tapping a ping** opens only a UUID that's in your own suite; anything else lands on Home.
- **The queue can't grow without limit:** one row per person, at most 250 claimed per run, stale
  (> 5 min) skipped, Expo `ttl` 30 min.
- **Settings privacy:** a muted person can't see or touch the mute; only you can read your switches
  (318–406). Time zones are checked against Postgres's list, so there's nothing to inject.

## Suggested order

1. ~~Run `0023` + `rls_check.sql`~~ Done (all PASS, 2026-12-18).
2. ~~Finding 1~~ Done: per-ping requests + `PUSH_TOO_MANY_EXPERIENCE_IDS` recovery, send-pings redeployed and phone-tested (2026-12-18).
3. ~~Finding 2~~ Done: 2-minute cooldown (`0024` + tests 420–444), run + `rls_check.sql` all PASS + phone-tested (2026-12-18).
4. Before release: finding 3 (robot token; update code signing in the release build).
5. ~~Finding 5~~ Decided: leave it.
