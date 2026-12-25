# Releasing den. for Android (the APK)

**The finish line:** the "Download for Android" button on den.ericzhong.ca downloads den. That's the
release. Google Play is optional and can come later, or never.

Do the parts in order. You can stop after any of them. Menu names are from December 2026; if one has
moved, look for the same words nearby.

**Never put these in a file, a chat or a screenshot:** database password, secret keys, the signing key.

---

## 1. Lock your accounts

Anyone who gets into these can change den. for everybody, so turn on two-step sign-in for each:

- [ ] **Expo** (expo.dev → your account settings). The most important one: it can send new code to every
      phone. Signed updates would guard against that, but Expo only offers them on paid plans.
- [ ] **GitHub** (Settings → Password and authentication). It publishes the website and will hold the APK.
- [ ] **Supabase**, **Cloudflare**, **Resend**, and the **Google** account that owns den-app.

## 2. Google sign-in: let everyone in

While the Google project is in "Testing", only people on your test list are sure to get in.

1. console.cloud.google.com → project **den-app** → **Google Auth Platform** → **Branding**. Google won't let you
   publish until these are filled in:
   - **App name:** `den.` · **User support email:** pick yours (people signing in may see it)
   - **Home page:** `https://den.ericzhong.ca` · **Privacy policy:** `https://den.ericzhong.ca/privacy` ·
     **Terms:** `https://den.ericzhong.ca/terms`
   - **Authorized domains:** `ericzhong.ca`, and keep any `supabase.co` ones already there
   - **Developer contact email:** one you read
   - **Logo:** leave empty. A logo can start a Google review.
2. **Data Access:** leave it empty. Basic sign-in (email, name, picture) works without being listed. If anything is
   under "sensitive" or "restricted", remove it: signing in needs neither, and they start a Google review. (Google Calendar will need
   two of them. Add those only when we're ready for that review: see "read Google Calendar from Google's API" in TECH-NOTES.)
3. **Audience** → under Publishing status, press **Publish app** → Confirm. It should say **In production**.

## 3. Backups, every Sunday by themselves

The free Supabase plan keeps no backups, so these files are the only undo.

1. supabase.com/dashboard → **den** (not `den-dev`) → **Connect** → **Session pooler**. Note the host
   (`aws-…pooler.supabase.com`) and the user (`postgres.…`).
2. In a terminal in the project folder:

   ```
   .\scripts\schedule-backup.ps1 -PoolerHost "<host>" -User "<user>"
   ```

3. When it asks for the database password, **right-click** to paste (Ctrl+V may not work there). You should see a
   long row of stars, one per character. Then press Enter.

**You should see:** `Backup saved and checked`, then `All set`.

- It backs up when you first use this computer on a Sunday, or the next day it's on. A pop-up tells you if it fails.
- Before running new SQL on `den`, make an extra one: `.\scripts\backup-den.ps1` (no password needed any more).
- Copies older than 7 days are deleted, because the privacy page promises that. Photos aren't included.
- **Run the setup again** if you reset the database password, or move or rename the project folder.

## 4. Save the signing key

Android only accepts an update signed with the same key as the installed app. **Lose the key and nobody can
update den.: they'd all have to uninstall it.** Expo keeps it, so keep a second copy yourself.

1. `eas credentials` → **Android** → **production**.
2. Compare the **SHA-256 Fingerprint** with the one in `site/public/.well-known/assetlinks.json`. They must
   match, or invite links open the browser instead of den. If they don't, stop here and sort that out first.
3. In the same menu: **credentials.json** → **Download credentials from EAS to credentials.json**.
4. Move the downloaded key file (`.jks`) and `credentials.json` out of the project folder and into your
   password manager. **`credentials.json` has the key's passwords in it: never commit it.**

## 5. Build it

Commit and push first, so you know exactly which code is in the release.

```
eas build --platform android --profile production
```

- Near the top it must say **Resolved "production" environment**. That's the real database.
- Recent builds took about 3 to 4 hours from start to finish, mostly on the free plan. You can close the
  terminal.
- Free builds stop after 45 minutes of actual building. This one compiles for two kinds of phone (the
  development build does one), so it might hit that. If it does, take `armeabi-v7a,` out of `eas.json` →
  production, and build again. den. then won't install on some very old phones.

## 6. Try it on phones

Uninstall your development den. first: both have the same name to Android, so they can't sit side by side.
To go back to it later, uninstall the release and install the development build again.

On your phone:
- [ ] It opens without `npm start` running
- [ ] Email code sign-in, then sign out, then Google sign-in
- [ ] Close den. fully and reopen it: still signed in
- [ ] Restart the phone and open den.: still signed in
- [ ] Settings has no "developer" section

With a second phone:
- [ ] An invite link opens den., not the browser
- [ ] A status change shows up on the other phone, and pings it, with den. closed
- [ ] Poke: loud when awake, silent when asleep or in quiet hours, nothing when muted
- [ ] Map: Precise shows a spot, Approximate shows a circle, Off shows nothing
- [ ] Calendar import, and changing your email

## 7. Put it online

1. In the Expo build page, press **Download**. Rename the file to exactly **`den.apk`**.
2. Make the `den` repository public: github.com → `den` → **Settings** → **General** → **Danger Zone** →
   **Change visibility** → **Make public**. Keep it public: if it goes private, the download stops working.
3. In it: **Releases** → **Create a new release** → tag `v1.0.0` → drag `den.apk` in → **Publish release**.
   Never commit the APK itself; it only goes in the release.
4. Open this on a phone. It should download den.:

   `https://github.com/taihaole23/den/releases/latest/download/den.apk`

That address always gives the newest release, as long as the file is always called `den.apk`.

5. Connect the website's **Download for Android** button to that address, and add GitHub to `/privacy`
   ("Where the Android app is downloaded from"). **That's the release.**

People will see Android's "install unknown apps" question the first time. That's normal outside Google Play.

## 8. Before 2027: register the app with Google

Android is starting to block apps from developers Google doesn't know, wherever they were downloaded. It
began in Brazil, Indonesia, Singapore and Thailand on 30 September 2026, and goes worldwide "in 2027".

Your Play Console account can do this **without a Play listing and without any testers**: finish its identity
checks, then register `ca.ericzhong.den` as an app you share outside Google Play. It asks for an APK signed
with your key, to prove it's yours. Google's page: https://developer.android.com/developer-verification

---

## Sending updates afterwards

| What changed | How it reaches phones |
|---|---|
| Screens, words, colours, logic | `eas update --channel production --environment production`. Phones get it by themselves, usually the second time den. is opened. |
| A library with phone code, `app.json`, permissions, the icon | A new build (part 5), then a new GitHub release (part 7). **People have to download it again**, and nothing in den. tells them to yet. |

Always include `--environment production`. Without it, the update could point real phones at `den-dev`.
