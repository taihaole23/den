# Making the real database (`den`)

A one-time setup, done by hand. At the end there are two separate Supabase projects:

| Project | Who uses it |
|---|---|
| `den-dev` (you have it) | You: the development build, `npm run web`, preview builds |
| `den` (new) | Real people: the website and the Android app |

**Nothing changes for anyone until Part 8.** Parts 1–7 only fill an empty project, so you can stop
after any part and carry on another day.

**Keep to yourself:** the database password, the secret key, the Google client secret, the Resend key and
the Expo token. They go only in the dashboards named below: never in a file, a chat or a screenshot.

Menu names are from Supabase's, Expo's and Google's docs in December 2026. If one has moved, look for the
same words nearby.

---

## Before you start: two decisions (both made 2026-12-23)

**1. Accounts on `den-dev` don't move.** Everyone who uses den.ericzhong.ca today (you too) signs up again
and makes a new suite. That's the cheap moment to do it: before testers join.

**2. Free or Pro?**

| | Free | Pro (from $25 a month) |
|---|---|---|
| Projects | 2 active, so `den-dev` + `den` fills it | The second project adds about $10 a month |
| Quiet for a week | The project gets **paused**, and the app stops working | Never paused |
| Backups | **None** | Daily, kept 7 days (not photos) |

**Decided: Free only.** So there's no undo for a bad mistake in the database: always run new SQL on
`den-dev` first.

---

## 1. Make the project

supabase.com/dashboard → **New project**.

