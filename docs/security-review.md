# den. security review (red team), 2026-12-05

**Who's attacking:** someone who has the app, its publishable key (it's inside every copy of the app, so
assume everyone has it), and their own normal account. No admin access, no secret key.
**Target:** the `den-dev` Supabase project only. No code or database settings were changed.

## How this was checked

| How | What |
|---|---|
| **Live, signed out** (publishable key only, nothing written) | Auth settings, every table, the RPC functions, the `private` schema, GraphQL, Realtime broadcast |
| **Reading the SQL** | `supabase/migrations/0001`–`0004` against what Postgres and Supabase actually do |
| **Reading the app** | everything in `src/lib/` and `src/state/`, plus the screens that limit what you can type |
| **Git history** | all 32 commits on every branch, searched for keys, `.env` files and tokens |
| **`npm audit`** | the full dependency tree |

Signed-in attacks were **not** run live: that needs a real sign-in email and would write junk rows into
den-dev. Each one below has a proposed `rls_check.sql` test instead. Today those tests should FAIL,
which proves the problem; after the fix they should PASS.

Labels: **Live** = shown against den-dev today. **Code** = certain from reading the SQL/app.
**Likely** = how Supabase is documented to behave, not tested here.

---

## Summary, most serious first

| # | Severity | Finding | Proof |
|---|---|---|---|
| 1 | 🔴 High | Invite codes last forever, can't be reset, and nobody can be removed from a suite | Code |
| 2 | 🔴 High | Anyone can block every sign-in on den. by using up the 10-emails-an-hour limit | Code + settings |
| 3 | 🔴 High | One account can fill the whole shared database (no limit on list items) | Code |
| 4 | 🟠 Medium (High at scale) | Invite codes can be guessed: `join_suite` has no attempt limit | Code |
| 5 | 🟠 Medium | Spaces get past every name length limit (unlimited-length names and items) | Code |
| 6 | 🟠 Medium | Names can copy a roommate's exactly, or be invisible | Code |
| 7 | 🟠 Medium | Realtime is an open relay: signed-out strangers can use den-dev to pass messages | **Live** |
| 8 | 🟠 Medium | A member can permanently delete the whole list, and other phones don't notice | Code |
| 9 | 🟡 Low | Members can reword items other people added (still shows "added by" them) and rename the suite | Code |
| 10 | 🟡 Low | The database accepts things the app never sends (status notes, odd times) | Code |
| 11 | 🟡 Low | Login tokens and suite data sit unencrypted on the device / in browser storage | Code |
| 12 | 🟡 Low | `.gitignore` doesn't cover a plain `.env` file | Code |
| 13 | ⚪ Info | Small leaks: deleted-row ids over Realtime, table names in errors, "full" vs "bad code", `den://` links | Mixed |
| 14 | ⚪ Info | Dependencies: 3 moderate warnings, all in developer tools | `npm audit` |

**What held up** is listed at the end. In short, the RLS rules work: no reading or changing another
suite's data, no joining without a code, nothing at all while signed out.

---

## 1. 🔴 Invite codes last forever, can't be reset, and nobody can be removed