1. **Name:** `den`
2. **Database password:** press Generate and save it in your password manager.
3. **Region:** **East US (Ohio)**, `us-east-2`. The privacy page says Ohio.
4. **"Automatically expose new tables": OFF.** With it on, the database gives out extra rights, and
   test 285 in Part 3 fails (the ping sender could read every phone's push address).
5. **Automatic RLS on new tables: ON** (the wording may differ). Migration `0002` needs it.
6. Leave the **Data API** on. The app talks to the database through it.

Then copy these two into a note. Both are public, not secrets:

- **Project URL:** `https://<project-ref>.supabase.co`. The part before `.supabase.co` is the
  **project ref**.
- **Publishable key:** Project Settings → API Keys → starts with `sb_publishable_`.

## 2. Build the tables

**Look at the project name at the top of the page before every Run. It must say `den`, not `den-dev`.**

SQL Editor → New query. For each file in `supabase/migrations/`, in number order: paste the whole file,
Run, wait for "Success", then do the next one.

1. Run `0001` to `0019`.
2. **Stop before `0020`.** Run this line first, with the new project's address:

   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
   ```

3. Run `0020` to `0033`.

If a file gives an error, stop there and don't skip it: the later files build on it. Two likely ones:

- `0002` says `rls_auto_enable() does not exist` → automatic RLS (Part 1, step 5) is off. Turn it on,
  then run `0002` again.
- `0020` says `project_url_missing` → step 2 above didn't run.

Then check **Storage → avatars → Edit bucket**: private, 1 MB limit, JPEG only.

## 3. Test the locks

SQL Editor → paste all of `supabase/tests/rls_check.sql` → Run. If it warns about a "destructive
operation", that's fine: the test only touches its own pretend people and undoes everything.

**You should see:** `682 attempts`, `all good, the bouncer works`, and no FAIL. Don't go on with a FAIL.

## 4. Close the public message channels

**Realtime → Settings → "Allow public access to channels" → OFF.** It's on by default, and would let
strangers use den. to pass messages around.

## 5. Sign-in

All under **Authentication** in the new project. Having `den-dev` open in a second tab to compare helps.

**Email**
1. **Sign In / Providers → Email:** on. **Email OTP length: 6** (the app draws six boxes).
2. **Secure email change: OFF**, same as `den-dev`. The app only asks for one code today.
3. In **Resend**, make a new API key just for this project (sending only, `den.ericzhong.ca` only).
4. **Emails → SMTP Settings:** sender `codes@den.ericzhong.ca`, name `den.`, host `smtp.resend.com`,
   port `465`, username `resend`, password = that new key.
5. **Emails → Templates:** paste the four files from `supabase/email-templates/`. Subjects are in the
   README there. If you skip this, people get a link instead of a code.
6. **Rate Limits:** emails per hour, start with `10`. Resend's free plan sends 100 a day, shared between
   both projects.

**Addresses (URL Configuration)**
1. **Site URL:** `https://den.ericzhong.ca/app`
2. **Redirect URLs:** `https://den.ericzhong.ca/app/onboarding`. No `localhost` ones here: those are for
   `den-dev`.

**Google**
1. Supabase → Sign In / Providers → **Google**: copy the **callback URL** shown there.
2. console.cloud.google.com → project **den-app** → the **Web** client → **Authorized redirect URIs** →
   **Add** that URL. Keep the old one: `den-dev` uses it.
3. Back in Supabase, turn Google on and fill in the same **Web client ID** and its **client secret**. If
   Google won't show you the secret any more, add a second one. Don't delete the first: `den-dev` uses it.
4. Leave **Skip nonce checks OFF**.

## 6. The server functions

In a terminal in the project folder, with your new project ref in place of `<project-ref>`:

```
npx supabase@3.5.0 login
npx supabase@3.5.0 functions deploy delete-account --use-api --remote=<project-ref>
npx supabase@3.5.0 functions deploy calendar-link --use-api --remote=<project-ref>
npx supabase@3.5.0 functions deploy google-calendar --use-api --remote=<project-ref>
npx supabase@3.5.0 functions deploy poke --use-api --remote=<project-ref>
npx supabase@3.5.0 functions deploy send-pings --no-verify-jwt --use-api --remote=<project-ref>
```

- **Always include `--remote`.** Without it, the command goes to `den-dev`.
- **Only `send-pings` gets `--no-verify-jwt`.** The database calls it, not a signed-in person, and it
  checks its own secret instead.

Then **Edge Functions → Secrets**, add five:

| Name | Value |
|---|---|
| `SEND_PINGS_SECRET` | Run the line below in the SQL Editor and copy the answer |
| `EXPO_ACCESS_TOKEN` | A new token from expo.dev, named `den send-pings` |
| `GOOGLE_WEB_CLIENT_ID` | The Web client ID from part 5 |
| `GOOGLE_WEB_CLIENT_SECRET` | Its client secret, the same one as in part 5 |
| `GOOGLE_CALENDAR_KEY` | A new random key: run the PowerShell line below, then paste. Never reuse `den-dev`'s |

```powershell
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b) | Set-Clipboard
```

It copies the key without showing it. If the key is ever lost, make a new one: people on the website then connect Google
Calendar again.

For Google Calendar on the website, the Web client in Google Cloud also needs these under **Authorized redirect URIs**:
`https://den.ericzhong.ca/app/calendar` and `http://localhost:8081/calendar`.

```sql
select decrypted_secret from vault.decrypted_secrets where name = 'send_pings_secret';
```

Supabase adds the other secrets the functions need by itself. Afterwards: `npx supabase@3.5.0 logout`.

**Order, for Google Calendar on the website:** `0032`, then `0033`, the secrets, the function, and only then push the
website and run `eas update`. The new app asks for a column that `0033` adds, and pushing puts the website live.

## 7. Test it from your computer first

Make a file called `.env.den-real` in the project folder. Git ignores it, and Expo doesn't load a file
with that name by accident:

```
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_KEY=sb_publishable_...
```

```
node --env-file=.env.den-real supabase/tests/realtime_check.mjs
node --env-file=.env.den-real supabase/tests/delete_account_check.mjs
```

Every line should say PASS. The second one asks for the project's **secret key** with hidden typing, and
doesn't save it. It makes two throwaway logins and deletes them.

Leave `.env.local` alone. It should keep pointing at `den-dev`.

## 8. Switch real people over

**The website**
1. dash.cloudflare.com → **den-site** → Settings → Build → **Variables**. Write down the two old values,
   then change `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` to the new project's.
   `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` stays the same.
2. Deployments → retry the latest build. The values are baked in during the build, so changing them does
   nothing until it runs again.

**The Android app**
1. expo.dev → den → Project settings → **Environment variables**.
2. Change the same two for **production** only. Leave **development** and **preview** on `den-dev`. If one
   variable covers all three environments, take production off it and add a separate one for production.
3. From now on, over-the-air updates for real users need `--environment production`. With another
   environment, the update would point their app at `den-dev`.

## 9. Check it worked

At `https://den.ericzhong.ca/app`, in a private window:

- [ ] Email sign-in: a **6-digit code** arrives, not a link
- [ ] Google sign-in works
- [ ] You're in the new project's Authentication → Users, not `den-dev`'s
- [ ] Make a suite, then join it from a second account with the invite link
- [ ] A status change on one shows up on the other without a refresh
- [ ] Add a profile photo
- [ ] Add a calendar by link
- [ ] Delete the second account in Profile, and it disappears from Users

Pings and pokes need a phone, so test them with the first production build.

**If something's badly wrong:** put the two old values back in Cloudflare and retry the build. The website
is back on `den-dev`, and nothing there was touched.

---

## Afterwards

- **Every new migration runs twice:** on `den-dev` first, then `rls_check.sql`, then the same on `den`.
  Same for functions: deploy to `den-dev`, test, then deploy to `den`.
- **Free projects pause after a quiet week.** Supabase says "a few user requests to the database each day"
  is typically enough to stay on, and emails about a week before pausing. If you get that email, open the
  project in the dashboard and use the app that's connected to it. A paused project keeps its data and can
  be resumed from the dashboard for up to 1 year.
- **Backups:** the Free plan has none, so this computer makes one every Sunday. Run `scripts/backup-den.ps1` yourself before
  any new SQL on `den` (steps: `docs/android-release.md`, part 3). It deletes its own copies after 7 days, because the
  privacy page promises that.