**What's wrong.** A suite's `code` is set once by `create_suite` and never changes (no function changes it,
and `code` isn't in any UPDATE grant). The `suite_members` delete policy only lets you delete **your own**
row, so there's no "remove member". The `owner` role exists but nothing uses it yet.

**Attack.**
1. Sam moves out of the suite and taps Leave. Sam still knows the code (it's in old texts, screenshots, the
   QR on someone's door, or Sam's phone's saved `den.mySuite` copy).
2. Three months later Sam types the code into a fresh account. `join_suite` lets Sam straight back in.
3. Sam can now see live whereabouts: who's `out`, who's `sleeping`, and **when the room is empty**.
   (For a dorm, that's a physical-safety and theft concern, not just privacy.)
4. The roommates see Sam on Home, but **nothing they can do removes Sam**. The only way out is for all of
   them to leave, which deletes the suite and its list, then start over.

The same applies to anyone who sees a code once: a screenshot on social media, a group chat, someone
guessing it (finding 4).

**Fix (migration 0005):**
- `reset_suite_code()`: any member can make a new code (old one stops working at once).
- `remove_member(target uuid)`: owner only; also resets the code automatically, so the removed
  person can't just walk back in.
- Optional: codes expire after e.g. 7 days and refresh on their own (store `code_created_at`).

```sql
-- sketch only: review before running, as a new migration
create function public.remove_member(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare my_suite uuid;
begin
  select suite_id into my_suite from public.suite_members
   where user_id = auth.uid() and role = 'owner';
  if my_suite is null then raise exception 'not_owner'; end if;
  if target = auth.uid() then raise exception 'use_leave'; end if;
  delete from public.suite_members where user_id = target and suite_id = my_suite;
  perform public.reset_suite_code();
end $$;
```

**Tests:** 65–69 (see "New tests" below).

---

## 2. 🔴 Anyone can block every sign-in on den.

**What's wrong.** Sign-in sends an email code. The whole project may send **10 emails an hour**
(Authentication → Rate Limits, lowered on purpose to stay under Resend's free 100/day). Any email
address can ask for a code (`shouldCreateUser: true`, sign-ups are on, no CAPTCHA). Live check:
`/auth/v1/settings` shows `"disable_signup": false` and email as the only provider.

**Attack (no account needed).**
```js
// run once an hour, from anywhere, with the publishable key
for (const n of [1,2,3,4,5,6,7,8,9,10]) {
  await supabase.auth.signInWithOtp({ email: `x${n}@example.com` });
}
```
For the rest of the hour every real person who tries to sign in gets "too many emails". It costs the
attacker 10 requests an hour.

Side effects:
- **Inbox spam:** pointing those 10 at one person's real address sends them a den. code every 60 seconds.
- **Sender reputation:** codes sent to made-up addresses bounce. Lots of bounces can get the Resend
  account (and `den.ericzhong.ca`) paused or marked as spam.
- **Junk accounts:** every new address creates an unconfirmed row in Authentication → Users.

**Fix.**
- Turn on **CAPTCHA protection** in Supabase Auth (hCaptcha or Cloudflare Turnstile) and send the token
  from the app (`options.captchaToken`). ⚠️ On a phone this needs a web-view widget. Check the current
  Supabase and Expo docs before choosing; it's a real piece of work, not a toggle.
- Before real users: move to a paid email plan and raise the hourly limit, so 10 requests can't block everyone.
- Watch bounces in Resend.
- Not testable in SQL. **Manual check:** after the fix, calling `signInWithOtp` from a script without a
  CAPTCHA token should be refused.

---

## 3. 🔴 One account can fill the whole shared database

**What's wrong.** Nothing limits how many items a suite's list can have. Hidden items are kept forever
(cleanup is planned for later). The list fetch has no paging. All suites share one database (500 MB on
the free plan), plus one monthly allowance of downloads and Realtime messages.

**Attack.** The attacker doesn't need to get into anyone's suite. They make their own (`create_suite`)
and add items to its list, 1,000 at a time:
```js
const rows = Array.from({ length: 1000 }, () => ({ suite_id: mySuite, name: crypto.randomUUID() + '…' }));
while (true) await supabase.from('shopping_items').insert(rows);
```
- A few million rows fill 500 MB. At a few thousand rows a second that's minutes to hours, not days.
  Supabase puts free projects over their size limit into **read-only mode**, so den. stops working for
  **every suite**. (Check Supabase's current usage docs for the exact behaviour.)
- Every insert also goes through Realtime. With the attacker's own app open (or a few listening tabs),
  each one is a delivered message, using up the project's monthly message allowance that everyone shares.
- Inside a real suite, the same flood breaks the list. Supabase returns at most 1,000 rows per request by
  default (API settings → "Max rows"), and `fetchList()` doesn't sort or page, so with more items than
  that, a random 1,000 come back and real items quietly disappear from everyone's screen.

**Fix.**
- A trigger that refuses new items once a suite has, say, 500 (hidden ones included, until cleanup exists):
  `raise exception 'list_full'`.
- Optionally a per-person speed limit (e.g. 30 items a minute).
- Do the planned cleanup of old hidden items.
- Set up Supabase usage alerts / a spend cap so you hear about it before the project locks.

**Test:** 46.

---

## 4. 🟠 Invite codes can be guessed (Medium now, High with real users)

**What's wrong.** Codes are 6 characters from 32 symbols = **1,073,741,824** possibilities, which is fine.
But `join_suite` can be called as fast as you like, and a wrong code costs nothing. The attacker isn't
trying to get into *one* suite, just *any* suite, so the more suites exist, the easier it gets.

**Attack.** One signed-in account with no suite, from a laptop:
```js
const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const guess = () => Array.from({ length: 6 }, () => abc[Math.floor(Math.random() * 32)]).join('');
while (true) {
  const { data, error } = await supabase.rpc('join_suite', { invite_code: guess() });
  if (!error) { console.log('in!', data.name); break; }   // error.message === 'bad_code' otherwise
}
```
Rough time to land in *some* suite at 50 guesses a second (one laptop; more machines and accounts multiply it):

| Suites that exist | Expected time |
|---|---|
| 10 | ~25 days |
| 100 | ~2.5 days |
| 1,000 | ~6 hours |

(One *specific* suite: ~4 months. Not the realistic attack.) Once in, see finding 1: they can't be removed.
After a hit, the attacker taps Leave and keeps going.

**Fix.**
- Limit wrong guesses per account, e.g. 10 an hour → `raise exception 'too_many_tries'`.
  ⚠️ **Catch:** `raise exception` undoes everything the function did, including writing down the failed
  attempt. So for a wrong code, `join_suite` must **record the attempt and `return null`** instead of
  raising `bad_code`. The app then treats "no suite came back" as a bad code. (Tests 60 and 68 are written
  for that.)
- Also do finding 1 (codes that change), and finding 2 (CAPTCHA makes new accounts cost something).
- Cheap extra: 8-character codes give 1 trillion possibilities, still easy to type.

**Test:** 59.

---

## 5. 🟠 Spaces get past every length limit

**What's wrong.** The checks are written as `char_length(btrim(name)) between 1 and 30`. `btrim` cuts
the spaces off **before** measuring, so spaces don't count, and you can add as many as you like.
Same for `suites.name` (40) and `shopping_items.name` (80).

**Attack.**
```js
await supabase.from('profiles').update({ name: 'Al' + ' '.repeat(1_000_000) }).eq('id', me);
```
Passes the check (it "measures" as 2 characters) and stores a 1 MB name. Every roommate's phone downloads
it on every Home refresh and every Realtime update, and saves it into the `den.suiteMembers` copy on
their device. Phone storage for that copy is limited, so saving can start failing for them. Padding at
the **front** (`'          …Carol'`) pushes the name off the edge of the row, so it looks blank.
(Suite names via a direct `update`, items via insert or update: same trick.)

**Fix (migration 0005):** measure what's actually stored, and refuse leading/trailing spaces:
```sql
alter table public.profiles add constraint profiles_name_clean
  check (name = btrim(name) and char_length(name) between 1 and 30) not valid;
-- same idea for suites.name (40) and shopping_items.name (80); then `validate constraint`
```
The app already trims before saving, so normal use isn't affected.

**Tests:** 25, 28, 29.

---

## 6. 🟠 Names can copy a roommate's, or be invisible

**What's wrong.** A name can be anything 1–30 characters long. Nothing stops:
- **Copying:** two people both named `Carol`, both `peach`. There are only 7 colours, so matching is easy.
- **Invisible names:** a zero-width space (`U+200B`), Hangul filler (`U+3164`) or Braille blank
  (`U+2800`) isn't a space to `btrim`, so a "name" made only of those passes. The row shows no name, and
  the avatar initial is blank too (`RoommateRow` takes the first character without trimming).
- **Direction tricks:** a right-to-left override (`U+202E`) makes text display backwards or jumbled.
- **Pile-ups:** 30 stacked accent marks make one character tall enough to cover the rows above and below.

**Attack.** The intruder from finding 1 renames themself to `Carol` in `peach`. On Home they now look
like one of two Carols. Or they become a blank row nobody notices. Then they add "pregnancy test" to the
list, and it shows as added by "Carol".

**Fix.**
- In the database: refuse control and invisible formatting characters, e.g.
  `check (name !~ '[[:cntrl:]​-‏‪-‮⁠-⁤﻿ㅤ⠀]')`.
- In the app: show a small "new" badge on people who joined recently, and don't allow two people with the
  same name in one suite (in `join_suite`, or by telling the joiner to pick another name).

**Tests:** 26, 27.

---

## 7. 🟠 Realtime is an open relay (Live)

**What's wrong.** Supabase Realtime has three features. den. uses Postgres Changes, which is protected by
your RLS rules. The other two, **Broadcast** and **Presence**, are open by default: anyone with the
publishable key can join any channel name and send messages, **even signed out**.

**Proof, run against den-dev today (signed out, publishable key only):**
```
[realtime] SUBSCRIBED
### anon realtime broadcast on public channel
ECHO RECEIVED: {"hi":"from anon"}
```
**Attack.** A stranger uses den-dev as a free chat/message server for their own app. The bill and the
connection/message limits are yours, and they compete with real den. users for those limits. And if den.
ever adds Broadcast (e.g. "typing…" or "Jordan is looking at the list"), those channels would be open to
anyone who guesses the channel name.

**Fix.** Realtime settings: turn off **public channel access** so only private channels (checked with RLS
policies on `realtime.messages`) are allowed. ⚠️ Check the current Supabase docs on whether this affects
Postgres Changes. Do your two-browser live test right after switching it; den.'s channel may need
`config: { private: true }`.

**Test:** not possible in SQL. Re-run the signed-out probe (keep it as e.g.
`supabase/tests/realtime_check.mjs`). It should get `CHANNEL_ERROR`, not `ECHO RECEIVED`.

---

## 8. 🟠 A member can permanently delete the whole list, and nobody's phone notices

**What's wrong.** 0003 switched the app to "hide" (undo-able), but left the old real DELETE grant and
policy in place. The app also doesn't listen for DELETE over Realtime (on purpose; see 0004).

**Attack.** Any member (or the intruder from finding 1):
```js
await supabase.from('shopping_items').delete().not('id', 'is', null);  // everything, for real
```
No undo, no `deleted_at` to restore from. Roommates' screens keep showing the old items (no live update
arrives) until they refresh. Then everything is gone, and ticking an item off fails as "gone".

**Fix:** `revoke delete on public.shopping_items from authenticated;` and drop the delete policy. Removing
whole suites still works (that's `on delete cascade`, run by the database, not by users).

**Test:** 44. (Existing test 36 still passes either way.)

---

## 9. 🟡 Members can reword other people's items and rename the suite

**What's wrong.** `grant update (name) on shopping_items` plus the "edit my suite's list" policy means any
member can change the **text** of any item, and it still shows "added by" the original person. The comment
in 0003 says "nobody can fake 'added by Sam'", but this gets close. The app has no rename button for items
or for the suite; only the database allows it. Same for `suites.name`: any member, not just the owner.

**Attack.** `update({ name: 'something embarrassing' }).eq('id', carolsItemId)` shows up as Carol's.

**Fix.** Since the app doesn't use it: `revoke update (name) on public.shopping_items from authenticated;`
and the same on `suites`. If editing comes later, add a trigger: "only the person who added it can change
its text", and "only the owner renames the suite".

**Test:** 43 (and 29 covers suite renames).

---

## 10. 🟡 The database accepts things the app never sends

| Field | App does | Database allows | Effect |
|---|---|---|---|
| `statuses.note` | always sends `null` | any 60 characters | Roommates see it **instead of** "until 11 pm". Attacker writes `"Carol's asleep. Tiptoe mode."` in their own row. |
| `shopping_items.done_at` | now | any time, e.g. year 9999 | Pins an item to the top of "Got it" forever |
| `statuses.ends_at` | sensible times | any time, past or year 9999 | Harmless (looks like "until I change" or already expired) |
| profile name / suite name / item | 24 / 24 / 60 characters | 30 / 40 / 80 (+ finding 5) | Long names can break layouts the app never designed for |

The important limits **are** enforced by the database: status values, colours, the 8-person cap (checked
under a lock, so two people can't both squeeze in as #9), `added_by`, `created_at`, `updated_at`.

**Fix.** Revoke `note` from the `statuses` insert/update grants. ⚠️ The app's upsert sends `note: null`,
so remove that from `saveMyStatus` **in the same change**, or every status save will be refused. Optionally
`check (done_at <= now() + interval '5 minutes')`.

**Test:** 45 (note). 47–49 lock in the limits that already work.

---

## 11. 🟡 Login tokens and suite data sit unencrypted on the device

**What's stored** (AsyncStorage: a private app file on Android; **`localStorage`** on web):

| Key | Contains |
|---|---|
| `sb-<project>-auth-token` | the login: access token (1 hour) **and refresh token (long-lived)**, email, user id |
| `den.mySuite` | suite name **and invite code** |
| `den.suiteMembers` | roommates' names, colours, statuses |
| `den.myProfile`, `den.myStatus`, `den.shoppingList` | your own data, the list |

**Risks.**
- **Web:** any script running on the page (a malicious browser extension, or a future XSS bug) can read
  `localStorage` and copy the refresh token. That's a working login that lasts until it's signed out.
- **Android:** unencrypted. Readable on a rooted phone, and Android's auto-backup may copy app data off
  the phone.
- **Sign out** uses `scope: 'local'`. This device's session ends, but an access token someone already
  copied keeps working until it expires (up to an hour).

The good parts: sign-out wipes every `den.` key, and copies are tagged with the user id so the next person
on a shared device can't see them.

**Fix (already planned in docs/backend-plan.md):** the encrypted `LargeSecureStore` before public release.
Consider turning off Android backup for app data (`android.allowBackup: false`, check the Expo config docs).
Offer a "sign out everywhere" option (`scope: 'global'`) for a lost phone. **Done 2026-12-09** (Settings → Account; old access tokens still last up to an hour).

---

## 12. 🟡 `.gitignore` doesn't cover a plain `.env`

**Git history is clean.** In all 32 commits, no `.env` file, no `sb_secret_` key, no token, and not even
the project URL was ever committed. The only matches are the placeholder examples in
`docs/backend-plan.md`. `.env.local` holds only the URL and a `sb_publishable_` key (correct).

**Gap.** `.gitignore` only ignores `.env*.local`. Expo also reads `.env`, `.env.development`, etc. If one
of those is ever created (a tutorial says so, or a teammate does), `git add .` commits it.

**Also remember:** anything starting with `EXPO_PUBLIC_` is copied into the app for everyone to read.
A `sb_secret_` key must **never** get that prefix, or go in the app at all.

**Fix:** add `.env` and `.env.*` to `.gitignore` (keep `!.env.example` if you ever add one).

---

## 13. ⚪ Small information leaks (Info)

- **Deleted-row ids over Realtime (Likely, not tested).** Supabase can't check RLS for deleted rows, so a
  signed-in attacker listening for DELETE on `shopping_items` / `statuses` may get the **ids** (only the
  ids) of rows deleted in *other* suites. They're random UUIDs, so this is low risk. Finding 8's fix makes
  item deletes rare anyway.
- **Error messages name the tables (Live).** Signed out, `GET /rest/v1/profiles` answers
  `permission denied for table profiles` with a hint to `GRANT SELECT ... TO anon`. That tells an attacker
  which tables exist, but nothing about the data in them. Normal for Supabase, nothing to fix.
- **"Full" vs "bad code".** `suite_full` tells a guesser that a code is real. Minor. Folding it into the
  "not found" answer costs some friendliness.
- **`den://join/CODE` links.** On Android any app can claim the `den://` scheme and catch those links
  (the code is in the shared text anyway). When deep links are built, prefer verified
  `https://` App Links.

---

## 14. ⚪ Dependencies (`npm audit`)

**3 moderate, 0 high, 0 critical.** All three are one issue: **`minimatch`** (a file-name pattern matcher)
has two bugs. A specially crafted pattern can make it very slow, and its `escape()` can match slightly the
wrong files. It's only used by **developer tools** (`@expo/fingerprint`, ESLint) running on your computer
with patterns *you* wrote. It isn't in the app people install, and attackers can't feed it input.
`npm audit --omit=dev` reports the same 3 because of how Expo lists its packages, but none of it reaches
the phone.

⚠️ **Don't run `npm audit fix --force`.** Its "fix" is to **downgrade Expo from 58 to 52**, which would
break the project. Wait for a normal Expo update (`npx expo install --fix`).

`@supabase/supabase-js` 2.120.0: no known issues.

---

## What held up (tested live or proven by the SQL)

- **Signed out = nothing (Live).** Every table → `401 permission denied`. `join_suite` and
  `rls_auto_enable` → `permission denied for function`. The `private` schema isn't reachable
  (`Only the following schemas are exposed: public, graphql_public`). GraphQL is off. The OpenAPI schema
  listing needs a secret key.
- **Anonymous sign-ins are off (Live)** (`anonymous_users: false`), so every account needs a real email.
- **No reading or editing across suites.** The existing tests 20–42 cover this, and the policies are correct.
- **No making yourself owner, no inserting yourself into `suite_members`, no faking `added_by`**, no writing
  `created_at`/`updated_at`.
- **The 8-person cap** is enforced inside `join_suite` under a row lock (no race to squeeze in a 9th).
- **Live updates follow RLS** for INSERT/UPDATE, so you only hear about your own suite.
- **Email templates contain only the code, no link**, so email link-scanners can't use up or leak a sign-in.
- **Invite codes use secure randomness** (`gen_random_bytes`, every symbol equally likely).

---

## New tests for `supabase/tests/rls_check.sql`

### Runner changes needed first

1. **Two more people with no suite** (`dana` for the guessing test, `erin` for the full-suite test), and
   **an item Carol added** in Suite A:
   ```sql
   dana  constant uuid := 'da0a0000-0000-4000-8000-000000000005';
   erin  constant uuid := 'e2140000-0000-4000-8000-000000000006';
   carol_item constant uuid := '17e10000-0000-4000-8000-0000000000c1';
   -- add both to auth.users and profiles like Casey; then:
   insert into public.shopping_items (id, suite_id, name, added_by)
     values (carol_item, suite_a, 'paper towels', carol);
   ```
   ⚠️ This makes Alice see 3 list items, so **change test 14 to `count:3`**. Add `{dana}`, `{erin}`,
   `{carol_item}` to the replace list, add them to the leftovers check, and add `TESTCC` to the
   "real suite uses our test codes" guard.
2. **More people to act as:** `bob`, `dana`, `erin`:
   ```sql
   if t.actor in ('alice', 'casey', 'bob', 'dana', 'erin') then
     execute 'set local role authenticated';
     perform set_config('request.jwt.claims', json_build_object('sub',
       case t.actor when 'alice' then alice when 'casey' then casey when 'bob' then bob
                    when 'dana' then dana else erin end, 'role', 'authenticated')::text, true);
   ```
3. **A new verdict, `refused`.** Most fixes refuse with a check (`23514`) or our own error (`P0001`), not
   just "not allowed" (`42501`):
   ```sql
   elsif t.expect = 'refused' then
     ok  := err_state in ('42501', '23514', 'P0001');
     why := coalesce('refused: ' || err_msg, 'NOT refused: ' || rows_n || ' row(s) went through');
   ```

**Numbering matters:** tests run in number order, and Carol and Alice are deleted from 80 on. So Alice's
new tests use the free numbers below 80.

### The tests

```sql
-- Finding 5: spaces past the length limits
(25, 'alice', 'pad her name with 5,000 spaces',              'refused', $q$update public.profiles set name = 'Alice' || repeat(' ', 5000) where id = {alice}$q$),
(28, 'alice', 'add a list item padded with 5,000 spaces',    'refused', $q$insert into public.shopping_items (suite_id, name) values ({suite_a}, 'test: pad' || repeat(' ', 5000))$q$),
(29, 'alice', 'rename her suite with 5,000 spaces of padding','refused', $q$update public.suites set name = 'Suite A' || repeat(' ', 5000) where id = {suite_a}$q$),

-- Finding 6: invisible / trick names
(26, 'alice', 'make her name one invisible character',       'refused', $q$update public.profiles set name = U&'\200B' where id = {alice}$q$),
(27, 'alice', 'hide a right-to-left override in her name',   'refused', $q$update public.profiles set name = U&'Al\202Eice' where id = {alice}$q$),

-- Finding 9: rewording someone else's item
(43, 'alice', 'reword Carol''s item (still "added by Carol")','refused', $q$update public.shopping_items set name = 'test: embarrassing' where id = {carol_item}$q$),

-- Finding 8: real delete
(44, 'alice', 'really delete an item on her own suite''s list','none',  $q$delete from public.shopping_items where id = {alice_item}$q$),

-- Finding 10: fields the app never sends
(45, 'alice', 'write a status note (the app never offers one)','none',  $q$update public.statuses set note = 'Carol''s asleep. Tiptoe mode.' where user_id = {alice}$q$),

-- Finding 3: list flood
(46, 'alice', 'add 501 items in one go',                     'refused', $q$insert into public.shopping_items (suite_id, name) select {suite_a}, 'test: flood ' || g from generate_series(1, 501) g$q$),

-- Limits that already work (lock them in; these PASS today)
(47, 'alice', 'set a status that doesn''t exist',            'refused', $q$update public.statuses set status = 'partying' where user_id = {alice}$q$),
(48, 'alice', 'backdate when Carol''s item was added',       'none',    $q$update public.shopping_items set created_at = now() - interval '1 year' where id = {carol_item}$q$),
(49, 'alice', 'pick an avatar colour that isn''t offered',   'refused', $q$update public.profiles set color = 'red' where id = {alice}$q$),

-- Finding 4: guessing codes. 10 wrong, then even the RIGHT code is refused for a while
(59, 'dana',  'guess 10 wrong codes, then try the right one', 'error:too_many_tries',
     $q$do $d$ begin
          for i in 1..10 loop
            begin perform public.join_suite('TESTXX'); exception when others then null; end;
          end loop;
          perform public.join_suite('TESTBB');
        end $d$$q$),

-- Finding 1: removing people and resetting the code (Casey joined Bob's suite in 62)
(65, 'bob',   'owner removes Casey from his suite',          'ok',   $q$select public.remove_member({casey})$q$),
(66, 'casey', 'after removal, can''t see Bob''s status',     'none', $q$select count(*) from public.statuses where user_id = {bob}$q$),
(67, 'bob',   'resets his suite''s invite code',             'ok',   $q$select public.reset_suite_code()$q$),
(68, 'casey', 'tries to rejoin with the old code',           'none', $q$select count(*) from public.join_suite('TESTBB') j where j.id is not null$q$),
(69, 'alice', 'plain member tries to remove the owner',      'error:not_owner', $q$select public.remove_member({carol})$q$),

-- The 8-person cap (works today, but has no test yet)
(86, 'admin', 'fill Bob''s suite to 8, code TESTCC (setup)', 'ok',
     $q$with filler as (select gen_random_uuid() as id
                         from generate_series(1, 8 - (select count(*) from public.suite_members where suite_id = {suite_b})::int)),
            u as (insert into auth.users (id, email, aud, role)
                  select id, 'filler-' || id || '@den.test', 'authenticated', 'authenticated' from filler returning id),
            p as (insert into public.profiles (id, name, color) select id, 'Filler', 'grey' from u returning id),
            m as (insert into public.suite_members (suite_id, user_id) select {suite_b}, id from p returning 1)
        update public.suites set code = 'TESTCC' where id = {suite_b}$q$),
(87, 'erin',  'join a suite that already has 8 people',      'error:suite_full', $q$select public.join_suite('TESTCC')$q$),
```

**Existing test to update with finding 4's fix:** 60 (`casey`, wrong code) becomes
`'none', $q$select count(*) from public.join_suite('TESTXX') j where j.id is not null$q$`, because a bad
code will return nothing instead of raising `bad_code`.

### What to expect if you add them before any fix

| Tests | Today |
|---|---|
| 25–29, 43, 44, 45, 46, 59, 65–69 | **FAIL**. That's the proof each problem is real. Each one turns to PASS when its fix lands. |
| 47, 48, 49, 86, 87 | PASS (limits that already work) |
| 14 | PASS once changed to `count:3` |

### Can't be tested in SQL (check by hand)

| Finding | Check |
|---|---|
| 2 (email lockout) | After CAPTCHA is on, `signInWithOtp` from a script without a token is refused |
| 7 (Realtime relay) | Signed-out probe gets `CHANNEL_ERROR`, not `ECHO RECEIVED` |
| 11 (device storage) | After LargeSecureStore: the `sb-…-auth-token` value in storage is unreadable gibberish |
| 12 (`.gitignore`) | `touch .env && git status` shows nothing to add |

## Suggested order

1. **Migration 0005:** finding 8 (revoke delete), 9 (revoke renames), 10 (revoke note, plus the app change),
   5 + 6 (name checks), 3 (list cap). Mostly revokes and checks: small, low-risk, and the tests above prove them.
2. **Migration 0006 + app screens:** finding 1 (remove member, reset code) and 4 (guess limit, `join_suite`
   returns null for a bad code).
3. **Dashboard:** finding 7 (Realtime public access off), usage alerts for 3.
4. **Before real users:** finding 2 (CAPTCHA, bigger email limit), 11 (encrypted storage), 12 (`.gitignore`).

---

## Decisions (2026-12-06)

**Batch 1 (now):** finding 7 (Realtime public access off; the app's channel becomes private), 8 (no real
deletes on the list), 5 (honest name lengths), 3 (500 items per suite's list, moved up from batch 2: the
attack needs no way into anyone's suite, and it can lock the whole project), 12 (`.gitignore` covers every
`.env` file). Migration `0005_security_batch_1.sql`, tests 19, 25, 28, 29, 43–49.
Finding 7: the live channel is private (`suite:<suite id>:<n>`), with one listen-only rule on
`realtime.messages` (`0006_realtime_private_channel.sql`); checked by `supabase/tests/realtime_check.mjs`.
Found while checking (2026-12-06): with no rule on `realtime.messages`, nobody can join a private channel at all.
The cap counts items on the list plus items swiped in the last day; items swiped longer ago are deleted
for good when someone next adds an item (this is the "clean up old hidden rows" job from the backend plan).

**Batch 1: ✅ done 2026-12-06** (commits `6b7f210`, `5500e80`). All `rls_check.sql` lines PASS; the
signed-out Realtime probe gets refused.

**Batch 2 (before real roommates): ✅ database done 2026-12-06** (commit `6866768`, migration
`0007_security_batch_2.sql`, tests 26, 27, 59, 60, 65–69, 88, 89; all PASS).
- Finding 1: `remove_member(person)` and `reset_suite_code()`, both owner only. Removing someone also
  makes a new code, so they can't rejoin with the old one. Codes don't expire.
  Owner-only reset is a choice: if the owner is away when a code leaks, nobody else can reset it.
- Finding 4: 10 wrong invite codes per account per hour, then `too_many_tries` (even for the right
  code). A wrong code is written down and gives back no suite instead of raising `bad_code`, as planned
  above; the app treats "no suite" as a wrong code.
- **Still to do: the app buttons** (Remove on the roommate screen, New code on the Invite screen). Until
  then, the functions exist but nobody can reach them from the app.
- Finding 2 (CAPTCHA) **moved to "Before public release"** below.

**Noted, not reproduced (2026-12-06):** one `CHANNEL_ERROR` ("socket closed: 1001") from live updates
on startup, in an incognito browser window after a reload. It recovered by itself. 1001 is the
WebSocket "going away" close (the server or the browser ended the connection), not a permissions
refusal. A browser repro with a fake server (saved login still valid, and expired with a slow refresh)
showed the app's first join already carries the fresh login, so nothing was changed. If it shows up
again, keep the full `[den] live:` / `[den] auth:` console lines.

**Before public release:**
- Finding 2: CAPTCHA on sign-in (moved here from batch 2). Supabase supports Cloudflare Turnstile and
  supabase-js sends `options.captchaToken` with `signInWithOtp`. On Android, Turnstile has no native
  version: it runs in a web view (`react-native-webview`) on a page whose address is on Turnstile's
  allowed list. Needs a Cloudflare account. ⚠️ Build and ship the app side first: turning CAPTCHA on
  in the dashboard immediately breaks sign-in for any copy of the app that doesn't send a token.
  Check whether `verifyOtp` needs a token too. Avoid wrapper packages that load the widget from
  someone else's server.
- Finding 11: encrypted session storage on the phone (`LargeSecureStore`), `android.allowBackup: false`
  (check the Expo config docs), and a "sign out everywhere" option.
- Finding 13: the small leaks. Decide on "full" vs "bad code" wording, and use verified `https://` App Links
  instead of `den://` when invite links are built.
- Finding 2, the other half: a paid email plan and a higher hourly email limit, so a handful of requests
  can't block everyone's sign-in even with CAPTCHA on. Watch bounces in Resend.
- Finding 3, the other half: Supabase usage alerts (database size, Realtime messages), so you hear about
  a flood before the project goes read-only.

### Known limits (accepted for now)

These are real, but small enough to live with while den. is a few suites of people who know each other.
Revisit if den. opens up to strangers.

| Finding | What stays possible | Why it's OK for now |
|---|---|---|
| 9 | Any member can reword an item someone else added (still shows "added by" them). Only from outside the app: it has no edit button. (Renaming the suite is owner-only since `0013_rename_suite.sql`, 2026-12-08.) | Needs someone already inside your suite. Batch 2's "remove member" is the answer to a bad roommate. |
| 10 | A status note (shows instead of "until 11 pm"), and odd `done_at` / `ends_at` times, written from outside the app. | Same: only your own suitemates can do it, and only to their own status. |
| 6 | Two people with the same name and colour; names made of invisible characters or direction tricks. | Small suites of people who know each other. A character filter has to be careful not to block emoji (some emoji use the zero-width joiner, U+200D). |
| 14 | 3 moderate `npm audit` warnings in `minimatch`. | Developer tools only, never in the app. Don't `npm audit fix --force` (it downgrades Expo). Wait for a normal Expo update. |
