# den. — tech notes (study + interview guide)

Written 2026-12-08 from the actual code, `package.json`, the migrations, `docs/backend-plan.md`,
`docs/security-review.md` and `ROADMAP.md`. Every file path is real, so you can open the code.

**How to use this:** read sections 1–4 to know *what* den. is made of, 5 for *how it's protected*,
6 for the words, and 7–9 for the *why* (the bit interviews care about most).

- ★ = a good interview topic.
- ⚠️ **Unsure** = I couldn't confirm this from the files. Treat it as a question, not a fact.
- **Keep it updated:** whenever a library, service, migration or feature is added, or a design decision
  is made or discussed, this file changes in the same step.

---

## 1. Tech stack

Versions are what `package.json` asks for (`~` = patch updates only, `^` = minor updates too).

### App framework
| Library | Version | What it does | Why this one |
|---|---|---|---|
| `expo` | ~58.1.5 | The toolkit around React Native: dev server, builds, device APIs. | Android first, iOS later from the same code. |
| `react-native` | 0.88.2 | Writes real phone apps in JavaScript/TypeScript. | Comes with Expo. |
| `react` | 19.3.0 | Components and state (`useState`, Context). | Comes with React Native. |
| `expo-router` | ~58.1.2 | Screens are files: `src/app/status.tsx` becomes the `/status` screen. Tabs, stacks, `<Redirect>`. | Expo's standard router. |
| `expo-dev-client` | ~58.0.23 | Turns den. into its own "Expo Go" (a **development build**) that can include native code. | Needed for the phone map (MapLibre). Expo Go can't load new native code. |
| `react-native-web` + `react-dom` | ^0.21.4 / 19.3.0 | Runs the same app in a browser. `react-dom`'s `createPortal` also draws our pins inside MapLibre's markers on web (`DenMap.web.tsx`). | Most testing happens in the browser view. |
| `typescript` | ~6.0.3 | Type checking: catches mistakes before running. | Expo default. Check with `npx tsc --noEmit`. |

### UI and animation
| Library | Version | What it does | Why this one |
|---|---|---|---|
| `react-native-reanimated` | 4.7.1 | Smooth animations that run off the main JS work (58 files use it). | The design rules ask for it. We use eased `withTiming`, not springs (too wobbly). |
| ↳ Reanimated CSS transitions | (same package) | Website only: sheets, QR sweep, + menu, tab pill, screen fades are handed to the browser as CSS transitions (`src/lib/webMotion.ts`, `src/lib/useScreenFade.ts`). | Keeps them at full refresh rate while JavaScript is busy (see Decisions → Build and tooling). |
| `react-native-worklets` | 0.13.0 | The engine Reanimated 4 uses to run animation code on the UI thread. | Required by Reanimated 4. |
| `react-native-gesture-handler` | ~3.3.0 | Drags and swipes: sheet drag-to-close, swipe-to-hide on the list. | Works with Reanimated. |
| `react-native-safe-area-context` | ~5.11.1 | Keeps content clear of the notch and the system bars. | Expo standard. |
| `react-native-svg` | 15.16.0 | Draws vector shapes. Used for the QR code (`src/components/invite/QrCode.tsx`). | |
| `qrcode` | ^1.5.4 | Turns the invite link into QR squares, which we draw with SVG. | |
| `lucide-react-native` | ^1.87.0 | The icon set (about 30 files use it). | |
| `@expo-google-fonts/figtree` | ^0.4.1 | The Figtree font files, loaded in `src/app/_layout.tsx` with `useFonts`. | The brand font. The files ship inside the app (see section 2). |
| Lenis (website only, not an npm dependency) | 1.3.32 | Smooth, slightly weighted scrolling with a mouse or trackpad on the front page. Phones keep their normal scrolling. | The approved front-page draft used it. **Vendored**: the file is copied into `site/public/vendor/` (with its MIT licence) instead of loaded from unpkg, so visitors never contact a third-party server. To update: `npm pack lenis@<version>`, copy `dist/lenis.min.js` + `dist/lenis.css` over. |
| `expo-status-bar` | ~58.0.6 | Sets the colour of the clock/battery bar (`src/app/_layout.tsx`). | |
| `expo-system-ui` | ~58.0.7 | Makes `"userInterfaceStyle": "light"` in `app.json` work on Android (den. stays light in dark mode). | Not imported by code; it's read from `app.json`. |

### Maps
| Library | Version | What it does | Why this one |
|---|---|---|---|
| `@maplibre/maplibre-react-native` | ^11.5.2 | The phone map: `Map`, `Camera`, `Marker` (`src/components/map/DenMap.tsx`). | MapLibre decision, section 7. v11 needs React Native's "new architecture". |
| `maplibre-gl` | ^5.24.1 | The browser map (`src/components/map/DenMap.web.tsx`). | **Kept on v5 on purpose:** v6 loads a separate "worker" file that Expo's bundler (Metro) doesn't serve. |

### Backend and device SDKs
| Library | Version | What it does | Why this one |
|---|---|---|---|
| `@supabase/supabase-js` | ^2.120.0 | Talks to Supabase: database, RPC functions, sign-in, Realtime. One shared client in `src/lib/supabase.ts`. | Supabase decision, section 7. |
| `@react-native-google-signin/google-signin` | ^17.0.0 | Android's own "choose an account" sheet for Google sign-in; hands back a Google ID token (`src/lib/googleSignIn.ts`). | The free, MIT "Original" API. The paid "Universal" one adds a nonce and web support; we don't need it (section 7). Native code: needs a new build, and doesn't run in Expo Go. Its `app.json` plugin entry has no options, which means "Firebase mode": it reuses our `google-services.json`. iOS will need an `iosUrlScheme` option. |
| `@react-native-async-storage/async-storage` | 2.2.0 | Simple key → text storage on the device (`localStorage` on web). Holds the sign-in session (encrypted on phones) and den.'s copies of your data. | Supabase's default for Expo. |
| `expo-haptics` | ~58.0.8 | Small vibrations on taps, saves and errors. | The design rules ask for it. |
| `expo-clipboard` | ~58.0.4 | Copies the invite code/link. | |
| `expo-crypto` | ~58.0.9 | `randomUUID()`: the phone makes a new list item's id itself (`src/lib/list.ts`). Also AES-256-GCM for the saved login (`src/lib/sessionStorage.ts`). | So an optimistic row keeps the same id after it's saved. |
| `expo-location` | ~58.0.24 | Asks for location permission and follows you while den. is open (`src/lib/followMe.ts`, `src/lib/findMeOnce.ts`). Browsers skip it for following (`followMe.web.ts`): its web version breaks in Safari (section 7). | Foreground only in the code (section 7). Background location was in one earlier build (for Map v2) and is switched **off** again since the calendar build (2026-12-20): Map v2 was dropped (see section 7, "Background location (Map v2)"). |
| `expo-task-manager` | ~58.0.17 | Runs code when the app is closed (e.g. "a new location arrived"). Not used yet. | Installed early for Map v2's background sharing (Map v2 dropped 2026-12-20). Kept: no permissions of its own, and background-task libraries build on it. Its `app.json` plugin only changes iOS. Native code. |
| `expo-secure-store` | ~58.0.4 | Encrypted key → value storage on the phone (Android Keystore). Holds the key that locks the saved login (`src/lib/sessionStorage.ts`). | Only meant for short values, so the login itself (longer) is stored encrypted in AsyncStorage. Native code. |
| `expo-calendar` | ~58.0.8 | Reads the phone's calendars and events, read only (`src/lib/calendar/device.ts`): `getCalendars(EntityTypes.EVENT)`, `listEvents(ids, from, to)`, `event.getAttendees()`. Its `app.json` plugin sets the permission question; `android.blockedPermissions` strips `WRITE_CALENDAR`, so den. *can't* change your calendar. | Calendar import, approach A (spec 2026-12-20): Android's calendar store already holds Google Calendar etc., so no extra sign-in or Google review. Native code: in the calendar build. SDK 58 moved to a new API: the old `getEventsAsync`-style names now throw unless imported from `expo-calendar/legacy`. |
| `react-native-webview` | 14.0.1 | Shows a web page inside the app. Not used yet. | Installed early for the sign-in CAPTCHA (Cloudflare Turnstile runs in a web page). Native code; no `app.json` plugin needed. |
| `expo-image-picker` | ~58.0.10 | Opens the camera or the photo picker for a profile photo, with Android's square crop screen (`src/lib/avatarPhoto.ts`). Its `app.json` plugin sets the camera question's text and blocks the microphone permission (we never record). | Expo's standard picker. On the web it opens a file picker. Native code: needs a new development build. |
| `expo-camera` | ~58.0.15 | The live camera for the QR scanner (`src/app/scan.tsx`): `CameraView` with `barcodeScannerSettings={{ barcodeTypes: ['qr'] }}` + `onBarcodeScanned`, and `useCameraPermissions({ request: true })`. Its `app.json` plugin shares image-picker's camera text, and `recordAudioAndroid: false` keeps the microphone permission out. | Our own den.-styled screen on Google's ML Kit engine (Android), instead of Google's unstyled `launchScanner`. Native code: in the one new build (invite-links Task 6). |
| `expo-image-manipulator` | ~58.0.16 | Crops, shrinks and re-saves a photo as a new JPEG (`ImageManipulator.manipulate(...).renderAsync()` → `saveAsync`). Re-saving is what drops the location data. | Expo's standard one; works on the web too (draws on a `<canvas>`). Native code. |
| `expo-localization` | ~58.0.5 | `getCalendars()[0].timeZone`: this phone's time zone ("America/Toronto"), saved with my notification settings so quiet hours are worked out in MY zone (`phoneTimeZone()` in `src/lib/notificationPrefs.ts`, B4). | Installed in step A3 as insurance (native code: in the one build). On web it can be null in older versions, so we fall back to `Intl`. |
| `expo-image` | ~58.0.19 | Shows photos (`Avatar.tsx`, `ProfileAvatar.tsx`). Its `cacheKey` saves a picture on the phone's disk under a name we choose (the file's path), with a fade-in (`transition`). | React Native's own `<Image>` can only cache by link, and our links change every hour. Native code. |

### Dev tools
| Tool | Version | What it does |
|---|---|---|
| `ical.js` | 2.2.1 (exact) | Reads calendar files (`.ics`) and works out repeat rules (added 2026-12-22, MPL-2.0, no dependencies). Used by the `calendar-link` server function, which gets it from `npm:ical.js@2.2.1`; it's a dev dependency here only so the tests can run. Not in the app, so the Android fingerprint didn't change. Keep both versions the same. |
| `eslint` + `eslint-config-expo` | ^9 / ~58.0.4 | Finds code problems. Run with `npm run lint`. No Prettier (the files aren't Prettier-formatted). |
| `@types/react`, `@types/react-dom`, `@types/qrcode` | | Type information for TypeScript. |
| EAS Build (`eas.json`) | | Expo's cloud builds. Profile `development` makes an installable `.apk` with the dev client. |
| `plugins/withGradleProjectName.js` | ours | A small config plugin. Android's build tool (Gradle) rejects the project name "den." (trailing period), so the plugin gives Gradle `den` instead. The app name under the icon stays "den.". |
| `scripts/make-licenses.mjs` | ours | Builds `src/lib/licensesList.ts` (Settings → Open source) from an export's source maps. |
| `design/map-style/make_den_style.py` | ours | Builds the "den. muted" map style from OpenFreeMap's Positron. |
| `scripts/make-avatar-emoji.mjs` | ours | Builds the avatar emoji list from Unicode's `emoji-test.txt` (downloaded by hand from unicode.org): the app's copy, plus SQL rows for a migration. |
| `scripts/test-photo-metadata.mts` | ours | Tests the "no location in photos" check (14 tests), or checks one real file: `node scripts/test-photo-metadata.mts photo.jpg`. Node runs TypeScript directly, so `tsconfig.json` now has `allowImportingTsExtensions` (lets it import `jpegMetadata.ts` by its real name). |
| `wrangler` | ^4.176 | Cloudflare's command-line tool (added 2026-12-20, hosting phase). `npm run site:dev` runs the website locally exactly like Cloudflare does; Cloudflare's own build runs `wrangler deploy` to publish it. Settings: `site/wrangler.jsonc`. |
| `scripts/build-site.mjs` | ours | Builds the website: `expo export -p web` into `site/public/app` with `DEN_WEB_BASE_URL=/app` set for that one run, then fails if the page doesn't load its files from `/app/_expo/`. |
| `scripts/make-og-image.mjs` | ours | Screenshots `site/og/og-image.html` into `site/public/og.png` (1200×630, the link-preview picture) using Edge through `playwright-core`. `playwright-core` is **not** in `package.json`: install it with `npm install --no-save playwright-core` just for the run, like the icon script's tools. |
| `scripts/test-encrypted-storage.mts` | ours | The saved login is never readable on disk, and key problems never crash den. Real AES, pretend storage. |
| `scripts/test-site-worker.mts`, `scripts/test-app-config.mts` | ours | Tests the Worker's link rules with a fake file list, and that the `/app` prefix is only switched on by `DEN_WEB_BASE_URL` (and refused on an EAS build). |
| `scripts/push-test.ps1` | ours | **Temporary (Part A5).** Sends ONE test ping ("Jordan's asleep." / "Tiptoe mode.", channel `status`, data `{ userId: "test" }`, optional `-Image` as `richContent.image`) to one Expo push token, then prints Expo's ticket. Run it yourself: `.\scripts\push-test.ps1 -To "ExponentPushToken[...]"`. Reads the Expo access token only from `$env:EXPO_ACCESS_TOKEN` (never a file, never printed); without it, it warns and sends anyway, which works only while Enhanced Security for Push is off. Kept plain ASCII because Windows PowerShell 5.1 reads BOM-less files as ANSI. |

### Supporting packages (installed, but our code doesn't import them)
These are in `package.json` because Expo or expo-router needs them. I checked expo-router's `peerDependencies`.
- `@expo/metro-runtime`, `expo-constants`, `expo-linking`, `react-native-screens`: needed by expo-router.
- `expo-font`: used by `@expo-google-fonts/figtree` and listed as a plugin in `app.json`.

---

## 2. Services and APIs

**API** = a service you call over the internet. **SDK** = a library that wraps an API for you.
**Library** = code that runs only on the device.

### External services
| Service | What den. uses it for | Called from | Type |
|---|---|---|---|
| **Supabase database (REST)** | Read and write tables: `from('statuses').upsert(...)`, `.select()`, `.update()` | `src/lib/profile.ts`, `status.ts`, `members.ts`, `list.ts`, `suite.ts`, `locations.ts` | API, through the supabase-js SDK |
| **Supabase RPC** (database functions) | `create_suite`, `join_suite`, `remove_member`, `reset_suite_code`, `set_suite_home` | `src/lib/suite.ts` (`supabase.rpc(...)`) | API, through the SDK |
| **Supabase Auth** | Email code sign-in (`signInWithOtp`, `verifyOtp`), changing your email (`updateUser({ email })` + `verifyOtp` type `email_change`), session refresh, sign-out | `src/lib/auth.ts`, `src/state/Session.tsx`, `src/lib/supabase.ts` | API, through the SDK |
| **Supabase Edge Functions** | `delete-account`: deletes the caller's photos and login, using the secret key on Supabase's servers. `send-pings` (B3b): sends the due status pings through Expo. `poke` (2026-12-18): one roommate pokes another. `calendar-link` (2026-12-22): opens a pasted calendar link and answers with its events. `google-calendar` (2026-12-25): keeps Google's calendar permission for the website, locked, and hands out short passes (`src/lib/calendar/googleServer.ts`) | `src/lib/account.ts` (`supabase.functions.invoke`) → `supabase/functions/delete-account/index.ts`; `send-pings` is called by Supabase Cron only (`supabase/functions/send-pings/`); `src/lib/poke.ts` → `supabase/functions/poke/`. Both push functions share `supabase/functions/_shared/expo.ts` | Our own server code (Deno) |
| **Supabase Cron + pg_net + Vault** (B3b) | Cron (`pg_cron`) runs `private.kick_send_pings()` every 5 s (0022; was 30 s); it calls `send-pings` over the web with `pg_net` only when a ping is due. Vault keeps `project_url` and `send_pings_secret` encrypted in the database | `supabase/migrations/0020_send_pings_cron.sql` | Database extensions |
| **Expo Push Service** (B3b) | Takes our pings and hands them to Firebase: `POST https://exp.host/--/api/v2/push/send`, one request per ping since B7 (≤ 100 per request) | `supabase/functions/_shared/expo.ts` (moved from `send-pings/` 2026-12-18, now shared with `poke`; and `scripts/push-test.ps1` by hand) | API (plain `fetch`) |
| **Supabase Realtime** | Live updates over one WebSocket: Postgres Changes on a private channel | `src/lib/realtime.ts`, `src/state/LiveUpdates.tsx` | API (WebSocket), through the SDK |
| **Resend (SMTP)** | Sends the sign-in and change-email code emails from `codes@den.ericzhong.ca`. **Supabase** talks to Resend, not the app. | Supabase dashboard → SMTP settings. Templates in `supabase/email-templates/` | Email service |
| **OpenFreeMap** | Map tiles, map label fonts ("glyphs") and icon sprites | `src/components/map/den-map-style.json` (`tiles.openfreemap.org`) | Public tile API, no key |
| **EAS (Expo Application Services)** | Builds the Android development app in the cloud. Also holds the FCM V1 service account key (expo.dev → Credentials → Android → `ca.ericzhong.den`), so Expo's push service can hand pings to Firebase | `eas.json`, `npx eas build` | Cloud service |
| **Firebase Cloud Messaging** (set up 2026-12-09, nothing sent yet) | The road Android push notifications travel. Project `den-app` (ID `den-app-a5906`, Analytics off). `google-services.json` in the repo root (public identifiers; committed so the cloud build gets it). The secret service account key lives **only** in EAS; the downloaded copy was deleted. Expo's GitHub integration was skipped on purpose. | Not called by our code: Expo's push service talks to it | Push service |
| **Google Sign-In (Google Cloud OAuth)** (built 2026-12-19) | Proves who you are with your Google account. Lives in the same Google Cloud project as Firebase (`den-app`). Three things are set up there: the consent screen (in Testing mode, so only the listed test users can sign in), a **Web** OAuth client (its ID is in `.env.local` as `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`; checked 2026-12-20: **not** in EAS, which has no variables at all. Fine for development builds (Metro on your PC reads `.env.local`), but the three `EXPO_PUBLIC_…` values must be added to EAS before the first preview/production build, and its secret is only in the Supabase dashboard), and an **Android** OAuth client (package `ca.ericzhong.den` + the EAS signing key's SHA-1, never used in code). | Phone: `src/lib/googleSignIn.ts` → Google Play services. Web: Supabase sends the browser to Google (`src/lib/googleSignIn.web.ts`) | OAuth / OpenID Connect |
| **Cloudflare Workers (static assets)** (2026-12-20) | Hosts `den.ericzhong.ca`: the front page at `/`, the web app at `/app`, `assetlinks.json`. A ~30-line Worker handles `/join/*` redirects and refreshes on deep `/app` pages. Workers Builds rebuilds on every push to `main`. `ericzhong.ca`'s DNS was already on Cloudflare | `site/` (`worker.js`, `wrangler.jsonc`, `public/`), `docs/web-deploy.md` | Hosting + a small serverless function |
| **Google Fonts** | ⚠️ **Not called at runtime.** `@expo-google-fonts/figtree` ships the `.ttf` files inside the npm package, so the app loads them from its own bundle. Google Fonts is only where the files came from. The **website** serves the same four `.ttf` files itself from `site/public/fonts/` (since 2026-12-20; the placeholder used to load them from Google). | `src/app/_layout.tsx`, `site/public/site.css` | Library (font files) |

### Device APIs
| API | What for | Called from | Type |
|---|---|---|---|
| Haptics | Light buzz on main actions, error buzz on rollback | `expo-haptics`, always through `src/lib/haptics.ts` (an on/off switch, Settings → feel), used in about 29 files (e.g. `PressableScale.tsx`, `Toast.tsx`, `HoldToConfirmRow.tsx`) | Library over a device API |
| Clipboard | Copy the invite code/link | `src/components/invite/CopyButton.tsx`, `InvitePanel.tsx` | Library |
| Share sheet | "Share invite" opens the phone's share menu | `Share.share()` from React Native, in `InvitePanel.tsx` | Built into React Native |
| Storage | Sign-in session, device copies (`den.*` keys, wiped on sign-out) and phone settings (`device.*` keys, kept) | `src/lib/supabase.ts`, `src/lib/deviceCache.ts`, `src/lib/haptics.ts`, `src/lib/pingsCardSnooze.ts` (`device.pingsCard`) | Library (AsyncStorage) |
| Reduce motion | Animations follow the phone's accessibility setting | Reanimated's default (`ReduceMotion.System`) + `useReducedMotion()` in a few files | Library over a device API |
| App settings page | "Open settings" on the pings card, when Android won't ask again | `Linking.openSettings()` from `expo-linking`, in `src/components/home/PingsCard.tsx` | Library |
| Android settings intent | Settings → Motion opens the phone's accessibility settings | `Linking.sendIntent('android.settings.ACCESSIBILITY_SETTINGS')` in `settings.tsx` (Android only) | Built into React Native |
| Crypto | Random ids for new list items | `expo-crypto` in `src/lib/list.ts` | Library |
| Camera / photo picker | Taking or choosing a profile photo | `expo-image-picker` in `src/lib/avatarPhoto.ts` | Library over a device API |
| Camera (live) | Scanning an invite QR, phones only | `expo-camera` in `src/app/scan.tsx` | Library over a device API |
| Location | Your spot on the Map, foreground only | `expo-location` in `src/lib/followMe.ts`, `src/lib/findMeOnce.ts`; `navigator.geolocation` in `src/lib/followMe.web.ts` | Library over a device API |
| AppState | Knows when den. goes to the background: pauses token refresh, restarts the live channel, stops location; re-checks notification permission on return | `src/lib/supabase.ts`, `src/lib/realtime.ts`, `src/state/MyLocation.tsx`, `src/components/home/PingsCard.tsx` | Built into React Native |
| Screen reader check | Hold-to-confirm swaps to tap-twice for screen readers (phones only) | `HoldToConfirmRow.tsx` / `ConfirmRow.tsx` | Built into React Native |

---

## 3. How each feature works

### Sign-in (email code)
1. Welcome → `src/app/onboarding/email.tsx`: you type your email. `sendCode()` (`src/lib/auth.ts`) calls `signInWithOtp`.
2. Supabase makes the account the first time it sees that email, and Resend emails a 6-digit code.
3. `onboarding/code.tsx` → `checkCode()` → `verifyOtp`. On success the session is saved on the device (encrypted on phones, `src/lib/sessionStorage.ts`).
4. `src/state/Session.tsx` listens with `onAuthStateChange`. `src/state/startRoute.ts` decides where you go:
   no profile → Profile, no suite → Find your suite, otherwise → Home.
5. Sign out = `signOut({ scope: 'local' })`. On `SIGNED_OUT`, `clearDeviceCache()` wipes every `den.*` key.
   Sign out everywhere = `signOut({ scope: 'global' })` (next section).

- **Key technique:** passwordless one-time codes. Plus routing driven by session state ("listen, don't
  trust a button"), so expired or revoked sessions are handled too.
- **Limits:** one code per address every 60 s (`RESEND_SECONDS`). 10 auth emails per hour for the whole project.

### Sign-in with Google (built 2026-12-19)
Welcome → "Continue with Google". Every screen calls one function, `signInWithGoogle()` in `src/lib/auth.ts`.
The bundler picks the file for the platform (the same trick as `DenMap.tsx` / `DenMap.web.tsx`).

**Phone** (`src/lib/googleSignIn.ts`):
1. `GoogleSignin.configure({ webClientId })`, then `hasPlayServices()`, then `signIn()`, which opens
   Android's account sheet. Closing it resolves `{ type: 'cancelled' }`, so it's not treated as an error.
2. We get a Google **ID token** whose audience is our *Web* client ID.
   `supabase.auth.signInWithIdToken({ provider: 'google', token })` checks Google's signature and the
   audience, then signs in (or makes the account).
3. If Supabase refuses, we sign out of Google too, so the next try shows the picker again.

**Web** (`src/lib/googleSignIn.web.ts`):
1. `signInWithOAuth({ provider: 'google', options: { redirectTo: <this page>, queryParams: { prompt:
   'select_account' } } })` sends the browser to Google through Supabase. A `den.googlePending` note in
   sessionStorage remembers "we're mid sign-in".
2. Google → Supabase's callback (`https://<project>.supabase.co/auth/v1/callback`) → back to our page with
   `?code=`. That address has to be on Supabase's Redirect URLs list.
3. On web only, `src/lib/supabase.ts` sets `flowType: 'pkce'` and `detectSessionInUrl: true`. supabase-js
   swaps the code for a session as it starts up, then deletes `code` from the address (read in auth-js
   2.120 source, `_initialize` / `_getSessionFromURL`).
4. Welcome calls `finishGoogleRedirect()`. It awaits `supabase.auth.initialize()`, which returns the first
   run's error, if any. `error=access_denied` (you pressed Cancel) is quiet; other errors show a line. Welcome
   then clears `?error=…` with `router.setParams`, because expo-router overwrote a plain `history.replaceState`.

**Both:**
- Welcome shows a spinner and "Signing in…", ignores double taps (a ref, not state), and moves on with the
  same `startRoute` rule as the code screen. On web, a `pageshow` listener resets the spinner if the browser's
  back/forward cache brings the page back as it was left.
- Profile pre-fills the name box with your Google first name (`suggestedFirstName()`). On a phone it comes
  from the library's `givenName`; on web from `user_metadata` (`given_name`, or the first word of
  `full_name` / `name`). It only fills an empty, untouched box. The Google photo is never used (Supabase
  still stores its link in `user_metadata.picture` / `avatar_url`, as it does for every Google sign-in).
- Whenever the session ends (`SIGNED_OUT`, or no session on open), `Session.tsx` calls `signOutOfGoogle()`.
  That runs `GoogleSignin.signOut()` on a phone and does nothing on web, where `prompt=select_account`
  already makes Google ask which account. This covers Sign out, Sign out everywhere, Delete account and
  revoked sessions.
- **Same Gmail as an email-code account → the same account.** Supabase links identities automatically when
  the email is verified, and Google's always is. Confirmed on a phone 2026-12-19: an existing email-code
  account's Gmail landed in that same account.
- **Key technique:** federated sign-in with an ID token (native) and the OAuth authorization-code flow with
  PKCE (web), behind one function that hides the platform split.
- **Errors** (`googleErrorCopy` in `src/lib/authCopy.ts`): Play services missing (Google code
  `PLAY_SERVICES_NOT_AVAILABLE`), offline (Google `7`), not set up (Google `10` = `DEVELOPER_ERROR`: the
  package name / SHA-1 / client ID don't match; or Supabase's "Unacceptable audience"), unknown.

### Sign out everywhere (built 2026-12-09)
For a lost or borrowed phone. Settings → Account, under Sign out, tap twice (`ConfirmRow`), hint "Logs out
your other phones too." Code: `signOutEverywhere()` in `src/state/Session.tsx`.
1. `supabase.auth.signOut({ scope: 'global' })` sends `POST /auth/v1/logout?scope=global` with my access token.
2. Supabase Auth deletes **every session** of mine, so every refresh token (phones, browsers, this one) stops working.
3. supabase-js then removes this device's session and fires `SIGNED_OUT`. `Session.tsx` already listens for
   that: `clearDeviceCache()` + `forgetPhotoLinks()`, and the tabs swap to Welcome. Same as normal sign-out.
4. **Offline:** supabase-js returns an error and **keeps the session** (its own docs say so; checked in
   `node_modules/@supabase/auth-js`, v2.120). We show "Can't reach den. right now. Still signed in everywhere."
   (`isAuthRetryableFetchError`) and don't fall back to `scope: 'local'`. See the decisions log.

**How quickly other devices actually lose access** ★ (the interview answer)
- A session is two tokens. The **refresh token** is a random string the server looks up, so cancelling it
  works instantly. The **access token** is a JWT: a signed note that says "this is user X until time T".
  Postgres (PostgREST), Storage and Realtime only check the signature and the time. They don't ask Auth
  whether the session still exists, so a JWT **can't be cancelled**. It works until it expires. supabase-js's
  docs: "This does not revoke the JWT and it will still be valid until it expires."
- Access tokens last **1 hour** by default (the project's JWT expiry setting). ⚠️ We haven't checked that
  den-dev still uses the default: check it in the dashboard (Project Settings → JWT; the exact page name
  may differ).
- **The other phone, if den. is open:** supabase-js checks every 30 s and refreshes when the token has
  under 90 s left. That refresh is refused. But (checked in `GoTrueClient.js`, `_callRefreshToken`) while
  the access token is still valid, supabase-js **keeps** the session on purpose. Once it has truly expired,
  the next refusal removes the session and fires `SIGNED_OUT`, so that phone wipes its `den.` data and goes
  to Welcome. **Worst case: about 1 hour** (if it had just refreshed when you pressed the button). Average:
  about half that.
- **If den. is closed or in the background there:** nothing happens until it's opened (we pause token
  refresh in the background, `src/lib/supabase.ts`). If the token has expired by then, it signs out and
  wipes straight away. Until then, the `den.*` copies (suite, invite code, roommates) **stay on that
  phone's storage**: no sign-out can reach a phone that isn't running den.
- **Realtime:** the open live channel uses the same token. ⚠️ Realtime should close it when the token
  expires (not tested by us).
- **Photo links** already made keep working until they expire (1 hour, `LINK_LIFETIME_S`).
- **Auth's own endpoints** (change email, `delete-account`'s `getUser`): ⚠️ Auth probably refuses the old
  token straight away, because it looks up the session named inside the token. Not checked.
- **If faster mattered:** shorten the JWT expiry (e.g. 10 min: more refresh requests, a little more battery
  and data), or make RLS check that `auth.jwt() ->> 'session_id'` still exists (a lookup on every query; ⚠️
  not checked whether RLS can read that table). Not done: an hour is fine for a dorm app.
- **Push notifications (later):** they don't use the access token at all, so they'd keep arriving on the
  lost phone forever. Global sign-out must delete all my push tokens. See section 8, "Push notifications".
- **Key techniques:** stateless JWTs vs revocable refresh tokens; reading the library's source to learn
  what happens offline instead of guessing.

### Profiles (name and colour)
1. Onboarding: `onboarding/profile.tsx` → `updateProfile()` → `saveMyProfile()` (`src/lib/profile.ts`).
   It saves by **update, then insert if no row**. It doesn't use upsert, because the grants only allow
   updating `name` and `color`.
2. Settings → Profile (`src/app/profile.tsx`): `editProfile()` in `src/state/MyStatus.tsx` shows the change
   straight away (`pendingProfile`) and saves in the background, one save at a time.
   `SaveIndicator.tsx` shows "saving… → ✓ saved".
3. If the save fails, the old name/colour comes back, with an error buzz and a toast.
4. `0012_live_profiles.sql`: the server stamps `profiles.updated_at`, and `profiles` is in the Realtime
   publication. Roommates get `applyLiveProfile()` (`src/state/Suite.tsx`).
5. Your own save also comes back to you live (the "echo"). `isNewerProfile()` keeps whichever version is
   newest by server time.

- **Key techniques:** optimistic update + rollback, a save queue, server timestamps, caching (`den.myProfile`)
  so a placeholder name never flashes.

### Profile pictures: photo, emoji or initial (Profile phase 4)
Plan approved 2026-12-08. A photo beats an emoji, and an emoji beats your initial. The initial is always the fallback.
1. ✅ **One shared `Avatar`** (`src/components/Avatar.tsx`). Every small avatar circle (Home rows, my status
   card, roommate page + its flying copy, Settings, Invite, Map row/pin/card) now draws through it, so
   emoji and photos only need adding once. `initialOf()` trims the name first (a name starting with a
   space used to give a blank circle). Not converted: `ProfileAvatar` (the big animated one on onboarding
   and Profile; it gets photo/emoji in its own step), the fake onboarding pills, and the List's name tags
   (no circle).
2. ✅ **Emoji avatars** (built 2026-12-08, `0014_avatar_emoji.sql`, tests 170–181).
   - **The list:** 1,109 emoji, made by `scripts/make-avatar-emoji.mjs` from Unicode's official
     `emoji-test.txt`, plus Unicode's everyday search words for each one (CLDR "annotations": 😂 → lol,
     haha, laugh). It writes the app's copy (`src/lib/avatarEmojiList.ts`: emoji, name for screen readers,
     search words) and the SQL rows for the database's copy (`private.avatar_emojis`, filled by 0014 + 0015).
     The rules for what's in it are in the decisions log below.
   - **The database:** `profiles.avatar_emoji` is a **foreign key** to `private.avatar_emojis`. Anything
     not on the list is refused (error 23503), whatever the app sends. You can only change your own (column
     grant + the existing "edit only my own" policy). Nobody can read or change the list from the app.
   - **The app:** `saveMyProfile()` sends `avatar_emoji` only when it's given one. Onboarding doesn't,
     so it never wipes an emoji. `Avatar` draws the emoji at 56% of the circle (a letter is 40%: an emoji
     has empty space around its picture). `ProfileAvatar` swaps letter ↔ emoji with `SwapText`'s new
     `styleFor` (it styles the text that's *on screen*, so the old letter keeps its look while it fades out).
   - **The picker:** the camera badge opens `AvatarSheet.tsx` *inside* the Profile page: "Use my initial",
     jump buttons per group, and a `FlatList` grid. It only draws rows near the screen, so 1,100 emoji open
     fast. It scrolls through `SheetScrollView` (`renderScrollComponent`), so drag-down-to-close still works,
     and it opens scrolled to your current emoji.
   - **Search:** `searchAvatarEmoji()` (`src/lib/avatarEmoji.ts`). Every typed word must start one of the
     emoji's words (name + search words), so "cat" finds 🐱 but not 🏖️ "vacation". Name matches come first.
   - **A drag isn't a tap:** each press remembers where the finger went down. If it lets go more than
     10 points away, nothing is picked (before, dragging the sheet down from an emoji chose it).
   - **Sheet drag fix (web, touch), shared by every sheet:** see "Sheets on the web" in the decisions log.
   - **Live:** nothing new. 0012 already sends profile changes, and `applyLiveProfile()` now copies the emoji too.
3. ✅ **Storage, the locks first** (built 2026-12-08, `0016_avatar_photos.sql`, tests 183–207). The app
   doesn't upload anything yet. This step only builds the place and its rules.
   - **The bucket:** `avatars`, **private** (no public links), 1 MB per file, JPEG only. Storage itself
     refuses bigger or other files at upload.
   - **Where a photo goes:** `avatars/<your id>/<random name>.jpg`. Every new photo gets a new name, so a
     phone that saved the old one never shows it by mistake.
   - **The rules** (on `storage.objects`, Storage's table with one row per file): upload only into your own
     folder, only a plain `name.jpg`, only while you have fewer than 3 files there. You can view your own
     files and your *current* suitemates' files (same rule as profiles). You can delete only your own.
     Nobody can overwrite or move a file (no UPDATE rule). Nothing for signed-out people.
   - **Which file is my photo:** `profiles.avatar_path` (null = no photo). The database checks it points
     inside *your own* folder. It reaches roommates live through 0012, like the emoji does.
4. ✅ **Photos** (built 2026-12-08; no migration, it uses 0016). Works on the web now; the camera, crop
   screen and disk cache need the next development build.
   - **Picking** (`pickPhoto`, `src/lib/avatarPhoto.ts`): "Take a photo" / "Choose a photo" in
     `AvatarSheet.tsx`. Camera asks for permission first. The picker opens straight from the tap (a browser
     only opens a file picker during a tap), while the sheet slides away. Android: square crop screen.
   - **Cleaning** (`preparePhoto`): load (shrunk to ≤ 2048 px while loading, to save memory) → cut the
     middle square → resize to 512 × 512 → save as a new JPEG at quality 0.8 (≈ 50 KB) → **strip** every
     private block with `stripPhotoMetadata()` (see "Android's encoder writes EXIF + XMP back" in the
     decisions log) → **check** it with
     `findPhotoMetadata()` (`src/lib/jpegMetadata.ts`), which walks the JPEG's blocks and lists any EXIF,
     XMP, IPTC or comment block. Anything found → not uploaded. Over 1 MB → not uploaded.
   - **Uploading** (`profile.tsx` → `choosePhoto`): a new path `<my id>/<random uuid>.jpg` → `primePhoto()`
     so it shows at once from a `data:` link of the new JPEG → `storage.upload` (no overwriting) → saved as
     `avatar_path` through the usual `editProfile` (optimistic + rollback) → the **previous** file is deleted.
     Save failed → the new file is deleted instead. Folder full (old files a failed delete left behind) →
     `tidyMyPhotos()` deletes everything but the current photo, then one more try. One photo at a time:
     the badge shows a spinner and the avatar can't be tapped until it's done.
   - **Emoji / initial:** saves `avatar_path: null` too (a photo would cover the emoji), then deletes the file.
   - **Showing** (`usePhotoUri`, `src/lib/photoLinks.ts`): path → signed link (1 hour) from
     `createSignedUrls`. Paths asked for within 30 ms go in one request (Home with 6 roommates = 1 request).
     Links are kept in memory until 5 minutes before they run out, and forgotten on sign-out.
     `Avatar` / `ProfileAvatar` draw the photo *over* the emoji or letter with a 150–200 ms fade.
     Once it has faded in, `Avatar` removes the emoji/letter and the colour behind it (fixed 2026-12-23).
   - **Device cache:** expo-image `cacheKey` = the path, so a phone downloads each photo once. No link
     (offline)? `Image.getCachePathAsync(path)` shows the saved file. ⚠️ Not tried on a phone yet.
   - **Data:** `avatar_path` is read with the profile (`profile.ts`, `members.ts`), cached with it, and
     copied by `applyLiveProfile` (both providers), so roommates see a new photo live.
   - **Checked in the browser** (fake backend, 2026-12-08): a 1600 × 1000 photo with an EXIF/GPS block
     uploaded as a 512 × 512, 6.7 KB JPEG with no metadata; second photo deleted the first file; "Use my
     initial" saved `avatar_path: null` and deleted the second; Home signed a roommate's photo in one request.

### Deleting your account (Profile phase 2, built 2026-12-09)
1. Settings → Profile → bottom: **Delete account**, hold to confirm (`HoldToConfirmRow` with `danger` +
   `hint`). The warning while you hold says what goes, and who becomes owner (`deleteWarning`,
   `src/lib/profileCopy.ts`).
2. `deleteMyAccount()` (`src/lib/account.ts`) calls `supabase.functions.invoke('delete-account')`. The SDK
   sends my sign-in token as `Authorization: Bearer …` by itself.
3. The Edge Function (`supabase/functions/delete-account/index.ts`, runs on Supabase's servers in Deno):
   - asks Supabase Auth whose token it is (`admin.auth.getUser(token)`). No valid token → 401.
   - deletes everything in `avatars/<my id>/` through the **Storage API** (`list` + `remove`). SQL deletes
     would leave the files behind. If this fails it stops, and the account is kept.
   - deletes the login (`admin.auth.admin.deleteUser(id)`, a hard delete).
   - **It never reads an id from the request.** The only person it can delete is the token's owner.
4. The database does the rest by itself: every table points at the login with `on delete cascade`, so the
   profile, status, location, membership and removal notes go. Owner handover runs (trigger from 0001; tests
   80–84). Roommates see the person leave live (0009). List items stay as "Someone" (`on delete set null`).
5. The app signs out locally → `SIGNED_OUT` → device cache wiped → Welcome.

- **How the function gets the secret key** ★: Supabase gives every Edge Function some **default secrets**
  as environment variables, on its own servers: `SUPABASE_URL`, `SUPABASE_SECRET_KEYS` (a JSON object of
  named secret keys; we use `"default"`), `SUPABASE_PUBLISHABLE_KEYS`, and the legacy
  `SUPABASE_SERVICE_ROLE_KEY` (our fallback). The code reads `Deno.env.get('SUPABASE_SECRET_KEYS')`. So
  the key is **not** in our code, not in git, not in `.env.local`, and not in the app. We never type it
  anywhere. (Source: Supabase docs, "Edge Functions → Environment variables / secrets", read 2026-12-09.)
- **Two locks on the door:** Supabase's gateway checks there's a valid JWT before our code even runs
  (`verify_jwt`, on by default, we leave it on), then our code checks it again with Auth and takes the id
  from it.
- **CORS:** the web version calls from another address (localhost), so the browser sends an `OPTIONS`
  "may I?" request first. The function answers it with `Access-Control-Allow-*` headers. `*` is fine,
  because the caller is identified by a header, not a cookie.
- **Tests:** `supabase/tests/delete_account_check.mjs` (8 attacks, see section 5) + `rls_check.sql` 208–210.
- **Checked locally** (2026-12-09): Deno type check passes; the function ran under Deno against a fake
  Supabase: no token / made-up token → 401, a real token with someone else's id in the body and address
  deleted only the caller and their 2 photos, the caller's old token afterwards → 401.
- **Deployed to den-dev and tested** (2026-12-09, by you): `delete_account_check.mjs` all PASS,
  `rls_check.sql` all PASS (208–210 included). The CLI deploy worked without a `config.toml`.

### Changing your email (Profile phase 3, built 2026-12-09)
1. Settings → Profile → Email → **Change** → `src/app/change-email.tsx` (a see-through screen on top of
   Profile, two steps: "new email." then "check your email.").
2. `startEmailChange(new, current)` (`src/lib/auth.ts`): if it's the same as your current email, stop in the
   app (Supabase would answer "OK" and send nothing). Otherwise `supabase.auth.updateUser({ email })`.
   Supabase saves the new address as *pending* (`auth.users.email_change`) and emails a code to it, using the
   **"Change email address"** template (`supabase/email-templates/change-email.html`, `{{ .Token }}` +
   `{{ .NewEmail }}`). Your real email doesn't change yet.
3. `confirmEmailChange(new, code)` → `verifyOtp({ email: new, token, type: 'email_change' })`. Right code:
   the email switches and Supabase returns a fresh session, so you stay signed in. supabase-js fires
   `SIGNED_IN`, `Session.tsx` picks up the new email, and Profile shows it (plus a toast when you're back).
4. Errors → plain reasons, reusing sign-in's: `sameEmail`, `taken` (`email_exists`, HTTP 422), `tooSoon`
   (one email a minute; the "after N seconds" message), `hourlyLimit` (the project's 10/hour), `offline`,
   `signedOut`, and for the code `wrong` (`otp_expired`) / `tooManyTries`. Shared helpers `readSendError` /
   `readCheckError` keep sign-in and change-email answering the same way.

- **How it was checked** (2026-12-09): Supabase docs (updateUser, verifyOtp, resend, email templates, error
  codes, rate limits) left gaps, so I read the Supabase Auth server's source on GitHub
  (`internal/api/user.go`, `verify.go`, `mail.go`, `models/one_time_token.go`, `mailer/templatemailer`):
  with secure change off, **one** email goes to the **new** address only; the code is matched by its own
  hash, the email is a safety check; a same-as-current email is skipped silently; the email change counts
  toward the project's email limit and the 60-second rule. Then the whole flow ran in the browser against
  faked Supabase replies (same email, taken, wait 42s, hourly limit, wrong code, right code, back button).
  ⚠️ Not yet tried against the real den-dev (needs the dashboard changes below and a real inbox).
- **Dashboard settings it needs:** "Secure email change" **off**; "Change email address" template pasted
  with `{{ .Token }}`. Optional but recommended: the "Email address changed" security notification on
  (`email-changed.html`), so the **old** address hears about it.
- **Key technique** ★: a two-step change where nothing happens until the new address proves it's real, and
  reading the server's open-source code when the docs don't say.

### Suites and invites
1. Start one: `name-suite.tsx` → `createSuite()` → RPC `create_suite(name)`. It makes the suite, a random
   6-character code and your owner membership, all at once.
2. Join: `onboarding/suite.tsx` → `joinSuite(code)` → RPC `join_suite(code)`. A wrong code is written down
   and returns **no suite** (null). After 10 wrong codes in an hour → `too_many_tries`.
3. Invite screens (`src/app/invite.tsx`, `onboarding/invite.tsx`, `InvitePanel.tsx`) show the code, a QR of
   `https://den.ericzhong.ca/join/<CODE>` and a Share button. The link is built in one place,
   `inviteLink()` in `src/lib/inviteLink.ts` (base address in `INVITE_BASE`).
4. Owner only: **New code** (tap twice, `NewCodeButton.tsx`) → RPC `reset_suite_code()`. The old code dies at once.
4b. Owner only: **Rename** (Settings → your suite, `SuiteNameRow.tsx`) → RPC `rename_suite(name)` (0013). Trims
   spaces, 1–40 letters (the app stops at 24, like onboarding). Roommates get the new name live: it's an
   UPDATE on the `suites` row, which the app already listens for (0009 → `recheckSuite`).
5. Errors come back as words (`bad_code`, `suite_full`, `already_in_suite`…) and are turned into friendly
   lines in `src/lib/suiteCopy.ts`.
6. Reading a code back out of a link or QR: `parseInviteCode()` (`src/lib/inviteLink.ts`). Accepts the https
   link, the old `den://join/<CODE>`, or a bare code; trims and uppercases; anything else → `null`. Only our
   exact address counts, so `https://evil.com/join/…` or `den.ericzhong.ca.evil.com` are refused. Tested by
   `node scripts/test-invite-link.mts`.
7. **Pending invite** (`src/lib/pendingInvite.ts`): a code from a tapped link, remembered on the device as
   `{ code, savedAt }` while a signed-out person signs in and makes a profile. Ignored after 24 h; cleared on
   join, "Not now" and a real sign-out (`Session.tsx`). The start route (`src/state/startRoute.ts`) sends
   "profile but no suite" people to `/join/<CODE>` instead of "find your suite." when there is one, and the
   profile screen does the same after Continue. A tiny store read once at startup, shared through
   `useSyncExternalStore` (React's hook for "a value that lives outside React").
8. **Peek before joining** (0026): `peekSuite(code)` (`src/lib/suite.ts`) → RPC `peek_suite(code)`. Gives back
   only `{ name, members: [{ name, color, emoji }] }`: the suite's name and each member's **first** name,
   colour and emoji, in the order they moved in. No photos, ids, statuses or locations. Signed-in only.
   A wrong code returns null and is written to the same `private.join_attempts` as `join_suite`, so peeks
   and joins share ONE 10-wrong-per-hour limit (`too_many_tries`). Feeds the "Join Suite 4B?" card.
9. **The join screen** (`src/app/join/[code].tsx` + `src/components/join/JoinCard.tsx`): every invite link
   lands here (a *dynamic route*: `[code]` in the file name matches any value). Signed out / no profile →
   save the pending invite and go set up. No suite → peek once, then the card (Join → `joinSuite`, success
   haptic, Home). Already in that suite → Home after a moment. In another suite → "leave it first", no
   auto-leave. Bad code / full / too many / offline → a short reason + "Type a code instead". Words in
   `joinCopy` (`src/lib/suiteCopy.ts`).
10. **Start route + pending invite, in a suite:** if a pending invite is left over when someone with a suite
   signs in, the start route sends them to `/join/<CODE>` once ("You're in Suite 3A"), and the screen clears it.
11. **The QR scanner** (`src/app/scan.tsx`, phones only: the ⌗ on "find your suite." isn't drawn on web). Asks
   for the camera when it opens. Every QR the camera sees goes through `parseInviteCode()`: a den. code →
   `busy` ref set at once (the camera reports the same QR many times a second), picture paused, `joinSuite`,
   green corners + tick, Home 0.4 s later. Not a den. code → "That's not a den. code." for 2 s. A code that
   failed for good (wrong, full) is ignored for the rest of the visit so it can't burn the 10-an-hour limit;
   offline retries after 3 s; too many tries / no profile / signed out stays frozen. Camera refused → a
   "camera's off." card: Type the code instead, plus Allow camera (or Open settings once Android won't ask).
   Words: `scanCopy` in `src/lib/suiteCopy.ts`.

- **Key techniques:** RPC functions as the only way into a table (`SECURITY DEFINER`), a row lock for the
  8-person cap, rate limiting, dynamic routes, a "do it once" ref guard against React's development
  double-run (so one link = one counted guess).
- `den://join/<CODE>` links and old QRs open the same screen once den. is open (the `den` scheme is already
  registered; Expo Router maps `den://join/X` to `/join/X`). Phone check comes with the one build (Task 6).

### Statuses
1. Centre island button → `src/app/status.tsx` (status wheel + time pills: 30 min / 1 hour / Tonight /
   Custom / Until I change).
2. `updateMyStatus()` (`src/state/MyStatus.tsx`) puts the new status on screen at once as `pending`
   (optimistic).
3. `saveMyStatus()` (`src/lib/status.ts`) updates my `statuses` row (or inserts it the first time; not an
   upsert since 0018, see section 8 "Step B3a") and gets the saved row back, including
   the **server's** `updated_at`.
4. Each save gets a number (`lastSaveId`). Only the newest save is allowed to change the screen, so two
   quick changes can't finish in the wrong order.
5. If it fails, `pending` is dropped and the card animates back, with an error buzz and a toast
   (the toast is drawn in `src/app/(tabs)/_layout.tsx`).
6. Roommates see it live. `describeStatus()` (`src/lib/statusCopy.ts`) + `useNow()` turn `ends_at` into
   "until 11:00 pm" or the greyed-out "expired" look. Nothing is ever deleted.

- **Key techniques:** optimistic update, rollback, race guard, server clock, computed (not stored) expiry.

### The ran-out card
1. Your timed status passes `ends_at` (or "Until I change" is over 24 h old). `useNow()` re-draws on the minute.
2. `MyStatusCard.tsx` cross-fades to `RanOutContent.tsx`: "your status ran out. still studying?"
3. Keep going for 30m / 1h / 2h / Custom (`TimeStepper.tsx`; typed times are read by `src/lib/typedTime.ts`,
   which never picks a time in the past) → `extendMyStatus(until)`: same status, new end time,
   same optimistic save.
4. "Doing something else" opens the status sheet.

- **Key techniques:** derived state (expired is worked out from the clock, not saved), `AutoHeight.tsx` for
  the height animation (Reanimated's layout animations scaled the content on web).

### Shopping list
1. Add: `ShoppingList.tsx` makes an id on the phone (`expo-crypto`), shows the row at once, then
   `addListItem()` (`src/lib/list.ts`). The server fills `added_by` = you.
2. Check/uncheck: `setItemDone()`. Swipe away: `setItemHidden(id, true)`, which sets `deleted_at` (**soft delete**).
3. Undo: `setItemHidden(id, false)` brings back the same row: same id, same "added by".
4. Saves for one item wait in line (a per-item queue). A fetch that overlaps a local change is thrown away
   and run again.
5. On the server, the `shopping_items_limit_size` trigger refuses item 501 (`list_full`) and permanently
   removes items hidden more than a day ago.

- **Key techniques:** optimistic update + rollback, soft delete, client-made ids, per-item queue, device
  cache (`den.shoppingList`).

### Live updates (Realtime)
1. `listenToSuite()` (`src/lib/realtime.ts`) opens **one private channel** named `suite:<suite id>:<n>` on
   one WebSocket.
2. It listens for INSERT/UPDATE on `statuses`, `shopping_items`, `suite_removals`, `suites`, `profiles`,
   `locations` and `plan_changes`. **Never DELETE.**
3. Realtime checks each change against that table's read rule **as the listener**, so you only hear about
   your own suite.
4. `src/state/LiveUpdates.tsx` routes each change: `applyLiveStatus`, `applyLiveItem`, `applyLiveProfile`,
   `refreshMembers`…
5. Every (re)connect fetches once to catch up (Realtime doesn't replay what you missed). It restarts on
   back-from-background, on the browser's `online` event, and on the dev offline switch.

- **Key techniques:** push instead of polling, an RLS-checked subscription, catch-up fetch on reconnect,
  "newest `updated_at` wins".

### Leave and remove
1. **Leave** (Settings → your suite, `HoldToConfirmRow.tsx`, hold ~3 s): `leaveSuite()` deletes your own
   `suite_members` row. The warning text comes from `leaveWarning()` in `suiteCopy.ts`.
2. Trigger `handle_member_left`: if you were the owner, the longest-standing member becomes owner. If
   nobody's left, the suite and its list are deleted.
3. **Remove** (owner, on a roommate's page, hold to confirm) → RPC `remove_member(person)`. It removes them,
   **makes a new invite code**, and writes a note in `suite_removals`.
4. The removed person's app hears the note live (or reads it on next open) and lands on Find your suite
   with "You were removed from …".
5. Everyone else's Home updates live through `suites.members_changed_at` (0009), because a DELETE can't be
   listened to safely.

- **Key techniques:** database triggers for the follow-on work, hold-to-confirm for actions you can't undo,
  a "signal row" instead of delete events.

### Map
1. Off by default. You choose **Precise / Approximate / Off** once, in Settings → Location sharing
   (`src/app/location-sharing.tsx`). The Map follows it; your own card only links there. `expo-location` asks for permission.
2. `MyLocation.tsx` (at the app root) follows you only while den. is in front. It rounds to 4 decimals
   (~10 m), or 2 (~1 km) for Approximate, and sends at most every 15 s, plus a "still here" every 2 min (`saveMySpot`).
3. Pause = `wipeMySpot()` sets lat/lng to null (an UPDATE, not a delete). If it fails it retries every 30 s
   (`den.mapWipePending` flag).
4. `RoommateSpots.tsx` loads suitemates' spots, then follows them live. Spots are never cached on the device.
5. The owner sets the suite's home spot with `MapHomePicker.tsx` (drag the map under a fixed pin) →
   RPC `set_suite_home(lat, lng)`.

- **Key techniques:** throttling + heartbeat, rounding enforced by the server, "the device in front decides".

### Settings (2026-12-08)
`src/app/(tabs)/settings.tsx`, built to `design/Settings extended.png` (the bottom half; the top half uses
the same look). Building blocks in `src/components/settings/SettingsList.tsx`: `SectionLabel`, `Group` (a
white card that puts a hairline between its rows), `Row`.
1. **Profile card** → `/profile` (Settings → Profile, above).
2. **your suite:** name (`SuiteNameRow.tsx`: owner gets Rename; others see "Only Sam can rename it"), every
   member (read-only: name, colour, "You", "Owner" or join date), **Invite a roommate** → `/invite` with
   "3 of 8", and **Hold to leave** on its own card.
3. **notifications** (B4, 2026-12-10): one row → `/notifications`, value **On / Off** (the "Status pings"
   master switch) or **"Off in phone settings"** (this phone hasn't allowed den.'s notifications). On web
   there's no phone permission, so it just follows the switch. See "Notification settings" in section 3.
   (It used to be two greyed-out "coming soon" rows.)
4. **privacy → Location sharing:** reads `useMyLocation()` and opens `/location-sharing`
   (Precise / Approximate / Off, 2026-12-23). The row shows the choice, or "Needs permission".
5. **feel → Haptics:** `src/lib/haptics.ts` has the same three functions as `expo-haptics`
   (`impactAsync`, `notificationAsync`, `selectionAsync`) and checks a switch first. All 29 files import it
   instead of `expo-haptics`. The switch is saved in AsyncStorage as `device.haptics`, and screens read it
   with `useSyncExternalStore` (same pattern as Pretend I'm offline).
6. **feel → Motion:** "Match my phone". Reanimated already skips animations when the phone asks for less
   motion (default `ReduceMotion.System`, checked in `node_modules`). It reads the setting once when the
   app starts, so a change applies the next time den. opens. The row's subtitle shows which you're getting.
7. **account → Sign out** (tap twice, `ConfirmRow`, now without an icon, like the design), then **Sign out
   everywhere** on its own card below (same row, `scope: 'global'`, see "Sign out everywhere" above).
8. **developer** (dashed card, `__DEV__` only): Pretend I'm offline, Expire my status in 1 minute, Restart
   onboarding. Restart onboarding used to show in release builds too; now the whole section is dev-only.
9. **Footer:** `den. <version> · made in Waterloo`, the version from `app.json` (`expo-constants`).

- **Key techniques:** one wrapper module as a single switch for a device API; `useSyncExternalStore`
  for a setting that lives outside React; checking a library's real default in its source instead of
  guessing.

### Help, terms, mute and open source (built 2026-12-23)
- **Help** (`/help`): `mailto:` drafts for feedback, a bug or a report, ending in version + phone model (visible, so
  it can be deleted). `src/lib/support.ts`; falls back to copying the address if no email app opens. On web it sets
  `window.location`, because `Linking.openURL` would leave an empty tab.
- **Terms** (`site/public/terms.html`) and privacy open in the browser. Welcome says "By continuing, you agree…".
- **Mute on the roommate page:** same `ping_mutes` rows and `setMuted()` as Notifications. No migration.
- **Notifications fix:** roommates + quiet no longer dim when Status pings and Plans are both off. Pokes ignore
  those switches, so mute has to stay reachable.
- **Open source** (`/licenses`): the script reads package names out of the export's source maps (what really
  ships, including libraries used by libraries), then each one's licence file. Same texts are stored once.
  Not covered: libraries that Android libraries pull in through Gradle.

### Notification settings (Push step B4, built 2026-12-10)
Settings → Notifications (`src/app/notifications.tsx`) and its Quiet hours page (`src/app/quiet-hours.tsx`),
built to `design/Settings — notifications@2x.png`, `Notis extended.png` and `Settings — quiet hours@2x.png`.
Decisions and reasons: section 8, "Step B4".
- **Stored per account, not per phone:** `notification_prefs` (one row, only mine) and `ping_mutes`
  (0021). Change them on the web and the phone follows. No row = all defaults, so people who never open the
  page keep getting every ping.
- **The page:** phone-off card (only when this phone isn't allowing notifications: "Turn on" if Android can
  still ask, else "Open phone settings" → `Linking.openSettings()`), then everything below dimmed and
  untappable · master "Status pings" (off dims every group below) · "ping me when someone is…" (6 switches
  with their dot colours) · "roommates" (off = muted: avatar fades, "Muted") · "quiet": Sleep time and
  Quiet hours → page · footer note.
- **Quiet hours page:** switch + summary ("11:00 pm – 8:00 am · school nights"), From / Until cards that
  open a button picker under them (`QuietTimePicker.tsx`), S M T W T F S ("the night it starts"; the last
  one can't be unpicked), the "skipped, not saved for morning" note, "Uses your phone's time zone (Toronto)".
- **State:** `src/state/NotificationPrefs.tsx` (`useNotificationPrefs()`): device copy first, then the
  database; refreshed each time the page opens. Saves are optimistic and run **one at a time, in order**
  (so fast on/off/on taps can't land out of order); a failed save puts the switch back (only if nothing newer
  changed it) and the page buzzes + toasts. Times wait 700 ms after the last tap and save together
  (`changePrefs(patch, delayMs)`); leaving the page saves anything still waiting (`flushPrefs`).
- **Time zone:** `phoneTimeZone()` (`expo-localization`'s `getCalendars()[0].timeZone`, falling back to the
  browser's `Intl`) goes along with every save, and on each app open if I have a row and it changed.
- **Phone permission:** `src/lib/usePushPermission.ts`: one shared answer, re-checked whenever den. comes
  back to the front; a new "granted" saves the push token straight away.
- **Pieces:** `SubPage.tsx` (back button + title + fading see-through page, the Profile pattern pulled out),
  `Dim.tsx` (fade a group to 40% and stop taps), copy in `src/lib/notificationCopy.ts`.
- **Key techniques:** "no row = defaults" with `coalesce` on the server; a promise queue to keep saves in
  order; a debounced batch with an "oldest before-value wins" rollback; RLS that only ever looks at
  `user_id = me`, so a row about you that someone else owns is invisible.

### Ping faces + Poke (built 2026-12-18)
Design: `0025_quiet_and_poke.sql`, `supabase/functions/poke/`, `supabase/functions/_shared/expo.ts`.
- **Faces:** a status ping from someone with a **photo** carries it as the notification's picture
  (`richContent.image`; Android shows it as the thumbnail on the right, bigger when expanded). `send-pings`
  makes one 1-hour signed link per ping (`photoLink()`). No photo (emoji / initial), or the link fails →
  text only, den.'s icon. The small status-bar icon is always den.'s: Android requires the app's own.
- ⚠️ **Privacy:** the photo link in a ping (and a poke) passes through **Expo and Google (FCM)**, and
  **anyone holding it can open the photo for 1 hour**. It's the same photo your suite already sees, but
  outside our own servers for that hour.
- **Poke:** the outline button on a roommate's page (replaced the pretend "Nudge when awake / Say hi"
  button). App → `poke` Edge Function → Expo, straight away (no queue). The app sends only `{ to }`;
  the sender is whoever the sign-in token belongs to; `poke_targets` refuses anyone outside your suite and
  yourself. Muted → nothing sent, but the answer is still "ok" (you can't tell). Toasts: "Booped Jordan." /
  "Couldn't boop Jordan. Try again." / offline line. One poke in flight at a time; **no cooldown**.
- **Loud vs quiet:** `private.is_quiet_now` (shared with status pings). Awake → channel `pokes` (HIGH:
  sound + pop-up), priority `high`. Quiet → channel `pokes-quiet` (LOW: shade only, no sound, no
  vibration), priority `normal`. Two channels because Android takes sound from the channel, not the
  message, and a channel's sound can't change after the phone creates it.
- **Copy:** "Erin poked you." + a random line (`poke/copy.ts`: "Boop.", "That's it. That's the poke.", …).
  Changing it = redeploy `poke`, no app update.
- **Tap:** opens the poker's page (`PingTapOpener`, `type: 'poke'`). Pokes are NOT cleared from the shade
  when den. opens (status pings are): a poke stays until it's seen.
- **Tests:** `rls_check.sql` 445–471, `node supabase/tests/poke_check.mjs` (15), `send_pings_check.mjs`
  20–23 (`photoLink`). 0025 also run on PGlite with the old quiet scenarios: unchanged.

### Calendar import (in progress, started 2026-12-20)
Spec and 6-task plan written 2026-12-20. Goal: each person's phone calendar fills their roommate page
(the Tomorrow list and the Free-this-week grid) instead of fake data.
- **Task 1 done: the schedule maths** (`src/lib/calendar/types.ts`, `schedule.ts`). Pure functions, no screen,
  no database yet:
  - `effective(row)`: what an event is after the user's edits. Override wins; a `null` title (calendar shared as
    "Busy" only) shows as "Busy".
  - `buildTomorrow(rows, now)`: tomorrow's events in time order (an event belongs to the day it **starts**), plus
    "Open · Free" rows for gaps of 60 min or more, only between 8:00 and 23:00, and only **after** an event
    (the list starts at the first event, as in the design). Times like the design: `1:00`, no am/pm.
  - `buildWeekGrid(rows, now)`: Monday → Sunday, AM 6–12, PM 12–17, Eve 17–23. A slot is free unless a Busy or
    Team event overlaps it; Free events never block. An event touching the edge (ends exactly 12:00) doesn't
    count for the next slot.
  - **Daylight saving:** day boundaries are made with `new Date(year, month, day, hour)` (local), never by adding
    24 hours, because a DST day is 23 or 25 hours long. Checked by running the tests with
    `TZ=America/Toronto` and `TZ=Europe/London`.
- **Team kind:** a 4th tag next to Busy / Free / Plan for group activities (practice, club). Colour in
  `theme.ts` → `kindColors.team` (see "Calendar block colours" in 7. Decisions log → Calendar).
- **Types moved:** `BlockKind` and `TimeBlock` now live in `src/lib/calendar/types.ts`; `src/data/mock.ts`
  re-exports them until its fake schedules are deleted (Task 4). Alex's fake "Practice" is now Team so the tag
  can be seen.
- **Test:** `node scripts/test-calendar-schedule.mts` (24 checks).
- **Task 2 done: the merge rules** (`src/lib/calendar/merge.ts`). Pure, no database yet:
  - `toRow(event, mode)`: one phone event → the row it should be. `null` for an `off` calendar or an all-day
    event. Mode `busy` → `title: null` (the title never leaves the phone). Kind `team` if the calendar is set to
    team **or** the event has invited guests, else `busy`.
  - `planSync(phone, sources, stored)` → `{ insert, update, remove }`. Rows are matched by `source_key` (the
    phone's event id). This is a **diff**: work out the smallest set of changes, rather than delete everything
    and re-add it, which would lose edits and make roommates' screens flicker.
  - Patches only hold the fields that changed, so an unchanged calendar costs zero database writes.
  - Times are compared as moments, not text: Postgres sends `…+00:00` where JavaScript writes `…Z`.
  - Odd input: the same event twice on the phone → inserted once; two stored rows with one `source_key` → the
    extra is deleted (the Task 3 table will also forbid that with a unique rule).
- **Test:** `node scripts/test-calendar-merge.mts` (28 checks).
- **Task 3 written: the database tables** (`supabase/migrations/0027_calendar.sql`; ⏸ the user runs it).
  - `calendar_sources`: one row per phone calendar + its sharing mode (`off` / `titles` / `busy` / `team`).
    **Only its owner can read it**: suitemates never learn which calendars you have or keep off.
  - `calendar_events`: one row per shared event. The phone's half (`starts_at`, `ends_at`, `title`, `kind`) and
    the user's half (`title_override`, `kind_override`, `removed`) are separate columns. `unique (user_id,
    source_key)` so one phone event can't be stored twice.
  - **Rules (RLS):** you read / add / change / delete only your own rows; add or change only while in a suite
    (same as `locations`). Suitemates may **read** your events where `removed = false`, nothing else. `user_id`
    has no update grant, so a row can't be handed to someone else.
  - **Cap:** trigger `calendar_events_limit_size` refuses event 501 (`calendar_full`), same shape as the shopping
    list cap: it locks your profile row first so two imports at once can't both slip in as number 500.
  - **Tests:** `rls_check.sql` 485–525 (41). Run on PGlite first: 37 FAIL without 0027, all PASS with it.
- **Task 4 done: real schedules on the roommate page** (`src/lib/calendar/events.ts`).
  - `loadEvents(userId)` → that person's rows in time order, or `null` if it couldn't load. No suite filter: RLS
    already limits it to suitemates and hides their removed rows; my own call returns removed rows too.
  - `editEvent(id, patch)` / `removeEvent(id)` → write only `title_override`, `kind_override`, `removed`
    (the columns imports never touch). They ask for the changed row back, so "0 rows" counts as a failure.
  - `useRoommateEvents(userId)` → `null` while loading, then rows; reloads on screen focus
    (`useFocusEffect`). A failed reload keeps what's on screen.
  - The page: rows → `buildTomorrow` / `buildWeekGrid`; no non-removed rows → one "No calendar yet." card.
    Mock `schedules` / `getSchedule` / `Schedule` / `WeekRow` deleted; `WeekGrid` takes the `WeekGrid` type.
- **Task 5 built: reading the phone + importing** (⏸ needs the new dev build to try on a phone).
  - `device.ts` (phone) / `device.web.ts` (website: always "no", empty lists). `hasCalendarPermission()` never
    shows a popup; `askCalendarPermission()` does. On Android both use React Native's `PermissionsAndroid` for
    `READ_CALENDAR` alone (see the decision below).
  - `phoneRead.ts` (pure, tested): raw events → `PhoneEvent`s. Builds the key, skips cancelled and zero-length
    events, trims titles to 80, turns colours into `#RRGGBB`, and picks the dates (`importWindow`: this Monday
    00:00 → 15 days on, built from calendar days so DST can't shift it).
  - `sync.ts`: `importNow` = permission? → my sources + rows → read the phone → `planSync` → deletes, then
    updates (10 at a time), then inserts (`upsert` with `ignoreDuplicates` = `ON CONFLICT DO NOTHING`, so two
    imports racing can't fail on the unique key). Over 500 → keeps the soonest. Only one import runs at a time
    (a second call shares the first one's answer). `maybeAutoImport` runs it at most every 10 min
    (`den.calendarImportedAt` in `deviceCache`), from `<CalendarAutoImport />` in `_layout.tsx` on open and on
    each return to the front. `resetCalendar` waits for a running import, then deletes all my
    calendars, links and events (since 2026-12-25; no import after).
  - Settings → developer → **Import calendar now** (dev builds, phones): asks permission, shares every phone
    calendar as `titles` if none is shared yet, imports, shows "3 new, 0 changed, 0 gone." Task 6 replaces it.
  - **Test:** `node scripts/test-calendar-device.mts` (23 checks; also run with `TZ=America/Toronto` and
    `TZ=Europe/London`).
- **Task 6 done: Settings → Calendar** (`src/app/calendar.tsx`, route `/calendar`, a see-through
  `transparentModal` like Notifications, built on `SubPage`). The dev row "Import calendar now" is gone.
  - **Diagnostic (2026-12-25):** Settings → developer → **What's on my phone's calendar?** (`describePhoneCalendars` in
    `device.ts`, dev builds, phones): per calendar, den.'s mode, visible / synced, and Android's events for today and
    tomorrow. Each calendar is read on its own so one failure can't hide the rest. Screen only, never logged.
- **Decision (2026-12-25): read Google Calendar from Google's API, not Android's calendar storage.** On the user's
  phone, events visible in Google Calendar never reached Android's storage (permission on, calendars synced and visible,
  "Share Google Calendar data with other apps" on). Exact cause unknown, and den. can't fix it from outside. This
  reverses the 2026-12-20 choice, which avoided Google's review of the "sensitive" calendar permission; the user
  accepted the review, to be done once the feature is finished. Until then: an "unverified app" warning and at most 100 new users.
  - **Step 1 (a try-out row, since removed; it showed the missing events, 2026-12-25):** `google.ts` asks for `calendar.calendarlist.readonly` +
    `calendar.events.readonly` through the sign-in library already in the build (no new native code). The access token
    stays on the phone: no refresh token, nothing on den.'s server. `googleRead.ts` is pure, with `get` handed in.
    `singleEvents=true` makes Google expand repeats. A calendar that fails gives `null`, never an empty list
    (an empty list would later mean "delete these").
  - `configureGoogle(scopes)` re-configures the library when the scopes change, so signing in to den. never asks for calendar access.
  - **Needs:** the Google Calendar API switched on in the `den-app` Google project.
  - **Step 2 (in the real week):** a third kind of calendar, key `google:<hash>`, next to phone numbers and `link:`. No migration.
    - Keys are hashes (cyrb53) because a Google calendar id is often an email address, and roommates can read each event's `calendar_key`.
    - `connectGoogle` / `refreshGoogleList` make the list match the account (`planGoogleList`): new calendars copy the phone
      copy's mode or `modeForNew`; the phone's copies of that account go. `withoutGoogle` stops them coming back.
    - `carryEdits`: a new row takes over `removed` / overrides from the row it replaces (same times + name). Carried rows are
      saved BEFORE old ones are deleted, and old phone rows wait until every shared Google calendar was read.
    - Imports and list changes run one at a time (`inLine` in `sync.ts`): Google's library rejects two calls at once.
    - Auto-import: on open, on every return, and every 30 s while open on a phone (was: at most every 10 min). Pasted links still every 10 min. `eventsChanged()` makes open screens reload.
    - `phoneMissed`: Import no longer says "Up to date." when the phone's calendar couldn't be read but a link could.
    - The connected email is kept in `deviceCache`, on this phone only. Another phone or a reset = connect again.
    - Home says "Nothing on yet." (not "No calendar yet.") when a calendar is shared but has no timed events (`connected` on `SchedulePreview`). Roommates still see "No calendar yet.": they can't read my calendar list.
    - Skipped: all-day, declined, cancelled and "working location" events.
  - **Checked on every launch and refresh:** opening den. (or reloading the website) and pulling down on Home run a full
    import, pasted links included. Pull-to-refresh waits at most 4 s for it; the week redraws when it's in.
  - **Google Calendar on the website (2026-12-25, user's decision; the review waits for it).** A browser's permission lasts
    about an hour, so den.'s server keeps the long-lasting one (a refresh token), encrypted with a key that isn't in the
    database, and gives the browser a short-lived access token. The browser asks Google itself with the same `googleRead.ts`,
    so the server never sees an event. Turned down: browser-only (reconnecting all the time).
    - **Step 1, `0032_google_calendar.sql`:** `google_calendar_access`, locked like `calendar_links`: no permissions for
      anyone, three service_role-only functions (`save_` / `google_access` / `forget_`). rls_check 686–708.
    - **Step 2, the server function `google-calendar`** (`supabase/functions/google-calendar/`, JWT verification on).
      `connect` swaps Google's one-time code (with PKCE) for the lasting permission; `access` answers with a pass of about
      an hour; `disconnect` deletes the saved permission, then cancels it at Google. `seal.ts` locks, `google.ts` asks
      Google, `request.ts` decides. The lasting permission never goes into an answer or a log.
      - **Locked with AES-256-GCM** (Web Crypto, no library). The owner's id is mixed in, so a locked permission copied to
        another person's row doesn't open. The key is the secret `GOOGLE_CALENDAR_KEY`, different per project. Lost or
        replaced key = everyone on the website connects again.
      - **Disconnecting on the website also cuts off Android.** Google cancels a permission for the whole `den-app`
        project ("all clients registered under that project"). So connecting again, or connecting without a suite, never cancels
        the old permission: it's only dropped.
      - **`notAllowed` only when Google really says so** (`invalid_grant`, `admin_policy_enforced`, a missing permission).
        Google being down is `retry`, so a bad minute never asks people to reconnect.
      - **Return addresses are a fixed list of two** (`REDIRECTS` in `request.ts`): `https://den.ericzhong.ca/app/calendar`
        and `http://localhost:8081/calendar`. Google Cloud must list the same two.
      - ⚠️ Google's web-server guide doesn't mention PKCE for this kind of client. The first real connection (step 3) proves it.
    - **Step 3, the website's button (2026-12-25).** `googleReturn.web.ts` leaves for Google's page and reads the answer;
      `googleServer.ts` finishes connecting and gets passes (kept in memory only); `sync.ts` does the rest, the same way for
      phone and website. Asks for `openid email` + both calendar permissions, `access_type=offline`, `prompt=consent`
      (without those two Google sends no lasting permission), PKCE and `state`.
      - **The answer is read before Supabase starts** (`supabase.ts` imports `googleReturn` first): supabase-js would take
        `?code=` or `?error=` for its own sign-in. The router read the address too, so the page also clears it there.
      - The website now checks Google every 30 s while open, like the app. With only pasted links, it still checks every 10 minutes.
    - **Decision (2026-12-25, user's): several Google accounts, each its own list,** instead of one account at a time.
      `0033_google_accounts.sql`: `calendar_sources.account` (the email, only you can read it), and one saved permission per
      person AND account (5 at most). rls_check 686–716.
      - One account's check never touches another's calendars (`planGoogleList` only removes its own).
      - A calendar two accounts can see is listed once, under the first. Disconnect that one, and the other lists it next time
        it's checked, shared the way your others are (`modeForNew`), not with its old choice.
      - The Android app also reads accounts connected on the website, through the server. Its own sign-in tool holds one
        account, so a second one is added on the website.
      - Google calendars listed before 0033 have no account; the phone fills it in on its next check (`adopt`).
      - Reset and Disconnect tell the server first. If it can't be reached, nothing has changed and you can try again.
      - **Order matters when releasing:** 0032, 0033, secrets, function, and only then the website and `eas update`. The new
        app reads the new column, and without it no calendar list loads.
    - **Not done:** deleting your account deletes the saved permission, but doesn't cancel it at Google yet.
  - **Before the review:** the privacy page describes Google Calendar (Android and website, done 2026-12-25); then list both scopes under Data Access.
  - **Test:** `node scripts/test-calendar-google.mts`.
  - Screen state comes from one `Access` value: `checking` / `granted` / `ask` / `denied` / `web`. It's re-checked
    on focus and on every `AppState` → `active`, so allowing Calendar in the phone's settings and coming back
    flips the page by itself (no "Refresh" button).
  - Opening the page with access granted calls `addSources(..., mode: 'off')` for every phone calendar.
    `addSources` ignores calendars that already have a row, so this only ever adds new ones, never resets a mode.
  - Mode change: optimistic (`setSourceMode` in `sync.ts`, rolled back on failure), then `importNow` so
    roommates see it at once. Event edits are optimistic too (`editEvent` / `removeEvent` / new `restoreEvent`).
  - New pure helpers in `schedule.ts`: `upcomingDays(rows, now)` (today + 6 days, by local day, removed rows
    kept) and `timeRange(row)`. 5 new checks in `test-calendar-schedule.mts`.
- **Follow-up (2026-12-20): calendar moved to Profile, with a "what your suite sees" preview.** The user found
  the page confusing: it listed raw events but never showed the result. Now:
  - `SchedulePreview` (`src/components/calendar/`) draws Tomorrow + Free this week from my rows, using
    `toSchedule` (moved from the roommate page into `schedule.ts`, so all three places share it) and the
    roommate page's own `TomorrowCard` / `WeekGrid`. Empty → the "No calendar yet." card roommates see.
  - Profile: preview (`useRoommateEvents(me)`, reloads on focus) + a Calendar row (shared count, moved from
    Settings with `useSharedCalendarCount`). Settings → Privacy lost its Calendar row.
  - "your calendar.": the preview at the top reads the page's own optimistic `events` state, so edits show
    before the save finishes. `SubPage` fallback is now `/profile`.
  - Testing gotcha: `/calendar` is a `transparentModal` over Profile, so in a Playwright check both previews are
    "visible"; pick the right one by index.
- **Follow-up (2026-12-20): weeks run Sunday → Saturday, a "now" marker, and a detailed week sheet.**
  - `weekStart(d)` (Sunday 00:00) replaces the Monday maths in `buildWeekGrid`; `importWindow` starts Sunday too,
    otherwise the Sunday column would stay empty Monday–Saturday. No migration: old rows just age out.
  - `weekPlace(now)` → `{ day, part, at }` for the grid's >─── marker. `buildWeekDays(rows, now)` → 7 days of
    events in minutes since midnight, split at midnight, with `lane` / `lanes` for overlaps (greedy lanes per
    overlapping group, like most calendar apps).
  - New route `/week/[id]` (`transparentModal`, a `Sheet size="full"`). Reads `useRoommateEvents(id)`, so it's
    the saved rows, not the calendar page's unsaved edits.
  - Gotcha: the sheet rebuilds its events every draw, so "which block is tapped" compares day + times + title,
    not object identity (identity broke the outline after the first re-render).
  - Tests: Monday-indexed checks rewritten for Sunday; new checks for `weekStart`, `weekPlace`, `buildWeekDays`
    (overlaps, past-midnight, removed).
  - Shared pieces changed: `HoldToConfirmRow` / `ConfirmRow` got `resetWhenDone` (Reset keeps you on the page;
    before, the row only ever ran actions that leave it, so it stayed on "Resetting…"). `SubPage` got an
    `overlay` slot for sheets. `TomorrowCard` exports `KindTag`, so the Busy / Free / Team tags look identical.
  - Keyboard: the event sheet's rename box sits low on the screen. Android's keyboard covers it without moving
    anything (edge-to-edge), so a spacer at the bottom of the sheet grows with Reanimated's
    `useAnimatedKeyboard()`. ⚠️ Reanimated 4 marks that hook *deprecated* in favour of
    `react-native-keyboard-controller` (a native module, so only with a new build). It still works; swap it
    if it ever breaks or goes away. Untested on a phone yet.
- **Calendar by link, step 1 (2026-12-22): phone imports ignore linked events.** Calendars added by pasting a
  link will be saved with a `calendar_key` starting `link:` (phone calendars use Android's number, like `7`).
  - Problem 1: `planSync` deletes every stored row it can't find on the phone, which would be every linked event.
    Fix: `runImport` hands it `phoneRows(stored)` only.
  - Problem 2: `expo-calendar` turns each calendar id into a number (`toLong()`), so one `link:` key makes the
    whole read throw, and den. would report "no permission". Fix: `phoneKeysToRead(sources)` leaves links out.
  - The "room under 500" sum still counts all rows, because the database's limit does.
  - **Checked on the real server (2026-12-22):** a Supabase function can look up a site's addresses before opening
    it (`Deno.resolveDns`, A and AAAA) and can read where a redirect points (`redirect: 'manual'`). The link
    safety checks need both. Tested with a throwaway function, since deleted.
  - Tests: 5 new checks in `test-calendar-merge.mts`. JavaScript only, so it reaches phones as an update, no build.
- **Calendar by link, step 2 (2026-12-22): where links are saved** (`supabase/migrations/0028_calendar_links.sql`;
  run on the real database 2026-12-22, all checks PASS). Nothing uses it until the server function (step 3).
  - `calendar_links` has row security on, no rules and no permissions, so the app can't reach it at all. The server
    gets in only through two `security definer` functions: `add_calendar_link` and `calendar_links_to_read`.
  - `add_calendar_link` saves the calendar (Not shared) and its link together, and answers `ok`, `no_suite`,
    `duplicate` or `full`. It locks the person's profile row, so two adds at once can't both become link 10.
  - **Gotcha:** when a table's check refuses a row, Postgres puts the whole row in the error (and so in the logs). The
    function checks the link first and only says `bad_link`, so a link never lands in a log.
  - **Tests:** `rls_check.sql` 523–553 (31; Erin's account deletion moved from 523 to 550). Practised on PGlite
    first, with the undo: old calendar rows, rules and permissions were identical before and after.
- **Calendar by link, step 3 (2026-12-22): the server function `calendar-link`** (`supabase/functions/calendar-link/`,
  JWT verification on, like `poke`). The app calls it from `links.ts` (step 4).
  - **Requests:** `check` / `add` (with a link) and `read` (my saved, shared links). Unknown fields, a window over 16
    days, or one starting more than 8 days from now → 400. The person always comes from the sign-in token.
  - **Answers** are status 200 with `{ ok: false, reason }` when the link is the problem. `read` answers per calendar:
    `ok`, `stopped` (gone, or not a calendar any more) or `retry`. It never saves events; the app will.
  - **Opening safely (`safeOpen.ts`):** the risk is called **SSRF**: tricking a server into opening something only it
    can reach. So: `https` on the normal port, every address of the site must be public, checked again at each
    redirect (3 at most). 10 s in total, 5 MB counted while reading. All refusals say `retry`, so the answer doesn't
    reveal which private addresses exist.
  - **Known gap:** a site could change its address between our check and the opening (**DNS rebinding**). Deno's `fetch`
    can't be told which address to use. It would only ever get calendar events back, never a page.
  - **Dead links, checked on the real sites:** Google answers 404, Apple 400, Outlook redirects to
    `errorFE.aspx?httpCode=404`. All three become `gone`.
  - **Reading (`readCalendar.ts`):** `ical.js` parses and steps through repeat rules; UNTIL, EXDATE, moved repeats and
    zones are ours. Gotchas found:
    - One hostile rule can loop forever *inside* one `next()`, also in a time zone's rules. `countedIterator` counts
      the inner loops (50,000 per file).
    - A daily class from 2010 would use thousands of steps, so `jumpAhead` starts near today, whole rounds later.
    - `ical.js` compares UNTIL as if all zones were the same, which can lose the last repeat. We check it ourselves.
    - It searches the whole file for the zone of every time (10 s for 30,000 events). `rememberZones` does it once.
    - Its rules for "week 12 of the year" find nothing, so we answer `retry` instead of "no events".
  - **Logs:** counts and codes only. `fetch` puts the link in its error messages and `ical.js` puts calendar lines in
    its own, so no message is ever logged.
  - **Limit to know:** Supabase allows about 2 s of computing per request. Ten huge calendars at once could hit it; the
    app would then keep the saved events and say it couldn't check.
  - **Not handled:** a change with `RANGE=THISANDFUTURE` moves only that one repeat (Google and Apple split the series
    instead of using it).
  - **Tests:** `node supabase/tests/calendar_link_check.mjs` (128), with sample files in `supabase/tests/calendars/`.
    `index.ts` was also run in Deno on the PC, with a pretend Supabase and Google's public holiday calendar.
- **Calendar by link, step 4 (2026-12-22): adding and importing on the website.** No new libraries, no new build.
  - `links.ts`: `checkLink`, `addLink`, `readLinks`, `removeLink`. The pasted link goes to the server and nowhere else:
    not into a log, the device's saved data or an error.
  - `runImport` (`sync.ts`) reads the phone (Android, with permission) and the links at the same time, then makes one plan.
    Only calendars that were really read are compared (`linkRowsToCompare`), because anything compared and not found
    is deleted. Calendars that are off or removed are compared too, so their events go even if the link is dead.
  - Opening links can take 10 s, so settings and saved events are loaded **after** that. Otherwise a calendar removed
    meanwhile on another device would get its events back.
  - `importAfterChange` waits for a running import and then starts a new one. `importNow` shares the running one, which
    may have started before your change.
  - `titlesToClear`: a dead link's rows aren't compared, so switching it to "Busy" would have left its event names
    visible to roommates. This clears them.
  - How each link did is kept on the device (`den.calendarLinkStates`), so the page can say so after an automatic import.
  - `pasteOnWeb()` is the first thing in the tap (iPhones only allow it then). The sheet opens without waiting for the
    answer, and only something that looks like a link goes into the box.
  - `SheetDialog.tsx`: Escape closes the sheet, and keyboard focus moves in and back out (website).
  - **Tests:** 11 new checks in `test-calendar-merge.mts`, plus a browser run with a pretend server at phone and desktop
    width: every error, one dead link of two, server down, reset, removing mid-import, keyboard only, reduced motion.

### Plans (built 2026-12-22)
Pick roommates, find a time on a shared calendar, ask them, see who's in.
- **Task 1 written: the database** (`supabase/migrations/0029_plans.sql`; run on the real database 2026-12-22, all checks PASS). No new libraries.
  - **Invite-only reading.** The rules on `plans` and `plan_people` would each need to read the other table and loop
    forever, so both ask `private.my_plan_ids()` (`security definer`). Everyone else gets `suite_plan_busy()`: who and
    when, nothing more. Known limit: two people busy at exactly the same times hints that they're together.
  - **Functions only, no direct writes ★.** Changing a plan touches several rows and has many rules. One function per
    action keeps each rule in one place, and it all saves or none of it does.
  - **Live updates by stamp.** Realtime can't check rules on deleted rows, so the app listens to `plan_changes` (one row
    per suite) and fetches again. It stamps once per save, not once per guest.
  - **Two people at once ★.** `answer_plan` locks the plan row, then compares the time on your screen with the saved one
    (`plan_moved`). Everything locks in the same order (person's place in the suite, then the plan), so two actions
    don't end up waiting for each other.
  - **Gotcha:** when the last person leaves, the suite is deleted and its plans with it. Stamping then would point at a
    suite that's gone and block the delete, so the stamp looks for the suite first.
  - **Tests:** `rls_check.sql` 554–626 (73). Practised first on PGlite with every real migration: 149 extra checks (undo
    and re-run too), and 8 versions broken on purpose, each caught. Two-connection races on real Postgres: 13 checks.
- **Task 2 built 2026-12-22: tickets on Home** (`src/state/Plans.tsx`, `src/lib/plans/`, `src/components/plans/`,
  `src/app/plan/[id].tsx`). No new libraries, no new app build.
  - **Optimistic answer as an overlay ★.** My unsaved answer is kept apart from the fetched plans and laid over them when
    drawing. A failure just removes it: nothing to restore, and a fetch landing mid-save can't knock it off.
  - **Fetches can't go backwards.** Each has a number, and an older answer never replaces a newer one. One that started
    before my own save finished is thrown away and asked for again.
  - **The screen sends the time it was showing** (`seen_starts`, `seen_ends`), so `plan_moved` can catch a change.
  - **`suite_plan_busy` failing fails the whole fetch,** so nobody ever looks free just because we couldn't ask.
  - **Gotcha:** the answer buttons are a neighbour of their ticket, not inside it. On web, a layout animation stretches
    anything that changes size.
  - **Tests:** `scripts/test-plans.mts` (21), plus a browser run with a pretend server and live line at phone and desktop
    width: both answers, no signal, `plan_moved`, cancelling, a plan cancelled while open, a link to a plan I'm not in,
    6 faces, a 40-character name, reduced motion, keyboard.
- **Task 3 built 2026-12-22: making a plan** (`src/app/plan/new.tsx`, `src/lib/plans/pick.ts`, `WhatStep`, `WhenStep`,
  `DayCalendar`, `usePeopleCalendars`). No new libraries, no new app build.
  - **All the time rules are pure functions** (`pick.ts`), so they're tested without a screen. Times are built from clock
    hours (`new Date(y, m, d, 0, minutes)`), never by adding hours to midnight: the day the clocks change that's an hour off.
  - **One calendar request per person ★.** Supabase returns at most 1000 rows per request. One shared request could cut
    someone off, and they'd look free. They run in parallel and start when a face is picked.
  - **"Free" needs proof.** Each person is `shared`, `none` or `failed`. Only `shared` counts as free. den. plans still
    show for the other two.
  - **Who gets the finger ★.** The block's drag blocks the sheet's swipe-down, and the scroll area waits for the block to
    fail (`requireToFail`). Anywhere else, scrolling works as normal.
  - **The dragging runs in plain JavaScript** (`runOnJS`), because the block only moves once per half hour. A short
    transition smooths the steps.
  - **Gotcha: `touchAction` on `<GestureDetector>` gets lost** (Gesture Handler 3.3, web) whenever the gesture's settings
    change, so fingers couldn't scroll. It's set on the gesture itself instead (not in the types).
  - **Gotcha: the worklets plugin can't read `{...shared}` inside a gesture hook.** The options are written out.
  - **Gotcha: react-native-web only lets the space bar press buttons,** not checkboxes. `src/lib/pressed.ts` uses a button
    with `aria-pressed`.
  - **Gotcha: a tap needs `maxDistance`,** or a long swipe in a browser counts as a tap.
  - **Tests:** `scripts/test-plans.mts` (70), plus a browser run at 360, 393 and 1280 wide: mouse, touch and keyboard only,
    no signal, a double tap, a failed calendar, a plan cancelled while changing it, six people, an empty suite.
- **Task 4 built 2026-12-22: plans in schedules** (`src/lib/plans/slots.ts`, `src/lib/calendar/schedule.ts`, the roommate
  page, `SchedulePreview`, `/week/[id]`). No new libraries, no new app build.
  - **One adapter ★.** `planSlots(person, plans, busy)` turns plans into plain time slots. Each schedule function takes them
    as an optional last parameter, so old calls and tests didn't change. "When's good?" (`pick.ts`) uses it too, so the
    rule "only a yes takes up time" lives in one place.
  - **Privacy comes from the data, not the screen.** A plan I'm not invited to arrives from `suite_plan_busy()` with no
    name, so no screen could show it by mistake.
  - **`toSchedule` can give `week: null`:** a plan tomorrow but no calendar (see the decision below).
  - **Gotcha: two rows can read the same** ("Busy" at 7:00 twice), so Tomorrow's row keys also have a count.
  - **Gotcha: black on black.** A picked plan gets a white ring inside, and the "now" line has a thin white edge.
  - **Tests:** `scripts/test-calendar-schedule.mts` (17 new checks), plus a browser run at 393 and 1280 wide: the same
    evening seen invited and not invited, changing live on an open page, and people with no calendar.
- **Task 5 built 2026-12-22: pings** (`0030_plan_pings.sql`, `send-pings/planPings.ts` + `gather.ts`, `PingTapOpener`, a
  "Plans" switch). No new libraries, no new app build. Needs 0030 run, then `send-pings` deployed, then the app pushed.
  - **An outbox, filled by triggers ★.** The ping is saved in the same transaction as the change itself, so both happen or
    neither does. If the app called a function instead, closing den. at the wrong moment would lose the ping.
  - **Take, then read ★.** `claim_due_plan_pings` first deletes the due rows, then reads the plans in a second statement.
    In Postgres each statement sees the data as it was when that statement started, so one combined statement could ask
    someone for a time the host had just changed.
  - **Waiting on the sender.** If a row is being sent while the host moves or cancels, the trigger waits (`for update`), then
    knows that person was told the old thing and queues "moved" or "cancelled".
  - **At most once.** A claimed ping that Expo can't take is lost, not retried (same choice as status pings).
  - **Two kinds, one run.** `gather.ts` collects each kind on its own, so one failing never stops the other.
  - **Mute and quiet hours count for plans too,** so those settings only grey out when status pings *and* Plans are off.
  - **Gotcha: time zones.** Days and times are worked out in the plan's zone. Postgres accepts a few zone names JavaScript
    doesn't; such a ping is skipped, so it can't break everyone else's.
  - **Gotcha: a missing channel is loud.** If the phone doesn't have a ping's Android channel, expo-notifications uses a
    fallback with sound and a pop-up. So silent plan pings use `pokes-quiet`, which every version of den. already has.
  - **Started isn't over.** You can still be asked to, or told about, a plan that's under way (found in review: a tap one
    minute late said "Asked" and sent nothing).
  - **Known limit:** plan names pass through Expo and Google in the ping's text (`/privacy` says so).
  - **Tests:** `plan_pings_check.mjs` (22), `rls_check.sql` 627–676, and on a practice Postgres: every queue rule, the undo,
    and host and sender acting at the same moment. Taps and the switch in a browser at 393 and 1280 wide.

### Dev tools
1. **Pretend I'm offline** (`src/lib/devNetwork.ts`): Supabase gets its own `fetch`. When switched on, every
   request waits 0.6 s and then fails like a phone with no signal. Switch it from Settings → developer
   or `FakeOfflineBadge.tsx`. Only in `__DEV__`, so it never ships.
2. **Expire my status in 1 minute** (Settings → developer): calls `extendMyStatus()` with an end time one
   minute away, so the "ran out" card can be tested without waiting. (Earlier versions of this file
   couldn't find the "expire-status button" `ROADMAP.md` mentions: this is it now.)
3. `[den] …` console warnings on failed calls, also `__DEV__` only.
4. `supabase/tests/rls_check.sql` and `realtime_check.mjs` (section 5).
5. ~~Push test row~~ (removed in push step B1, 2026-12-09). For `scripts/push-test.ps1`, copy the token
   from Supabase → Table Editor → `push_tokens` instead.

---

## 4. Database (Supabase Postgres, project `den-dev`)

### Tables
| Table | One row per | Main columns |
|---|---|---|
| `profiles` | person | `id` (= login id), `name` (1–30), `color` (7 keys), `updated_at` (0012), `avatar_emoji` (0014, null = initial), `avatar_path` (0016, null = no photo; must be in your own folder) |
| `suites` | suite | `name` (1–40), `code` (6 chars, unique), `created_by`, `members_changed_at` (0009), `home_lat/home_lng` (0011) |
| `suite_members` | person in a suite | `suite_id`, `user_id` (**unique** = one suite each), `role` (owner/member), `joined_at` |
| `statuses` | person | `status`, `ends_at`, `note`, `updated_at` (current status only, no history), `let_suite_know` (0018, default true; write-only: nobody can read it back) |
| `shopping_items` | list item | `suite_id`, `name` (1–80), `added_by` (set to null if that account is deleted), `done`, `done_at`, `deleted_at` (0003) |
| `suite_removals` | removed person | `user_id`, `suite_id` (no foreign key, so the note outlives the suite), `suite_name`, `removed_at` |
| `locations` | person | `lat`, `lng` (both or neither), `updated_at` (latest only) |
| `push_tokens` | phone | `token` (primary key, Expo format), `user_id`, `created_at`, `updated_at` (0017; no grants, only 3 functions) |
| `ping_queue` | person | `status` + `ends_at` (waiting to be announced), `send_after` (null = nothing waiting), `sent_status` + `sent_ends_at` (last actually pinged), `last_sent_at` (when, for the cooldown, 0024), `updated_at` (0018; app: no grants; `service_role`: none since 0023, it only gets in through 0019's `claim_due_pings`) |
| `notification_prefs` | person who changed a setting | `pings_on`, `ping_home` … `ping_hang`, `ping_plans` (0030, not under `pings_on`), `sleep_time`, `quiet_on`, `quiet_from` / `quiet_until` (`time`, from ≠ until), `quiet_nights` (`smallint[]`, 0 = Sunday), `time_zone` (IANA name Postgres knows) (0021; only my own row: read, insert, update; no row = defaults) |
| `calendar_sources` | (person, phone calendar) | `calendar_key` (the phone's id, ≤ 200), `name` (≤ 80), `color` (`#RRGGBB`), `mode` (`off`/`titles`/`busy`/`team`) (0027; owner-only, even for reading) |
| `calendar_events` | shared calendar event | `user_id`, `calendar_key`, `source_key` (phone's event id; unique per person), `starts_at` < `ends_at`, `title` (≤ 80, null = "Busy" only), `kind` (`busy`/`free`/`team`), `title_override`, `kind_override`, `removed` (tombstone) (0027; suitemates read non-removed rows; 500 per person) |
| `calendar_links` | pasted calendar link | `user_id` + `calendar_key` (starts `link:`; also the foreign key to `calendar_sources`, cascade), `url` (1–2000), `created_at` (0028; no grants for anyone, only 2 server functions; 10 per person, no repeats) |
| `plans` | plan | `suite_id`, `host_id` (both cascade), `title` (1–40, trimmed), `starts_at` / `ends_at` (30 min to 6 h apart), `time_zone` (the host's), `created_at` (0029; only invited people read it; no direct writes) |
| `plan_people` | (plan, person) | `answer` (`in` / `no` / null = hasn't answered); the host has a row too, always `in` (0029; same rules) |
| `plan_pings` | waiting plan ping | `kind` (`asked` / `moved` / `answered` / `cancelled`), `plan_id` (no link: "cancelled" outlives the plan), `to_user`, `from_user` (cascade), `title`, `starts_at`, `time_zone`, `send_after`; key = all four of plan, kind, to, from (0030; no grants for anyone, only `claim_due_plan_pings`) |
| `plan_changes` | suite | `changed_at`: "some plan here changed" (0029; the suite reads it, only triggers write it) |
| `ping_mutes` | (muter, muted) pair | `user_id` (who muted), `muted_id`, `created_at` (0021; only the muter can read / add / delete; only suitemates; cleared when either leaves) |
| `private.join_attempts` | wrong code guess | `user_id`, `attempted_at` (unreachable from the app) |
| `private.avatar_emojis` | allowed avatar emoji | `emoji` (primary key; 1,109 rows; unreachable from the app) |
| `storage.objects` (Supabase's) | stored file | `bucket_id`, `name` (= path). Our rules on it are in 0016. Bucket `avatars`: private, 1 MB, JPEG. |

### Migrations (`supabase/migrations/`)
Each one is pasted into the SQL Editor and run once. Already-run files are never edited: changes go in a new file.
| # | One line |
|---|---|
| 0001 | Everything to start: 5 tables, RLS on, `private.my_suite_id()`, `create_suite`/`join_suite`, owner handover trigger, column grants, every policy. |
| 0002 | Locks down Supabase's own `rls_auto_enable()` helper so only `postgres` can run it. |
| 0003 | Soft delete for the list: `deleted_at` + permission to set it. |
| 0004 | Realtime: adds `statuses` and `shopping_items` to the `supabase_realtime` publication. |
| 0005 | Security batch 1: no real list deletes, honest name lengths, 500-item list cap trigger. |
| 0006 | Private Realtime channel: one listen-only rule on `realtime.messages` for `suite:<my suite id>:*`. |
| 0007 | Security batch 2: owner-only `remove_member` (also resets the code) + `reset_suite_code`, 10 wrong codes per hour. |
| 0008 | `suite_removals` notes ("you were removed"), readable by you or your suite, live. |
| 0009 | `suites.members_changed_at` stamped on join/leave, `suites` added to live updates. |
| 0010 | `locations` table: rounded, server-timed, readable by your suite, wiped when you leave. |
| 0011 | `suites.home_lat/home_lng` + owner-only `set_suite_home()`. |
| 0012 | `profiles.updated_at` (server clock) + `profiles` added to live updates. |
| 0013 | Owner-only `rename_suite()`. Takes back the direct `update (name)` on `suites` and drops its policy, so nobody writes `suites` directly any more. |
| 0014 | Emoji avatars: `private.avatar_emojis` (the allowed list) + `profiles.avatar_emoji` (a foreign key to it) + permission to change your own. |
| 0015 | Puts 🖕 🍆 💦 back on the emoji list: den. doesn't censor emoji. |
| 0016 | Profile photos: private `avatars` bucket (1 MB, JPEG), upload/view/delete rules on `storage.objects`, `private.my_avatar_file_count()`, `profiles.avatar_path` + permission to change your own. |
| 0017 | Push tokens: `push_tokens` (no grants) + `save_push_token` / `forget_push_token` / `forget_all_my_push_tokens`. |
| 0018 | Ping queue: `statuses.let_suite_know` (write-only: `select` on `statuses` becomes column-level), `ping_queue` (no app grants; `service_role` may read + update only the 3 "sent" columns), trigger `statuses_queue_ping`. Nothing sends yet. |
| 0019 | Sending, part 1: `claim_due_pings(max_rows)` + `forget_dead_push_tokens(dead, checked_before)`, `service_role` only. |
| 0020 | Sending, part 2: `pg_cron` + `pg_net` on, `send_pings_secret` made in Vault (needs `project_url` added first), `private.kick_send_pings()`, cron jobs `send-pings` (30 s) and `send-pings-history-cleanup` (daily). |
| 0021 | Notification settings: `notification_prefs` + `ping_mutes` (own rows only), `private.is_time_zone()`, `private.in_quiet_hours()`, trigger `suite_members_forget_mutes`, and `claim_due_pings` replaced (same shape) to respect everyone's settings. |
| 0022 | Faster pings: one-row `private.ping_timing` (debounce 10 s, cron tick 5 s; was 30 / 30), trigger `ping_timing_reschedule` re-times the `send-pings` job via `cron.alter_job`, `queue_status_ping` reads its wait from the table. |
| 0023 | Push red-team clean-up (B7): takes back 0018's unused `service_role` rights on `ping_queue`. The sender now only gets in through `claim_due_pings`. |
| 0024 | Ping cooldown (B7 fix #2): `private.ping_timing.cooldown_seconds` (120, 0–1800), `ping_queue.last_sent_at`; `queue_status_ping` waits for `greatest(now + debounce, last_sent_at + cooldown)`; `claim_due_pings` (same shape) stamps `last_sent_at`. |
| 0025 | Ping faces + Poke: `private.is_quiet_now(person)` (Sleep time + Sleeping that hasn't run out, or quiet hours; one rule for pings and pokes), `claim_due_pings` re-made (uses it, also returns the sender's `avatar_path`), `public.poke_targets(sender, target)` (`service_role` only). |
| 0026 | Invite links: `public.peek_suite(code)` (signed-in only), the suite's name + members' first names, colours and emoji before joining; wrong codes share `join_suite`'s 10-an-hour limit. |
| 0027 | Calendar import: `calendar_sources` (owner-only) + `calendar_events` (suitemates read non-removed rows), trigger `calendar_events_limit_size` (500 per person). |
| 0028 | Calendar by link: `calendar_links` (no grants, no policies) + `add_calendar_link` / `calendar_links_to_read`, `service_role` only. |
| 0029 | Plans: `plans` + `plan_people` (invited people read, nobody writes), `plan_changes` (live stamp), `create_plan` / `update_plan` / `answer_plan` / `cancel_plan` / `suite_plan_busy`, trigger `suite_members_drop_plans`. |
| 0030 | Plan pings: `plan_pings` + 5 triggers that fill it, `claim_due_plan_pings` (`service_role` only), `notification_prefs.ping_plans`, `kick_send_pings` looks at both queues, nightly cron job `plans-cleanup`. |
| 0031 | Approximate spots: `locations.approx`; the rounding trigger uses 2 decimals (~1 km) when it's on, 4 when it's off. |

### The RLS + GRANT approach ★
The app talks **straight to the database**, so the database itself is the bouncer. There are two locks,
and both must say yes:
1. **GRANT** (which table/columns at all): everything is revoked first, then granted to `authenticated`
   only. Nothing goes to `anon` (signed out). Grants are **column-level**, for example
   `grant update (name, color) on profiles`, so nobody can rewrite `id`, `added_by` or `updated_at`.
2. **RLS policy** (which rows): mostly "my own row" (`auth.uid()`) or "my suite"
   (`private.my_suite_id()`).

Supabase project settings make this strict: RLS turns on automatically for new tables, and automatic API
access is **off**, so a forgotten grant means "permission denied" (safe), never "open".

Things that aren't allowed directly at all go through **RPC functions** that check everything themselves:
joining, creating, removing, resetting the code, setting home, renaming the suite, and everything about plans.

### Functions
| Function | What it does |
|---|---|
| `private.my_suite_id()` | Returns the asker's suite id. Used by almost every policy. `security definer`, to avoid a policy checking itself in a loop. |
| `private.my_owned_suite_id()` | Same, but stops with `not_owner` if you aren't the owner (0007). |
| `private.generate_suite_code()` / `private.new_suite_code(suite)` | Random 6-character codes from 32 look-alike-free symbols, using `gen_random_bytes`. Tries again on a clash. |
| `public.create_suite(name)` | Makes the suite + code + you as owner, in one transaction. |
| `public.join_suite(code)` | Rate-limited join. Locks the suite row so the cap of 8 can't be beaten by two people joining at once. |
| `public.remove_member(person)` | Owner only. Removes them, makes a new code, writes the removal note. |
| `public.reset_suite_code()` | Owner only. Returns the new code. |
| `public.set_suite_home(lat, lng)` | Owner only. Rounds to ~10 m. `null, null` clears it. Bad input → `bad_spot`. |
| `public.rename_suite(name)` | Owner only (0013). Trims spaces, 1–40 letters, else `bad_name`. Returns the name as saved. |
| `private.my_avatar_file_count()` | How many files are in *my* `avatars` folder (0016). Used by the "fewer than 3" upload rule. `security definer`, only ever counts the asker's folder. |
| `public.claim_due_pings(max_rows)` | `service_role` only (0019). Locks due `ping_queue` rows (`for update skip locked`), marks them handled, skips `no_suite` / `ran_out` / `stale`, returns name + status + recipients' tokens. Since 0024 also stamps `last_sent_at` on sent (not skipped) pings. |
| `public.forget_dead_push_tokens(dead, checked_before)` | `service_role` only (0019). Deletes tokens Expo called `DeviceNotRegistered`, or (since B7) refused as another Expo project's, unless re-saved after `checked_before`. |
| `private.kick_send_pings()` | Run by Cron every 5 s (0020; 5 s since 0022). Nothing due in `ping_queue` or `plan_pings` (0030) → nothing. Else `net.http_post` to `send-pings` with the `x-den-secret` header. |
| `private.in_quiet_hours(at, zone, from, until, nights)` | (0021) Is `at` inside these quiet hours, read in that time zone? Handles hours that wrap past midnight ("the night it starts") and the week wrapping (Sun 3 am = Saturday night). Unknown zone / no nights → never quiet. Used by `claim_due_pings`. |
| `private.is_time_zone(zone)` | (0021) Does Postgres know this zone name? The `time_zone` column's check rule; `authenticated` may run it because check rules run as the person saving. |
| `private.reschedule_send_pings()` | (0022) Trigger function on `private.ping_timing`: when `tick_seconds` is set, `cron.alter_job` re-times job `send-pings` to `'<n> seconds'`. |
| `private.is_quiet_now(person)` | (0025) Is this person quiet right now? (Sleep time on + Sleeping that hasn't run out) or (quiet hours on + inside them, in their zone). No settings row = defaults. Used by `claim_due_pings` and `poke_targets`; nobody can call it directly. |
| `public.peek_suite(code)` | (0026) Signed-in only. The suite's name + members' first names, colours and emoji, for the join card. Wrong code → null and one row in `private.join_attempts`; 10 wrong in an hour (peeks + joins) → `too_many_tries`. Locks your profile row, like `join_suite`, so a burst of guesses can't slip past the count. |
| `public.poke_targets(sender, target)` | (0025) `service_role` only: the poke function's one question. One row: `refusal` (`self` / `not_same_suite`, which also covers no suite and unknown ids), sender's name + photo path, `quiet`, the target's phones (none if they muted the sender). |
| `public.create_plan(title, starts, ends, zone, people)` | (0029) Makes a plan and asks people. Suitemates only; starts within 8 days; 30 min to 6 h; 20 unfinished per host. Also deletes this suite's plans that ended over 7 days ago. |
| `public.update_plan(plan, …same)` | (0029) Host only. A new start or end clears everyone's answer; a new name doesn't. |
| `public.answer_plan(plan, answer, seen_starts, seen_ends)` | (0029) Invited people only, not the host. Different time than the one you saw → `plan_moved`. |
| `public.cancel_plan(plan)` | (0029) Host only. Deletes it. |
| `public.suite_plan_busy()` | (0029) Who's busy when, from plans you're *not* invited to. No names, no plan ids. |
| `public.claim_due_plan_pings(max_rows)` | `service_role` only (0030). Takes and deletes due `plan_pings`, drops the ones that are old news, and gives back the words' ingredients, `quiet`, and the phones (none if muted or Plans is off). |
| `private.my_plan_ids()` | (0029) The plans you're in. Used by both read rules. |
| `private.hold_my_suite()` / `private.check_plan(…)` | (0029) Shared checks for the functions above: you're in a suite (and stay in it until the save is done), the name, zone and people are fine. |

### Triggers (code the database runs by itself when a row changes)
| Trigger | When | Does |
|---|---|---|
| `statuses_touch_updated_at` | before a status is saved | stamps `updated_at` with the server's clock |
| `profiles_touch_updated_at` | before a profile update | same (0012) |
| `suite_members_after_delete` → `handle_member_left` | after someone leaves or is removed | passes ownership on, or deletes the empty suite |
| `suite_members_touch_suite` | after a join or leave | stamps `suites.members_changed_at` (the live "people changed" signal) |
| `suite_members_forget_location` | after a leave | deletes that person's `locations` row |
| `shopping_items_limit_size` | before each new item | permanently deletes items hidden over a day ago, refuses item 501 |
| `locations_prepare` | before a spot is saved | rounds to 4 decimals, stamps `updated_at` |
| `statuses_queue_ping` → `private.queue_status_ping` | after a status is saved | queues / re-times / cancels that person's ping in `ping_queue` (0018, see section 8 "Step B3a") |
| `suite_members_forget_mutes` → `private.forget_mutes_on_leave` | after a leave | deletes every mute that person made, and every mute of them (0021) |
| `calendar_events_limit_size` → `private.limit_calendar_size` | before each new calendar event | refuses event 501 for that person (0027) |
| `plans_stamp_change`, `plan_people_stamp_change` → `private.stamp_plan_change` | after any change to a plan or its people | stamps `plan_changes`, once per save (0029) |
| `suite_members_drop_plans` → `private.drop_plans_on_leave` | after a leave | deletes the plans they host, takes them off the others (0029) |
| `plan_people_ping_asked`, `plan_people_ping_answered`, `plans_ping_moved`, `plans_ping_cancelled` | someone is added, answers; a plan's time changes; a plan is deleted | add to `plan_pings`, only when the person themself did it in the app (0030) |
| `plan_people_drop_pings` | after someone is taken off a plan | forgets pings waiting about them (0030) |
| `ping_timing_reschedule` → `private.reschedule_send_pings` | after `private.ping_timing`'s tick is set | re-times the `send-pings` cron job (0022) |

**Realtime publication** (`supabase_realtime`): `statuses`, `shopping_items` (0004), `suite_removals`
(0008), `suites` (0009), `locations` (0010), `profiles` (0012), `plan_changes` (0029; never the plans themselves).

---

## 5. Security

**The attacker we design for:** someone with the app, its publishable key (which is inside every copy, so
treat it as public) and their own normal account. They have no secret key.

### What's protected, and how
| Protected | How |
|---|---|
| Other suites' data | RLS: every read is "me or my suite". Tested in `rls_check.sql`. |
| Signed-out access | No grants to `anon` at all. Every table and function → permission denied. |
| Faking who did something | Column grants: `added_by`, `updated_at` and `created_at` can't be written. Triggers stamp times with the server's clock. |
| Getting into a suite | Only through `join_suite` with a real code. 10 wrong codes per hour. Cap of 8 under a row lock. |
| A leaked code / a bad roommate | Owner can reset the code or remove someone (which also resets the code). |
| Filling the database | 500-item list cap, counting recently hidden items too. |
| Realtime as a free relay | Public channels off. One private, **listen-only** channel per suite. |
| Profile photos | Private bucket: every view is checked against "me or my suite". Own folder only, 3 files max, 1 MB, JPEG, no overwriting (0016). |
| Location precision and history | Rounded to ~10 m **by the server**. One row per person, no history, pause = wipe. |
| Your email address | Changing it needs a code sent to the new address (so you can't move your account to an address you don't own, or a typo). An address another account uses is refused (`email_exists`). |
| Deleting accounts | Only the `delete-account` Edge Function can, with the secret key it gets from Supabase. It deletes **only the caller** (id from the verified token, never from the request). Straight SQL on `auth.users` is refused (208–210). |
| Pasted calendar links | Treated like passwords: no one can read them back, not even their owner. Only the server's two functions reach them, and links are kept out of error messages (0028, tests 523–553). |
| Plans you're not invited to | Only people in a plan can read it or its guest list. Other suitemates get "busy, from when to when". A made-up plan id and one you're not in give the same error (0029, tests 554–626). |
| Secrets | Only the URL + publishable key are in the app (`.env.local`, git-ignored). The secret key never leaves the dashboard. `.gitignore` covers every `.env*`. |
| Device copies | Tagged with the account id, and wiped on sign-out. |
| Who muted you | `ping_mutes` rules only ever look at `user_id = me` (the muter). The muted person can't read, delete, change or recreate the row, and recreating it says "not allowed", never "already exists" (tests 355–367; checked on real Postgres that RLS answers before the unique key). Not shared with Realtime. Cleared when either person leaves. |
| Push pings | Tokens unreadable by anyone (app or sender); only the sender's two functions reach them. Pings only from your own status change, only to your own suite, worked out in the database at send time. Expo refuses sends without our access token (B6). Full review: `docs/push-security-review.md` (B7). |
| My notification settings | Only my own row, read and write. Junk refused by check rules (made-up time zones, night 7, from = until) (0021, tests 340–354). |

### The test scripts
- **`supabase/tests/rls_check.sql`** (tests numbered up to 626): paste it into the SQL Editor. It plays fake users
  (Alice, Bob, Carol, Casey, Dana; Erin, Finn and Gus since B4) by setting `role` and `request.jwt.claims`, tries every attack, and prints
  PASS/FAIL. It all runs inside a function that **rolls itself back**, so nothing is saved. New features add
  tests *first*, so you see them FAIL, then PASS after the migration.
  - **Storage gotcha (found 2026-12-08):** Supabase blocks deleting rows from `storage.objects` with plain SQL
    (trigger `protect_objects_delete` → `storage.protect_delete()`, error 42501), because the real file would be
    left behind. Its Storage service switches on `storage.allow_delete_query` when it deletes for the app, so the
    test does too. Without that, "Casey deletes Bob's photo" passed for the wrong reason: Supabase's block
    stopped her, not our rule, and both use error 42501.
- **`supabase/tests/calendar_link_check.mjs`** (2026-12-22): run `node supabase/tests/calendar_link_check.mjs`. No
  internet or database needed: it gives the `calendar-link` code a pretend internet (private addresses, redirects,
  slow and huge sites) and made-up calendar files, some built to keep a server busy forever.
- **`supabase/tests/google_calendar_check.mjs`** (2026-12-25): run `node supabase/tests/google_calendar_check.mjs`. No
  internet or database needed: real locking and unlocking, a pretend Google (says no, is down, answers half) and a pretend database.
- **`supabase/tests/realtime_check.mjs`**: run `node --env-file=.env.local supabase/tests/realtime_check.mjs`.
  It acts as a signed-out stranger, joins a public and a private channel, and tries to echo a message to
  itself. "Refused / no echo" = PASS.
- **`supabase/tests/delete_account_check.mjs`** (2026-12-09): run
  `node --env-file=.env.local supabase/tests/delete_account_check.mjs` after deploying the function. It
  makes two throwaway logins (already confirmed, so no email is sent), Mallory and Victor, and Mallory
  tries to delete Victor: no token, the publishable key as a token, a made-up token, her own token edited to
  say she's Victor, Supabase's admin endpoint, Storage directly, and finally her real token with Victor's id
  in the body and address (which deletes *her*, so it's also the "delete my own account works, photo
  included" check). Then her old token again. It asks for the **secret key with hidden typing** each run, so
  the key is never saved in a file or your terminal history.

### Red-team findings (`docs/security-review.md`, 2026-12-05)
| # | Finding | What happened |
|---|---|---|
| 1 🔴 | Codes last forever, nobody can be removed | Fixed: 0007 (`remove_member`, `reset_suite_code`) + owner buttons (12b) |
| 2 🔴 | Anyone can use up the 10 emails/hour and block all sign-ins | **Deferred**: CAPTCHA + bigger email plan before public release |
| 3 🔴 | One account can fill the shared database | Fixed: 0005 list cap. Usage alerts still to do. |
| 4 🟠 | Invite codes can be guessed | Fixed: 0007, 10 wrong codes per account per hour |
| 5 🟠 | Spaces get past length limits | Fixed: 0005, real length + no leading/trailing spaces |
| 6 🟠 | Copycat or invisible names | Accepted (known limit) |
| 7 🟠 | Realtime is an open relay (proven live) | Fixed: 0006 + public channels off in the dashboard |
| 8 🟠 | A member can permanently delete the whole list | Fixed: 0005 revokes DELETE |
| 9 🟡 | Members can reword others' items, rename the suite | **Half fixed:** 0013 makes renaming the suite owner-only (the app now has a Rename button). Rewording items is still accepted (no edit button). |
| 10 🟡 | Database accepts things the app never sends (notes, odd times) | Accepted (only to your own status) |
| 11 🟡 | Tokens unencrypted on the device | Fixed on phones 2026-12-23 (AES-256-GCM, key in the Android Keystore; no Google Drive backup). Browsers keep localStorage: nowhere safe for a key. den.'s copies of suite data stay unencrypted in the app's private storage. |
| 12 🟡 | `.gitignore` missed a plain `.env` | Fixed |
| 13 ⚪ | Small leaks (deleted ids, table names, "full" vs "bad code", `den://`) | Avoided deletes. The rest is before public release. |
| 14 ⚪ | `npm audit`: 3 moderate, developer tools only | Accepted. **Never** `npm audit fix --force` (it downgrades Expo). |

**What held up:** no cross-suite reads or edits, nothing while signed out, no self-promotion to owner,
secure code randomness, and code-only emails (so link-scanners can't use up a sign-in).

### Known limits (accepted for now)
Findings 6, 9 (items only), 10 and 14 above. Plus:
- Sign-out is local: an already-copied access token works for up to an hour. **Sign out everywhere**
  (2026-12-09) cancels every refresh token, but access tokens that were already given out still work for
  up to an hour too (JWTs can't be cancelled). A lost phone that isn't running den. keeps its `den.*`
  copies until den. is opened there.
- **Google sign-in on Android sends no nonce** (2026-12-19). The free library can't, so Supabase's "both or
  neither" nonce rule passes with the check still ON. Without a nonce, a Google ID token that someone steals
  (it's only ever handed to den.) could be replayed to Supabase until it expires (about an hour). The web flow
  isn't affected: PKCE ties the code to this browser. **Revisit:** the paid Universal module, or Credential
  Manager directly, both of which can send a nonce.
- No CAPTCHA yet.
- Invite codes don't expire.
- If the owner is away, nobody else can reset a leaked code.
- OpenFreeMap has no uptime guarantee.
- Every emoji on the list is allowed, rude ones included (your decision, 2026-12-08): each dorm decides
  for itself what's okay. A roommate who keeps it up is handled like any other people problem.
- A suitemate could upload an inappropriate profile photo. There's no automatic check; it's handled by the
  owner removing them (`remove_member`). Only their own suitemates can ever see it.
- A link to a photo that was already made keeps working until it expires (1 hour), even after someone
  leaves the suite (Storage checks the rules when it *makes* the link).
- The bucket's size and type limits are checked by Storage at upload, so `rls_check.sql` can only check the
  bucket is *set up* with them. The app never sends a file over 1 MB or not a JPEG, so they're a backstop
  for someone calling Storage directly. ⚠️ Not tried against the real bucket.
- The metadata check runs in the app. Someone calling Storage directly with their own code could upload
  a photo that still has its location in it, but only of themselves, and only their suitemates could see it.
- Deleting your account only needs the phone unlocked and den. open: no fresh sign-in code first. The
  3-second hold + warning is the safety. Revisit before public release.
- **Changing your email only needs the new address to confirm** ("Secure email change" off, your decision
  2026-12-09). Anyone holding your unlocked phone with den. open can move your account to their own email,
  and from then on the sign-in codes go to them. The "Email address changed" notice to the old address (if
  turned on) is the only warning. Revisit before public release.
- Changing your email doesn't ask for a fresh sign-in code first (same as deleting your account).
- "That email already has a den. account" tells a signed-in person whether an address is registered.
  Only possible while signed in, and one email a minute, so it's slow to abuse. Revisit with finding 13.
- An abandoned email change (code never typed) stays pending until its code expires (1 hour). Harmless: your
  email doesn't change unless the code is entered.
- After deleting, any copy of that person's access token still *looks* valid for up to an hour, but there's
  nothing left for it to read (rows gone) and the function refuses it (the login is gone).
- If the photos are deleted but deleting the login then fails, you keep your account without a photo. Trying
  again finishes the job.
- Photos are always deleted *after* the new one is saved. If that delete fails, the old file stays in your
  folder until the next "folder full" tidy-up.

These are OK while den. is a few suites of people who know each other. Revisit before strangers can sign up.

---

## 6. Concepts glossary

| Term | One-line definition | Where den. uses it |
|---|---|---|
| **RLS (Row Level Security)** ★ | A rule on a table that the database checks for every row on every request. | Every table. "Me or my suite". |
| **GRANT** ★ | Permission for a role to touch a table, or only some of its columns. | Everything to `authenticated`, nothing to `anon`, column-level. |
| **Least privilege** ★ | Give each person or part only the access it needs, nothing more. | Column grants, listen-only channel, no list DELETE. |
| **Defense in depth** ★ | Several independent locks, so one mistake isn't fatal. | GRANT + RLS + RPC checks + server-side rounding. |
| **SECURITY DEFINER** ★ | A function that runs with its owner's rights, not the caller's. Must check everything itself. | `create_suite`, `join_suite`, `remove_member`, `my_suite_id`. |
| `search_path = ''` | Makes a function use full names, so nobody can trick it with a look-alike table. | Every function we write. |
| **RPC** | Calling a database function by name over the API. | `supabase.rpc('join_suite', …)`. |
| **ID token** | A short-lived note signed by Google: "this is so-and-so, and it's meant for app X". | Phone Google sign-in → `signInWithIdToken`. |
| **OAuth client ID** | Google's name for "an app allowed to ask for sign-ins". Not a secret. Its *secret* is. | Web client (in code + Supabase) and Android client (Google Cloud only). |
| **Nonce** | A random one-time value baked into a token so the token can't be replayed. | Not available on Android with the free library (Known limits). |
| **PKCE** | "Proof Key for Code Exchange": the sign-in comes back with a code that only the browser holding a matching secret can swap for a session. | Web Google sign-in. |
| **SHA-1 fingerprint** | A short ID of the key an Android app is signed with. Google uses it to know a request really comes from den. | Android OAuth client (EAS key now, Play key later). |
| **Publishable vs secret key** ★ | Publishable = public, RLS applies. Secret = skips RLS, server only. | Only the publishable key is in the app. |
| **Signed URL** ★ | A link with a secret token that works for a set time, made only if the rules allow it. | Profile photos (1 hour), `src/lib/photoLinks.ts`. |
| **EXIF / metadata** | Hidden info inside a photo file: camera, time and often GPS location. | Stripped (re-saved) and then checked before upload, `src/lib/jpegMetadata.ts`. |
| **Cache key** | The name a cached thing is saved under. Choosing it yourself lets a changing link hit the same saved copy. | expo-image `cacheKey` = the photo's path. |
| **Edge Function** ★ | Our own small piece of server code that Supabase runs for us (in Deno), called over HTTPS. Can hold secrets the app mustn't. | `delete-account`. |
| **Default secrets** | Environment variables Supabase puts into every Edge Function: the URL and the keys. | `SUPABASE_SECRET_KEYS` → the function's admin client. |
| **CORS preflight** | The `OPTIONS` request a browser sends before calling another address, asking "may I send these headers?". | `delete-account` answers it (web version only). |
| **Foreign key** ★ | A column whose value must exist as a row in another table, or be empty. The database refuses anything else (error 23503). | `profiles.avatar_emoji` → `private.avatar_emojis`. |
| **Race condition** ★ | Two things happen at about the same time and the result depends on which finishes first. | Status saves (`lastSaveId`), late echoes, two people joining as #8. |
| **Row lock** (`for update`) | Makes others wait for a row until your transaction finishes. | `join_suite` (cap of 8, guess count), list cap. |
| **Optimistic update** ★ | Show the change first, save in the background. | Statuses, profile, list. |
| **Rollback** ★ | Undo: put the old state back when a save fails (app), or cancel a transaction (database). | Status/list toasts. `rls_check.sql` rolls itself back. |
| **Soft delete** ★ | Mark a row hidden (`deleted_at`) instead of removing it. | List swipe + Undo. |
| **Cascade delete** | Deleting a parent row deletes its children automatically. | Suite → members and list. Account → profile, status. |
| **Migration** ★ | A numbered file of database changes, run in order, kept in git. | `supabase/migrations/0001…0012`. |
| **Transaction** ★ | A group of changes that all happen or none do. | Migrations use `begin; … commit;`. An exception inside an RPC undoes its writes, which is why a wrong code returns null instead of raising (otherwise the guess log would be undone too). |
| **Trigger** | Code the database runs automatically when a row changes. | Owner handover, timestamps, list cap, rounding. |
| **Constraint / partial unique index** | Rules the database refuses to break. | Name lengths, one owner per suite. |
| **WebSocket** ★ | One connection that stays open so the server can push to you. | Realtime. |
| **Publication** | A named list of tables whose changes Postgres shares from its change log. | `supabase_realtime`. |
| **Postgres Changes** | Realtime's feature that sends table changes, checked against RLS. | All of den.'s live updates. |
| **Polling vs push** | Asking "anything new?" over and over, vs being told. | Push (Realtime) + a fetch on reconnect / pull-to-refresh. |
| **Cron job** | Code the server runs on a timer, by itself. | `send-pings` every 5 s (`pg_cron`, 0020, faster since 0022). |
| **Vault** | Encrypted storage for secrets inside the database. | `project_url`, `send_pings_secret` (0020). |
| **`for update skip locked`** ★ | "Lock these rows for me; skip any someone else already locked." The standard way to let several workers share one queue without doing a job twice. | `claim_due_pings` (0019). |
| **At most once / at least once** ★ | Delivery promises: never twice (but maybe lost), or never lost (but maybe twice). | Pings are at most once: a late ping is worse than none. |
| **Cooldown** | A minimum gap between two of the same thing. | After your ping is sent, your next one waits 2 min (0024). |
| **Push ticket / receipt** | Expo's two answers: the ticket (right away: "accepted") and the receipt (later: "delivered to Google/Apple, or why not"). | Tickets checked in `send-pings`; receipts are a TODO. |
| **Stale-while-revalidate** ★ | Show the saved copy at once, then fetch the fresh one. | `deviceCache.ts`: profile, suite, members, status, list. |
| **Cache tagging** | Save the owner's id with each copy, and ignore copies that aren't yours. | `readCache(key, userId)`. |
| **Rate limiting** ★ | Capping how often something can happen. | 10 wrong codes/hour, 10 emails/hour, one code per 60 s. |
| **Throttling / heartbeat** | Send at most every N seconds, plus a regular "still here". | Location: 15 s throttle, 2 min heartbeat. |
| **Idempotent** | Doing it twice has the same effect as once. | `already_in_suite` treated as success. `not_in_suite` on remove = done. Wipe only touches a row that has a spot. |
| **Upsert** | Insert, or update if the row exists. | `statuses`, `locations`. Not profiles (column grants). |
| **OTP** | One-time password: a short code that works once. | Email sign-in. |
| **Access / refresh token (JWT)** | Short-lived login proof (1 h) plus a long-lived token to get new ones. | Stored by supabase-js. Refresh paused in the background. |
| **SMTP / SPF / DMARC** | How email is sent / DNS records that prove a sender is allowed. | Resend on `den.ericzhong.ca`. |
| **CAPTCHA** | A test that blocks bots. | Deferred (Cloudflare Turnstile). |
| **React Context** | Shared state any screen can read. | `MyStatus.tsx`, `Suite.tsx`, `ShoppingList.tsx`. |
| **Development build vs Expo Go** | Your own app with native code baked in, vs Expo's ready-made app. | Needed for MapLibre on Android. |
| **Foreground vs background** | App on screen vs not. Background location needs extra permissions and a Play declaration. | Location is foreground-only. |
| **Compositor thread** ★ | The browser's own drawing thread. It can run transform/opacity animations by itself, so they stay smooth while JavaScript is busy. | Website sheets, menu, fades (`src/lib/webMotion.ts`). |
| **Deep link / App Link** | A link that opens an app. Verified `https://` App Links can't be hijacked by other apps. | `https://den.ericzhong.ca/join/CODE` (App Links on since the 2026-12-20 build; old `den://` QRs still read). |

---

## 7. Decisions log

The format for each: **Context** (the problem) · **Options** · **What mattered** · **Choice** · **Why** ·
**Revisit if**.

### Backend and data

**Supabase vs Firebase** ★
- **Context:** den. needed accounts, a shared database and live updates. The project brief said "Supabase or
  Firebase", and the plan was approved 2026-12-03.
- **Options:** Supabase (Postgres + RLS + Realtime) or Firebase (Firestore + security rules + `onSnapshot`).
- **What mattered:** privacy ("only my suite"), complexity, cost (free tier).
- **Choice:** Supabase, project `den-dev`.
- **Why:** ⚠️ **The comparison itself wasn't written down**; earlier notes only say both offer live
  subscriptions. What the build relies on: the data is relational (suites ↔ members ↔ items) and suits SQL;
  security rules are plain SQL we can test in `rls_check.sql`; database functions handle joins and caps;
  migrations live in git.
- **Revisit if:** we need offline-first sync, or Supabase's free-tier limits stop fitting.

**A separate project for real users (`den`)** ★ (guide written 2026-12-23, project not made yet)
- **Context:** one Supabase project (`den-dev`) held both testing and the live website.
- **Options:** keep one project; or a second one for real people.
- **What mattered:** a test mistake must not touch real people's data, and accounts are hard to move later.
- **Choice:** a second project, set up by hand from `docs/production-setup.md`. `den-dev` accounts don't move.
- **Checked first:** all 31 migrations were replayed from empty on local Postgres (PGlite, with stand-ins for
  Supabase's own parts), then `rls_check.sql`: 682 of 682 pass. With "Automatically expose new tables" ON,
  test 285 fails, because the default grants let `service_role` read `push_tokens`. So it must be OFF.
  *Interview line:* "The same SQL can be safe or unsafe depending on the project's default privileges."
- **Also decided (2026-12-23):** Free plan only; everyone signs up again on `den`.
- **Still open:** how to back up on Free, and whether to add a daily timer so neither project gets paused.

**Deleting your account: an Edge Function** ★ (2026-12-09, your decision)
- **Context:** the app can't delete a Supabase login with the publishable key, and the secret key must
  never be in the app.
- **Options:** (A) an Edge Function that verifies the caller's token and calls `auth.admin.deleteUser` with
  the secret key Supabase gives it; (B) a `security definer` database function that deletes from
  `auth.users` itself.
- **What mattered:** following Supabase's documented way (`deleteUser` "should only be called on a
  server"); deleting Storage photos properly (Supabase blocks SQL deletes of Storage rows because the files
  would be left behind); never exposing the secret key.
- **Choice:** A, the Edge Function. Photos first (via the Storage API), then the login; stop if the photos
  fail.
- **Also decided:** list items stay as "Someone"; hold-to-confirm with a warning; Google Play's "web link
  for account deletion" is on the before-release list (ROADMAP).
- **Revisit if:** we add more personal files (e.g. more buckets): the function must delete those too.

**Changing your email: new address only ("Secure email change" off)** ★ (2026-12-09, your decision)
- **Context:** Profile phase 3. Supabase can confirm an email change two ways, set by the dashboard switch
  "Secure email change" (Authentication → Sign In / Providers → Email).
- **Options:** (A) **off**: one code, sent to the new address; (B) **on**: a code to *both* the old and new
  addresses, and both must be entered.
- **What mattered:** a simple flow that reuses the sign-in code boxes; our 10 emails/hour (B sends two
  emails per change); students who lose access to an old school address (B would lock them in); security
  against someone with your unlocked phone (B is stronger).
- **Choice:** A, off. Plus (recommended) the "Email address changed" notification to the old address.
- **Why:** ⚠️ **your reason wasn't written down** (add it here). What it gets us: one code and one email
  per change, and it still proves you own the new address, which stops typos and stops moving an account to
  an address you don't control.
- **Known limit:** someone with your unlocked phone can take the account over by moving it to their email
  (section 5). **Revisit before public release** (it's on the ROADMAP list): turn secure change on, or ask
  for a fresh sign-in code to the *current* email before allowing the change.

**Supabase CLI through `npx`, pinned, no install** (2026-12-09)
- **Context:** deploying a function needs the Supabase CLI.
- **Options:** Scoop (Supabase's Windows install), `npm install supabase --save-dev`, or `npx supabase@3.5.0`.
- **Choice:** `npx supabase@3.5.0` (no new package in `package.json`). `--use-api` bundles the function on
  Supabase's side, so no Docker is needed.
- **Why:** you only deploy now and then, and the version stays fixed in the command.
- **Revisit if:** we start running Supabase locally (that needs Docker anyway).

**Session storage: AsyncStorage vs encrypted (LargeSecureStore)**
- **Context:** the login has to survive closing the app.
- **Options:** AsyncStorage (Supabase's Expo default), or LargeSecureStore (`expo-secure-store` + AES).
- **What mattered:** web testing, time, risk of getting crypto subtly wrong.
- **Choice then:** AsyncStorage. **Replaced 2026-12-23**, see "Encrypted saved login" under Build and tooling.
- **Why:** LargeSecureStore doesn't work on web (where we test), and the docs warn that hand-modified
  crypto is easy to get wrong. Switching later only means everyone signs in once more.
- **Revisit if:** before public release (it's on the list), or if den. ever stores something more
  sensitive than statuses.

**Email codes vs passwords**
- **Context:** how people sign in.
- **Options:** password, magic link, email code (OTP), Google.
- **What mattered:** simplicity for users, security, time.
- **Choice:** 6-digit email code first, Google later. **Update 2026-12-19:** Google added next to it (see
  "Google sign-in: native sheet on phones, redirect on web" below). Email codes stay as the way in for anyone
  without a Google account.
- **Why:** ⚠️ **Partly reconstructed.** What's recorded: no passwords means no password storage, resets or
  "leaked password" risk (Supabase's warning about that is harmless here); codes, unlike links, can't be used
  up by email link-scanners; and Google on Android needs extra Google Cloud setup.
- **Revisit if:** email limits keep biting. ("Google sign-in is ready": done 2026-12-19.)

**One "Continue with email" button, no separate "Sign in" link** (2026-12-08, your decision)
- **Context:** Welcome had "Continue with email" plus "Already in a suite? Sign in". Both opened the same
  email screen; "Sign in" only changed its heading to "welcome back.".
- **Options:** keep both, or keep one.
- **What mattered:** a simpler first screen; no button that pretends to be different.
- **Choice:** removed the "Sign in" link (and the `returning` param on `email.tsx`).
- **Why:** with email codes there's no "sign up" vs "log in": `sendCode` makes the account the first time,
  and `startRoute` sends you to Profile, Find your suite or Home based on your account, not the button.
- **Revisit if:** passwords or Google sign-in make the two paths genuinely different.

**Google sign-in: native sheet on phones, redirect on web** (2026-12-19, your decision)
- **Context:** the Google button was fake. The phone and the browser can't use the same method.
- **Options:** (1) native library + `signInWithIdToken` on phones; (2) Supabase's browser redirect everywhere
  (a Chrome tab on phones); (3) the paid "Universal" library (nonce + web support).
- **What mattered:** looking trustworthy (the redirect tab shows `…supabase.co`, not den.), staying free,
  working in the browser preview too, and not switching off security checks.
- **Choice:** (1) on phones, Supabase's redirect on web, behind one `signInWithGoogle()`.
- **Why:** Android's own account sheet is the most familiar, trustworthy screen. The free library doesn't run
  on web, so web uses the redirect, which needs no extra library.
- **Revisit if:** iOS (needs an iOS client ID + `iosUrlScheme`), or if the missing nonce matters (Known limits).

**Google client secret and nonce** (2026-12-19, checked in docs + Supabase Auth source)
- **Client secret:** the phone's ID-token flow doesn't use it. Supabase only checks the token's audience
  against the Client IDs list (`internal/api/token_oidc.go`). The **web redirect does** use it: Supabase
  swaps Google's code for tokens on its server. So it goes in the Supabase dashboard (never in the app or repo).
- **Nonce:** Supabase checks "the request's nonce and the token's nonce: both or neither", and if both, that
  sha256(raw) matches. The free library sends none on Android, so **"Skip nonce checks" stays OFF**. Turning
  it on would only be needed if a token arrived with a nonce we couldn't supply (iOS's Google SDK does that).
- **Client IDs field in Supabase:** the Web client ID (first, if more are ever added). The Android client ID
  isn't needed there: the token's audience is the Web ID.

**PKCE on web only** (2026-12-19)
- **Context:** the web redirect needs `detectSessionInUrl`, and supabase-js defaults to the "implicit" flow.
- **Options:** implicit (login tokens come back in the address `#…`), or PKCE (a one-time code that only this
  browser can swap, valid 5 minutes).
- **Choice:** PKCE + `detectSessionInUrl` on web; phones unchanged (implicit, `false`). Neither setting does
  anything on a phone anyway (no address bar), but keeping them as they were makes that obvious.
- **Why:** tokens never sit in browser history. ⚠️ Supabase's docs don't explicitly call PKCE "the
  recommended" flow for single-page apps; it's the safer of the two, and its `?code=` is useless without
  this browser's secret.
- **Side effect checked:** web email codes and email change still use `verifyOtp`, which returns a session
  directly in either flow (re-test on web; it's in the test list).

**Custom SMTP on a subdomain (Resend, `den.ericzhong.ca`)**
- **Context:** Supabase's built-in sender only mails team members (2/hour), and it locks template editing.
- **Options:** built-in sender, Resend, Postmark. Main domain or a subdomain.
- **What mattered:** cost (free), deliverability, protecting `ericzhong.ca`'s email reputation.
- **Choice:** Resend from `codes@den.ericzhong.ca`. Project limit lowered to 10/hour (Resend free = 100/day).
- **Why:** a subdomain keeps bounces and spam reports away from the main domain. Only new DNS records were
  added.
- **Revisit if:** real users arrive (paid plan, higher limit), or bounces pile up.

**One suite per person, cap of 8**
- **Context:** how membership works.
- **Choice:** `suite_members.user_id` is unique, max 8 people (enforced in `join_suite` under a row lock).
- **Why:** much simpler rules (`my_suite_id()` returns one value) and screens.
- **Revisit if:** people want a second group (that needs a migration and new rules).

**Owner handover**
- **Context:** what happens when the owner leaves or deletes their account.
- **Choice:** a trigger makes the longest-standing member owner (ties broken by id). An empty suite is
  deleted. `created_by` becomes null.
- **Why:** it's predictable, and no orphaned suite is left with a working code.
- **Revisit if:** owners want to pick their successor.

**Statuses: current only, expiry worked out not stored, "Until I change" never expires**
- **Context:** old statuses lying around.
- **Options:** delete expired rows, a 12-hour auto-expiry, or never expire.
- **Choice:** nothing is deleted. Expired = `ends_at` has passed, shown greyed. No `ends_at` = "Until I
  change", which never expires. After 24 h, only *your own* card asks "still home?" (changed 2026-12-05,
  your decision).
- **Why:** roommates can see how old a status is ("since Tuesday") instead of it silently vanishing.
  ⚠️ Why the check-in is on your own card only wasn't written down.
- **Revisit if:** stale statuses confuse people.

**Server clock for times**
- **Context:** "since 8:40 pm" and "12m ago" have to agree on every phone.
- **Choice:** triggers stamp `updated_at`. The app can't write it.
- **Why:** one clock, which can't be faked, and it also decides which live echo is newest.

**Profile save = update then insert (not upsert)**
- **Why:** the grants allow updating only `name` and `color`. An upsert's "on conflict do update" may try to
  set `id` as well.

**Three plain selects instead of PostgREST embedding** (`src/lib/members.ts`)
- **Why:** `statuses` has no foreign key to `suite_members`, and three simple queries are easier to read.
  RLS already limits them to my suite.

**Client-made ids for list items** (`expo-crypto`)
- **Why:** the optimistic row keeps its key after saving, so there's no flicker and Undo has a stable target.

### List

**Soft delete vs recycle bin vs delayed delete** ★
- **Context:** swipe-to-delete needs Undo, and Undo must restore *the same* item. But the insert rule says
  `added_by` must be **you**, and `created_at` is fresh, so re-inserting a roommate's item would turn it
  into "added by you, just now".
- **Options:**
  1. **Hide:** set `deleted_at`, and Undo clears it.
  2. **Recycle bin:** a separate table plus a `restore_shopping_item()` function.
  3. **Delayed delete:** wait until the Undo toast closes, then really delete.
- **What mattered:** keeping the security rule, complexity, data loss if the app closes mid-toast.
- **Choice:** hide (0003), decided 2026-12-05.
- **Why:** it's one column and one grant, and the existing "my suite" UPDATE rule already covers it. The id,
  `added_by` and position stay exactly right. A delayed delete loses the item if the app closes, and a
  recycle bin is a whole extra table and function.
- **Revisit if:** hidden rows grow large. (Cleanup now happens: hidden over a day → deleted on the next add.)

**List cap counts recently hidden items**
- **Context:** finding 3. One account could fill the shared database.
- **Options:** count only visible items, count everything, or count visible + hidden in the last day.
- **Choice:** 500 = visible + hidden in the last 24 h. Older hidden items are deleted for good on the next add.
- **Why:** otherwise "add 500, hide 500, repeat" gets round the cap. Undo lasts seconds, so day-old hidden
  items can never come back anyway. 500 also stays under Supabase's 1,000-rows-per-request limit.
- **Revisit if:** a real suite hits 500.

### Suites and invites

**Mute counts as den.'s "block"** (2026-12-23, your decision)
- **Context:** Google Play's user-content policy asks for terms accepted before posting, in-app reporting, and
  blocking of users for one-to-one features (Poke).
- **Options:** (A) mute as the block; (B) a separate block that also hides each other's status, plans and list items.
- **Choice:** A, plus Report someone (an email) and the owner's Remove.
- **Why:** the only one-to-one thing is Poke, and mute stops it on the server. You also share a home and a list
  with this person, so hiding them would break the suite for everyone else.
- **Trade-off:** ⚠️ Google's page doesn't say how small private groups are judged, so a reviewer could still ask for more.
- **Revisit if:** Play rejects it, or den. gets direct messages.

**Owner-only code reset**
- **Context:** finding 1. A leaked code worked forever.
- **Options:** anyone can reset, owner only, or codes expire.
- **Choice:** owner only (2026-12-06). Codes don't expire.
- **Why:** ⚠️ the reason wasn't written down (the review just calls it "a choice"). A likely one: there's one
  clear person in charge, and members can't keep resetting the code on each other.
- **Trade-off:** if the owner is away when a code leaks, nobody else can reset it.
- **Revisit if:** that actually happens, or suites get larger.

**Removing a member also resets the code**
- **Why:** otherwise the removed person could rejoin straight away with the old code. Both happen in one
  function, so there's no gap.

**Wrong code returns null instead of raising an error**
- **Context:** counting wrong guesses for the rate limit.
- **Why:** `raise exception` rolls back the whole function, *including* writing down the guess. Returning
  null keeps the record. The app treats "no suite came back" as a wrong code.

**Hold-to-confirm for Leave/Remove, tap-twice for Sign out/New code**
- **Context:** confirming actions.
- **Options:** a modal dialog, tap twice, or press and hold.
- **Choice:** hold ~3 s (deepening fill, speeding haptics, growing shake) for actions you can't take back.
  Tap twice for easy-to-undo ones. Screen readers get tap-twice.
- **Why:** your call (2026-12-04 for Leave, 2026-12-06 for Remove, "not a modal"). ⚠️ The reason wasn't
  written down.

**Sign out everywhere: tap twice, and no offline fallback** (2026-12-09)
- **Context:** you asked for "Sign out everywhere" under Sign out, tap twice, hint "Logs out your other
  phones too." `signOut({ scope: 'global' })` fails offline and keeps you signed in.
- **Options:** (A) show the error and stay signed in; (B) fall back to `scope: 'local'` so at least this
  device signs out (what supabase-js's docs suggest for a normal sign-out button).
- **What mattered:** the button exists for a lost phone. With B, this device signs out but the lost phone
  stays signed in, and you've lost the device you'd retry from.
- **Choice:** A. The row turns calm and says "Can't reach den. right now. Still signed in everywhere."
- **Tap twice (not hold):** your choice in the request. Like Sign out, it's undoable: you sign back in
  with a code.
- **Revisit if:** people expect it to work offline (it can't: only the server can cancel other devices).

**Invite links + QR scanner** (decided 2026-12-19; links, join screen and scanner built, App Links + build to come)
- **Context:** Scan QR and the `den://join/…` link were both fake. You want every button real before beta,
  and web as a full participant.
- **Scanner options:** Google's built-in code scanner (`CameraView.launchScanner`: no camera permission,
  closes itself, but a Google screen we can't style) vs our own screen (`expo-camera`'s `CameraView` +
  `onBarcodeScanned`, the same ML Kit engine underneath on Android).
- **Choice:** our own den.-styled screen, phones only. It freezes and joins on the first den. code, with no
  confirm tap. No scanner on web (your call: a laptop camera pointed at a phone makes no sense).
- **Link options:** custom scheme only (`den://`, not tappable in most chat apps, no browser fallback) vs
  verified Android App Links on `https://den.ericzhong.ca/join/<CODE>`.
- **Choice:** App Links, Discord-style: the app opens if installed, otherwise the web version opens. Needs
  the web version online (Cloudflare Pages) and a new build.
- **Signed-in link tap:** a "Join Suite 4B?" card (name + roommates' initials/emoji, never photos) before
  joining. It needs a new `peek_suite` function. Wrong codes count toward the same 10-an-hour limit, so it
  can't be used to guess faster. Signed out: the code is remembered through sign-in and profile (24 h).
- **Trade-off:** anyone holding a valid code can see first names before joining. That's acceptable because
  the code is already the secret.

**App Links switched on** (built 2026-12-20, invite-links Task 6)
- `app.json` → `android.intentFilters`: `VIEW` on `https://den.ericzhong.ca` with `pathPrefix: "/join"`,
  `autoVerify: true`, categories `BROWSABLE` + `DEFAULT`. Only `/join` links: the front page and `/app`
  stay in the browser.
- The website's half is `site/public/.well-known/assetlinks.json` with the **SHA-256** of the EAS
  development key (from `npx eas credentials`). Not the same as the **SHA-1** in Google Cloud, which is
  for Google sign-in: same key, different fingerprint format, different place.
- **Order matters:** Android checks the website once, at install time. Deploy the real fingerprint first,
  then install the build. Got it wrong? Fix the site, then reinstall (or `adb shell pm verify-app-links
  --re-verify ca.ericzhong.den`).
- Checked with a local `expo prebuild` (2026-12-20): the filter is in the manifest with
  `autoVerify="true"`, CAMERA is there and RECORD_AUDIO is marked removed.
- **Lesson:** a prebuild in a copied folder with a *linked* `node_modules` hung forever (spinning CPU).
  Prebuild in the real project works: `android/` is git-ignored; delete it afterwards, and put back the
  two `package.json` scripts prebuild rewrites (`android`/`ios` → `expo run:…`).

**Ready-for-later build** (decided 2026-12-20)
- **Context:** every native library needs a new build (~20 min in the cloud + reinstall). We were making
  one anyway for App Links.
- **Choice (your call):** put in the native pieces for features on the roadmap now, unused:
  `expo-task-manager` + background location (Map v2), `expo-secure-store` (encrypted session),
  `react-native-webview` (CAPTCHA).
- **Left out:** dark mode (switching `userInterfaceStyle` would change today's look before a dark theme
  exists), alternate icons (skipped before: buggy plugins), calendar access (schedules not designed yet).
- **The catch:** Google Play reviews **permissions**, not libraries. Background location in a Play build
  needs a declaration form + video, and apps that list it without using it get rejected. A development
  build is sideloaded, so it declares nothing. Before the first Play build, set
  `isAndroidBackgroundLocationEnabled` and `isAndroidForegroundServiceEnabled` back to `false` unless Map
  v2 is built (ROADMAP). The libraries without permissions can stay.

**Web version: desktop layout + front page + hosting** (decided 2026-12-20; desktop board built the same day)
- **Context:** putting the web version online for invite links also makes `den.ericzhong.ca` a public
  front door. On a laptop the phone screens just stretched to the window's width.
- **Desktop options:** a phone-sized column centred on the page (quick) vs a real desktop layout.
- **Choice:** a real desktop layout, the "glance board": who's home stays on the left, and List / Map /
  Settings / a roommate's page show on the right. Under 768px wide (every phone) the normal phone layout
  is used. That switch goes by window width, not by device type.
- **Front page options:** a small separate static website vs screens built inside the Expo app vs a site
  framework (Astro).
- **Choice:** a separate static site at `/`, with the app moved to `/app` (like Discord). The front page
  needs smooth scrolling (Lenis), parallax and CSS animation, which fight with React Native Web. It also
  loads instantly instead of waiting for the whole app.
- **Trade-off:** two things in one deploy, and den.'s colours written down in two places.
- **Order:** desktop board → deploy (app at `/app`, invite-link redirects, `assetlinks.json`, a simple
  placeholder at `/`) → App Links build → animated front page, privacy policy and delete-account page.
- ⚠️ Still to check before building: the redirect from `/join/CODE` to `/app`, Supabase/Google sign-in
  addresses after the move, refresh on deep pages, and Expo's setting for living under `/app`.

**Desktop board: how it's built** (2026-12-20, hosting phase Task 1)
- **768px breakpoint, web only** (`src/lib/boardLayout.ts`, tested by `scripts/test-board-layout.mts`).
  **Why 768:** the usual tablet width. Every phone held upright is narrower, and an upright iPad gets the
  board. Going by width (not "is this a phone?") means a narrow laptop window still works. My call.
- **Same navigator at every width** ★: the board doesn't have its own screens. It's the same expo-router
  `Tabs`, with `tabBar` returning nothing and a column drawn beside it. The wrapper around the tabs is
  always in the tree (only its look changes), because React rebuilds anything whose spot in the tree
  changes, and a rebuilt navigator forgets where you were. **Result:** drag the window across 768px and
  you stay on the same page. **Phones:** the wrapper steps aside on Android/iOS, so the phone tree is unchanged.
- **Home on the board** never shows: Home *is* the left column. When Home would be on screen, the panel
  jumps (`router.navigate`) to the last panel tab. **Why navigate, not `<Redirect>`:** `Redirect` does a
  *replace*, an awkward fit for tabs, and navigate lets closing a roommate return to Settings, not always List.
- **Panel colour:** soft grey (`colors.background`) on a slightly darker page (`colors.subtleFill`), not
  white as in the mockup. **Why:** every screen uses white cards on grey; on a white panel they'd vanish.
- **Not done (yet):** List and the roommate page stay single-column (capped at 760px) instead of the
  mockup's two columns. The roommate page opens without the avatar flight (the row is in another column).
- **Centred reading column** (2026-12-20): List, Settings and the roommate page are capped at 760px
  (`READING_WIDTH`) and **centred** in the panel with `marginHorizontal: 'auto'`; the panel's top bar uses
  the same width so the switcher and + line up with the page's edges. **Why:** left-aligned, a wide monitor
  left a big empty strip on the right, and the + floated far from the page it belongs to. **Why not just
  stretch:** lines and rows over ~760px get hard to scan. **Alternative for later:** use the spare width
  (two columns for the List, like the mockup) instead of margins. Your call to centre.
- **Left column grows in three steps** (2026-12-20): 400px under a 1180px window, 460px up to 1440px,
  500px above that (40px padding on both sides). **Why:** once the panel's pages were centred, the
  panel had spare width while the left column's content was only 376px: narrower than a phone, and
  the status card felt squeezed. **Why steps, not a %:** fixed sizes keep the status card's layout
  predictable; a percentage would keep changing as the window is dragged.
- **Shared logic:** `useRoommateRows`, `RoommateSection`, `usePlusMenu` were pulled out of Home so the
  phone Home and the board can't drift apart.

**Calendar tab, desktop board only** (2026-12-23)
- **Context:** the board has no Home screen, so "Your week" (the bottom of Home on a phone) showed nowhere on a computer.
- **Choice:** a fourth panel tab, `/week` (`src/app/(tabs)/week.tsx` → `BoardCalendar`), instead of adding it to the
  left column. **Why:** a week needs width, and the panel has it. The user's idea.
- **One person at a time**, not everyone overlaid. **Why:** several people across seven days is too dense to read.
  **Cost:** it doesn't answer "when are we all free?"; making a plan does that, for one day.
- **This week + next week only**, because `importWindow` stops there. A third week would look free when it's just unknown.
- **Same navigator, one extra screen:** `week` is registered last, and the island only draws the first four tabs. On
  phones and narrow windows the screen draws nothing and sends you Home if it's ever the one showing.
- **Shared drawing and editing** ★: `WeekTimeGrid` and `useEventEditor` were pulled out of `/week/[id]`, which now
  uses them too. **Why:** two copies of the time maths would drift apart.
- **Data:** `useSuiteWeeks` sends one request per suitemate each time the tab comes into view. **Why not one request:**
  Supabase stops at 1000 rows, and whoever got cut off would look free. Old rows stay up until new ones arrive.
- **All 24 hours, always** (2026-12-23; it was 8 am to 10 pm, stretched to fit). Week views and the plan
  maker (`FIRST_HOUR = 0` in `pick.ts`: before that, a 6 am plan couldn't be made). **Cost:** it always scrolls.
  An hour is 1/14 of the view, kept between 40 and 72px.
- **Opens around now:** `scrollToNow` → `scrollToMiddle` (pure, tested) centres the current time, stopping at the day's
  ends. The board does it on every visit to the tab, but not when a sheet over it closes (`useTabShowing` reads the
  route segments, because a sheet has its own address). The plan maker opens around the plan instead.
- **A roommate's page → this tab** on the board: `/week?person=<id>`. The tab reads `person` once, then drops it from the
  address. **Why:** left there, asking for the same person twice would change nothing. Phones keep the sheet.
- **Details card placement** reads the real `scrollTop` at the click. Gotcha: `onScroll` arrives a frame late, so
  a click straight after scrolling put the card half out of sight.
- **The edit sheet sits in a `Modal`:** the panel clips what's inside it (`overflow: hidden`), and the sheet should
  cover the whole window.

**Hosting: Cloudflare Workers, app at `/app`** (2026-12-20, hosting phase Task 2)
- **Workers, not Pages** (replaces the earlier "Cloudflare Pages" plan). Both hosts' built-in
  "single-page app" mode sends unknown addresses to the **root** `index.html`, which here is the front
  page, not the app. A Pages redirect rule `/app/* → /app/index.html` would also hand back HTML for the
  app's own missing `.js` files. A Worker can say "real file first; if there's none *and* the address
  has no file extension, serve `/app/index.html`". Cloudflare also now recommends Workers for new sites.
- **`run_worker_first`** lists `/app`, `/app/*`, `/join`, `/join/*`: page visits skip the Worker
  unless their address is listed, so the refresh rule would never run otherwise. Everything else
  (front page, `assetlinks.json`) is a plain file with no code in the way.
- **`/join/CODE` → 302 to `/app/join/CODE`**, not a hidden rewrite: the app's router adds `/app` to
  every address it writes, so a rewritten page would flip to `/app/...` on the first tap anyway. 302
  rather than 301 because browsers remember 301s forever. App Links don't care: Android checks
  `assetlinks.json` per website at install time and matches the address that was tapped.
- **`baseUrl` is website-only** ★ (`app.config.js`). Expo's `experiments.baseUrl` is what makes the
  app live under `/app`, but the CLI applies it to *every* platform, so putting it in `app.json` would
  break the phone app. It's switched on by `DEN_WEB_BASE_URL`, which only `scripts/build-site.mjs` sets,
  never `eas.json` or EAS variables (your condition). As a safety net, `app.config.js` throws if it ever
  sees that variable together with `EAS_BUILD` (EAS sets `EAS_BUILD=true` on its build servers,
  docs.expo.dev/eas/environment-variables/usage).
- **`site/package.json`** (`"type": "module"`) is only there so Node treats `worker.js` as a modern
  module when the test imports it. **`tsconfig.json`** now skips `site/public/app`: TypeScript crashed
  (stack overflow) trying to read the built bundle.
- **Checked locally** with `wrangler dev`: every redirect and 404 rule, `assetlinks.json` served as
  `application/json` (the dot-folder `.well-known` *is* uploaded), the app loading under `/app`, and an
  invite link carried through to the sign-in screen.
- **Cost:** two hops for a bare `/join` (`/join` → `/app` → `/app/`), harmless. Someone who copies the
  address *after* the redirect gets `/app/join/CODE`, which opens the website, not the phone app.

**Placeholder front page + link previews** (2026-12-20, hosting phase Task 3)
- **Plain HTML + CSS, no framework, no JavaScript** (`site/public/index.html`). It's one screen that
  only has to look right and link to `/app`; a framework would add a build step for nothing. The
  animated front page (scroll motion, Lenis) is a separate later plan and replaces this file.
- **The logo dot is a CSS animation** copying the app's `Wordmark` exactly (five colours, 1.8 s hold,
  0.6 s fade, small swell; grey "out" skipped). The entrance is a 300 ms rise-and-fade. Both switch off
  under `prefers-reduced-motion`.
- **Open Graph tags** ★ (`og:title`, `og:description`, `og:image`, `og:url`, `twitter:card`): the tags
  Discord, iMessage, WhatsApp etc. read to draw a preview card. `og:image` must be a **full** address
  (`https://den.ericzhong.ca/og.png`); 1200×630 is the size every app crops well. Apps **cache**
  previews for a while, so a changed image may not show up at once.
- **`og.png` is made from HTML** (`site/og/og-image.html` → `scripts/make-og-image.mjs`), so the image
  uses the real Figtree font and status colours and can be re-made after a design change.
- **Invite and app links get the card too** (added 2026-12-22): `/join/CODE` redirects into the app, whose
  page had no tags, so a pasted invite was a bare link. The same tags now live in `public/index.html`, the
  one page behind every `/app/...` address. *Why there, not in the Worker:* preview bots follow the redirect
  and don't run JavaScript, so plain tags in that HTML cover every link with no bot detection.
  *Trade-off:* every link shows the same card; naming the suite or changing the words per link would need the Worker.
  `og:url` is left out on purpose: it declares one "real" address, which could drop the invite code.

**iPhone home-screen web app: the app feel** (2026-12-21, iPhone plan Task 1)
- **Context:** no iOS app (needs a paid Apple developer account), so iPhone roommates use the website from
  their home screen. Without setup it opened as a plain page: a white flash, page bounce, long-press menus.
- **Web app manifest** ★ (`site/public/den.webmanifest`): JSON that tells the phone the app's name, icons, start
  address and `display: standalone` (no browser bars). `scope: "/"` keeps `/join/...` and `/app/...` both
  inside the app; `start_url: "/app"` means adding the front page still opens the app. One copy at the site's
  root, linked by both pages. The dev server (`expo start --web`) doesn't serve it; `npm run site:dev` does.
- **`public/index.html`, not `src/app/+html.tsx`:** Expo only reads `+html.tsx` for static output. den. uses the
  default `single`, where `public/index.html` replaces the built-in template (checked in the CLI's `webTemplate.js`).
- **`viewport-fit=cover`** lets the page draw to the screen's edges and makes the safe-area sizes real, so the
  island sits clear of the swipe line.
- **No `apple-mobile-web-app-status-bar-style` tag** (removed 2026-12-22): in dark mode the strip behind the clock was
  black above den.'s light page. A WebKit engineer says to remove the tag so the strip takes the page's colour
  ([bug 317153](https://bugs.webkit.org/show_bug.cgi?id=317153)). *Not `black-translucent`:* it's deprecated and draws a
  dark fade over the page. ⚠️ Not yet confirmed on a real iPhone; other guides say iOS treats a missing tag like
  `default`. iOS may only read it when the icon is added, so test with a newly added icon.
- **Splash goes when words appear, not when `useStartRoute` stops loading.** *Why:* signed out, the route is known
  at once, but `asyncRoutes` still has to download Welcome's code, so the splash would fade to an empty page. A
  `MutationObserver` waits for the first readable text inside `#root`, ignoring the island's labels (drawn before
  Home is) and hidden tabs. The splash has `pointer-events: none`, and is hidden
  when JavaScript is off, so it can't cover the "enable JavaScript" message.
- **Icon:** the white tile, same as `icon.png`, no rounded corners (iOS cuts them itself).
- **Known limit:** if a script never downloads, the splash stays up; there's no screen behind it to show.

**iPhone home-screen web app: front page buttons and popup** (2026-12-21, iPhone plan Task 2)
- **User-agent sniffing** ★ (`src/lib/place.ts`, `site/public/place.js`): normally you test for a *feature*, not a
  browser name, but no feature says "this browser has Add to Home Screen where our steps say it is". The home-screen
  app is detected properly, with `navigator.standalone` or `display-mode: standalone`. *Limits:* iPads say they're
  Macs, so they count as computers; a new iPhone browser that copies Safari's description would get Safari's steps.
- **Two copies of the rules, one test:** the front page has no build step, so it can't import TypeScript.
  `scripts/test-place.mts` runs one list of visitors through both (the plain script inside `node:vm`), so they can't drift.
  The popup's words work the same way (`src/lib/addToIphoneCopy.ts`, checked by `test-site-pages.mts`).
- **`place.js` is a blocking script in `<head>`** on purpose: it writes `data-place` on `<html>` before the first
  paint and CSS picks the black button, so no button changes colour after it's drawn. Without JavaScript,
  Add to iPhone hides (its popup couldn't open) and Open in your browser stays black.
- **`<dialog>` with `showModal()`** ★: the browser gives the focus trap, Escape, and focus going back to the button for
  free. Closing waits 220 ms so it can slide away first. While open, the page is locked and padded by the
  scrollbar's width, so nothing shifts sideways.
- **Swipe to close uses touch events, not pointer events:** only a non-passive `touchmove` can stop the browser's own
  scroll part-way, and the sheet still has to scroll on short screens.
- **The QR is drawn into the HTML** (no library sent to visitors). The test rebuilds it with `qrcode` and compares
  every square. It opens `/#iphone`; the `#iphone` is removed on close, so a reload doesn't reopen the popup.
- **Pictures are HTML and CSS, not screenshots:** sharp on any screen, tiny, easy to change when Apple moves a button.
  Picture 3 (the Add dialog) is not yet matched to a real screenshot.
- **Later:** when the Android app file exists, one rule in `site.css` makes its button black on Android.

**iPhone home-screen web app: tip card and popup inside den.** (2026-12-21, iPhone plan Task 3)
- **The popup is a component, not a route** ★: every other sheet has its own address (`/status`), but Add to Home Screen
  looks at the page's address, so this one must not change it. *Cost:* a route or `<dialog>` handles focus and Escape for
  you; here the component does it (focus to the title, Escape closes, focus back to Show me, `aria-modal`).
- **Drawn in the tabs' overlay,** above the island, so its dimmed background covers the tab bar. The card sits there too, but on Home only.
- **"On Home" comes from `useSegments()`,** and keeps its last answer while a sheet with its own address is open,
  so the card doesn't blink out behind Change status.
- **`src/lib/iphoneTip.ts` is a tiny store** (`useSyncExternalStore`, like `pendingInvite.ts`): the layout and Home read the
  same answer. The copy in memory means × works even if the browser blocks storage; it just comes back next visit.
- **The fingertip uses Reanimated's CSS animations** (`animationName` with keyframes), so the browser runs the same
  keyframes as the front page. With reduced motion it holds still and the loop stops.
- **`WebSplash` ignores the card:** the splash fades at the first readable words, and the card can be drawn before Home is.
- **Sideways iPhones** are wide enough for the desktop board, so the card hides there; a popup already open stays open.

**iPhone home-screen web app: invite page and Paste** (2026-12-21, iPhone plan Task 4)
- **Context:** iOS keeps a home-screen web app's storage apart from Safari's, so `device.pendingInvite` saved in Safari never
  reaches the app. The code travels on the clipboard instead, and is shown big in case that fails.
- **One extra state, not a new route:** `/join/[code]` shows `{ kind: 'invite' }` when signed out + `iphone-safari` + a valid
  code. Everyone else keeps the old flow. No suite name on it: `peek_suite` needs sign-in, and that stays.
- **`src/lib/webClipboard.ts` instead of `expo-clipboard`** ★: on web, expo's copy reports success even when the browser
  refused (its `execCommand` fallback ignores the answer), so the popup could claim a copy that never happened.
  Its paste also falls back to a second read, which could ask permission twice. *Known gap:* the older Copy button on the
  Invite screen still uses expo-clipboard.
- **User activation** ★: Safari only allows clipboard calls started by a tap, so they come first in the handler with nothing
  awaited before them. The popup opens straight away and its second line changes once the copy has worked.
- **`findInviteCode()`** looks for a den. link anywhere in the text, because people copy whole messages. Paste only fills the
  box: a wrong code counts towards the 10-an-hour limit, so joining stays a separate tap.
- **Two link addresses count** (2026-12-22): `/join/CODE` and `/app/join/CODE`. The Worker redirects the first to the second,
  so the second is what someone gets by copying the page's address. Paste used to refuse it. The QR scanner shares the fix.
- **The hint line differs in the home-screen app:** "You'll skip this step" isn't true there, since links open in Safari.
- **Confirmed on a real iPhone** (2026-12-22): Paste, email sign-in and Google sign-in all work inside the home-screen app.

**iPhone home-screen web app: icon that opens on the invite, tried and removed** (2026-12-22, iPhone plan Task 5)
- **The idea:** the home-screen app can't see Safari's storage, so an icon that opened on `/app/join/CODE` would save everyone
  pasting. The manifest's `start_url` (`/app`) overrides the page's address, so the invite page removed `link[rel=manifest]`
  while it was showing.
- **Result on a real iPhone:** after signing in, "find your suite." came up instead of the join card, so the invite hadn't come along.
  ⚠️ Why isn't confirmed; iOS may read the manifest when the page loads, before our code can remove it.
- **Decision:** taken out, with the "code already used" memory it needed. Copy + Paste stays: it worked on the same phone.
- **Untried:** having the Worker send invite pages without the manifest in the first place. It would also need that memory back
  (such an icon opens on the invite every time), for the sake of one paste.
- **Kept from the attempt:** `joinSuite` updates the suite before the minimum spinner time is up, so a quick reply could briefly
  show the "already in" note. The join card now stays up while busy, on every platform.

**Front page: layout and copy** (2026-12-20, front-page plan Task 1)
- **Replaces the placeholder** with the approved draft (v4).
  Still plain HTML + CSS + (next task) one small script, no framework. Shared styles moved to `site/public/site.css` so the
  privacy and delete-account pages can reuse them.
- **No third-party requests** ★: Figtree (4 weights, OFL licence copied beside them) and Lenis (MIT) are files on our own
  site. *Why:* a visitor's browser then only talks to den.ericzhong.ca, so Google/unpkg never see who visits, the privacy
  page has nothing to declare for the website, and the page doesn't break if a CDN is down. *Trade-off:* updates are manual.
- **The board, chips, pokes and list are written in the HTML, not drawn by JavaScript** (the draft built them with
  `innerHTML`). *Why:* the page reads fully with the script blocked or failed, search engines and link previews see the
  real content, and there's no flash of an empty board. Pokes are visible by default and only hidden when the script
  adds a `js` class to `<html>`.
- **New touch (my call, user asked for my own ideas):** the headline's full stop is a big round **status dot**, den.'s
  logo at headline size. It's the page's one bold element; Task 2 makes it take the colour of the board's latest status.
  A hidden "." keeps it a sentence for screen readers.
- **Copy rule:** status lines for sleeping / guests / hang are `getVibe`'s exact words; home / studying / out are new lines
  in the same voice. Poke lines are from `supabase/functions/poke/copy.ts`. No real names.
- **Test:** `node scripts/test-site-pages.mts` (preview tags, no outside files, no broken links, only the support email,
  the pieces the script needs). `/privacy` and `/delete-account` are listed as TODO until Task 3 writes them.
- **CSS gotcha learned:** a broad rule like `.feature p` (class + element) beats a single class like `.sentence`, so the
  big status sentence came out small and grey. Fixed by scoping the paragraph style to `.copy p`. Likewise `padding: 72px 0 0`
  on an element that also has `.wrap` wiped the side padding on phones: set only `padding-top`.

**Front page: motion and interaction** (2026-12-20, front-page plan Task 2)
- **One plain script, `site/public/front.js`** (an ES module, no build step), loaded after Lenis with `defer`. It only
  changes rows already in the HTML; the first thing it does is add `js` to `<html>`, which is what lets the CSS hide pokes
  until they "arrive". Script blocked → no `js` class → everything simply shows.
- **Lenis for mouse/trackpad only** ★: checked in the vendored 1.3.32 file that `syncTouch` defaults to `false`, so touch
  scrolling stays native. *Why:* smoothing finger scrolls fights the phone's own momentum and feels laggy. Off entirely
  with reduced motion.
- **Gotcha: Lenis 1.3 reads `scroll-margin-top` itself.** Passing `offset: -navHeight` to `lenis.scrollTo` as the plan
  said landed sections a whole bar too low (152 px instead of 76). Fix: no offset; the CSS `scroll-margin-top` on sections
  is the single source of the gap, for both the browser's own jump and Lenis.
- **Board timer pauses in hidden tabs** ★: a `setTimeout` chain, cleared on `visibilitychange` → hidden and restarted on
  visible. *Why:* browsers slow timers in background tabs and can fire several at once on return, which would play a
  burst of changes. Restarting means one change 2.6 s after you're back.
- **Why the board is in the HTML, not drawn by JS:** see Task 1 above (readable without the script, previews see it, no
  empty flash). The script swaps classes and text on the four existing rows.
- **Pokes swipe with Pointer Events + `touch-action: pan-y`:** the browser keeps vertical finger moves as page scrolls
  and only hands sideways drags to our code, so a poke never traps the page. Mouse drags work the same way.
- **Floating cards never touch the window edge:** at about 900–1060 px wide the "Oat milk" card stuck 10 px past the
  right edge (sideways scroll). Their offsets are now `max(-50px, 16px - free space beside the board)` in CSS.
- **Tested in a real browser** (Edge via playwright-core, script kept out of the repo): board timing, hidden tab, chips,
  parallax, poke buzz/swipe/reset, touch swipe at 390 px, reduced motion, nav landings with Lenis on and off, no console
  errors, no requests leaving the site.

**Download for Android button: now the real download** (2026-12-23)
- **What:** both buttons are links to `https://github.com/taihaole23/den/releases/latest/download/den.apk`. GitHub sends
  that address to the newest release, so a new APK needs no website change. It breaks if the file gets another
  name, the repository goes private or is renamed, or the newest release has no `den.apk`.
- **On Android it's the black button and comes first** (`data-place="android"` in `site.css`), like Add to iPhone on an iPhone.
- **The note under it** now says how to install (tapping Download shows it), because Android's "unknown apps"
  question looks alarming if nobody warned you.
- **Privacy page:** GitHub has its own row, since it sees who downloads.

**Download for Android button (placeholder)** (2026-12-20, replaced by the entry above)
- **What:** a white "Download for Android" pill next to both "Open in your browser" buttons (called
  "Open den. in your browser" until the iPhone work added a third button, "Add to iPhone"). It's a `<button>`,
  not a link, until a real app file exists; a tap fades in an "almost ready" note (`front.js`, the `.android` loop).
- **Why a placeholder now:** the owner wants den. public soon. Google Play's rule for new personal developer accounts
  (a closed test with 12+ testers opted in for 14 days in a row before going public) makes the Play listing weeks
  away. The button sets up the page for whichever comes first: a direct APK download or the Play Store link.
- **Options discussed** (2026-12-20): organization account (skips the 12-tester rule, but needs a registered company
  + D-U-N-S number; not worth it), tester-swap groups (free, the usual solo-dev route), direct APK from the website
  (public now, but "unknown source" warning and manual native updates; JS updates still arrive through EAS Update),
  someone else's pre-Nov-2023 account (rejected: the app would legally be theirs). Closed tests have no maximum
  length; 14 days is the minimum. Sources were third-party guides, not Google's own help pages ⚠️ re-check there.
- **If the APK route is picked:** the file is too big for the website itself (Workers static assets cap files at
  25 MiB ⚠️ check the current limit) and the GitHub repo is private, so it needs a host (e.g. Cloudflare R2, or a
  separate public "releases" repo). Before any public build: background location off, `EXPO_PUBLIC_` vars in EAS,
  and Google's app-signing fingerprint in `assetlinks.json` once on Play (or upload our own key to Play so APK
  installs can update from the Play Store later: a hard-to-undo choice, decide before the first Play upload).
- **No-JS:** the note shows all the time (`.js .soon` hides it only when the script runs).
- **Android robot icon** (2026-12-20, owner's request, replaced a download arrow): drawn as a small inline SVG,
  black like the button text, not Android green (on this page colour means a status). Google's brand guidelines:
  the robot is CC BY 3.0, so it may be used and modified **with their credit line**, and "Android" needs a
  "trademark of Google LLC" line: both are in the footer (`.credit`). *Why not skip the credit:* it's the licence's
  one condition, and it costs one line of small print.

**Privacy and delete-account pages** (2026-12-20, front-page plan Task 3)
- **Plain `.html` files at clean addresses** ★: Workers static assets' default `html_handling` ("auto-trailing-slash")
  serves `privacy.html` at `/privacy` with a 200, and 307s `/privacy.html` and `/privacy/` to it. Checked with
  `wrangler dev` before writing the links. *Why it matters:* Google Play wants a stable address that answers 200,
  not a redirect chain.
- **Drafted from the code, not a template** ★: every row comes from a table in `supabase/migrations/` or a service
  in the table above (e.g. invite-code tries are kept 1 hour because `join_suite` deletes older ones; swiped list items
  go after a day because the add-item trigger deletes them). *Why:* a privacy policy that doesn't match what the app
  does is worse than none: it's what the Play data safety form and users check against. *Interview line:* "I wrote it
  by walking the schema, so each claim points at a line of SQL."
- **Facts the code can't settle were the owner's calls** (2026-12-20), noted in HTML comments beside each line:
  data region us-east-2 (Ohio), minimum age 13 (under-13s bring in Play's Families rules), backups "up to 7 days"
  (an upper bound: Supabase Pro keeps 7 days of daily backups; on the free plan there are none we can restore, and
  paying isn't planned, so a free backup is a ROADMAP item), deletion by
  email within 7 days. Still open: the Play developer name (⚠️ in `delete-account.html`).
- **Delete-by-email path:** Play requires a way to ask for deletion without the app. It's `support@ericzhong.ca`
  (Cloudflare Email Routing forwards it to the owner's inbox; nothing to send from). *Why the main domain, not
  `support@den.ericzhong.ca`:* it already existed, and putting receiving-mail records on `den.` would sit beside
  Resend's sign-in mail records there: fewer moving parts where sign-in codes depend on them. We delete by hand in the Supabase dashboard
  (Authentication → Users → delete user) after checking the mail came from the account's address. ⚠️ Deleting there
  does **not** remove the user's photos from Storage (only the `delete-account` function does): delete the
  `avatars/<user id>/` folder first.
- **Same look, no script:** shared `.doc` styles in `site.css`; the only motion is a 300 ms rise on load (off with
  reduced motion). Test: `node scripts/test-site-pages.mts` now fails if either page is missing, and checks each has
  its title, `site.css`, a link home and the support address.

**Peek shows first names only, and locks like a join** (2026-12-19, while building Task 2)
- **Context:** the plan said "first name, colour, emoji". Profiles store one `name` field, which some people
  might fill with a full name.
- **Choice:** `peek_suite` sends only the first word of each name. It also locks the asker's profile row the
  same way `join_suite` does, so ten guesses fired at the same instant are counted one after another. A
  signed-in person with no profile gets `no_profile` (the join screen only peeks after profile anyway).
  Member count isn't a separate field: it's the length of `members`. My call.
- **Testing:** run on PGlite (Postgres in Node) before you run it: tests 472–484 FAIL without 0026, PASS with it.
- **Revisit if:** the card should say "this suite is full" before you tap Join (today `join_suite` says so).

**Pending invite is saved under a "device." key, not a "den." key** (2026-12-19, while building Task 1)
- **Context:** the plan said `den.pendingInvite`. But every `den.` key is wiped by `clearDeviceCache()` whenever
  den. opens signed out, which is exactly when someone taps an invite link before signing in. The code
  would be erased the moment it was saved.
- **Choice:** `device.pendingInvite` (like the Haptics switch and `device.pingsCard`), cleared on a real
  `SIGNED_OUT` only, not when den. merely opens signed out. My call.
- **Also:** the profile screen went straight to "find your suite." without asking the start route, so it now
  checks for a pending invite too. Otherwise the link would be forgotten right at the last step.
- **Revisit if:** a shared device matters (person A taps a link, signs out, person B signs in within 24 h and
  sees A's card). Sign-out clears it, so only a link tapped while signed out carries over.

**The join screen: what it decides on its own** (2026-12-19, while building Task 3)
- **"Already in that suite"** is an inline note ("Taking you home…", ~1.4 s) rather than a toast on Home:
  toasts here belong to one screen each, and this needs no new shared toast. The spec left it to the builder.
- **In a suite: no peek.** It compares the link's code with your own suite's code and otherwise just says
  "You're in Suite 3A". Peeking would spend one of your 10 guesses for nothing. So your own suite's *old*
  code also says "You're in Suite 3A" (worded so it still makes sense).
- **Start route, extended:** the plan only sent "no suite" people to `/join/<CODE>`. Review Focus 3 wants a
  person who signs in to an account that's *already* in a suite to see that card and have the code cleared,
  so the rule now applies whenever there's a pending invite. Without it, a leftover code would pop up within
  24 h if they left their suite.
- **When it forgets the pending code:** join, Not now, Type a code instead, dead code, too many tries, in a
  suite already. Offline and "something went sideways" keep it.
- **Signed out with a junk link** (`/join/hello`): goes to Welcome without saving anything or saying why.
  My call: rare, and they can still type a code later.
- **Revisit if:** people miss the "already in" note, or want the card to show who's in a suite they're not
  allowed to join.

**The QR scanner: what it decides on its own** (2026-12-20, while building Task 4)
- **A failed code isn't scanned again.** The plan said "on error, resume scanning". But the same QR is still
  in front of the camera, so a wrong code would be retried every frame and use up your 10 wrong guesses in a
  second. So: wrong / full → ignored until you close the scanner; offline / unknown → tried again after 3 s;
  too many tries / no profile / signed out → the scanner stays frozen (every code would fail the same way).
- **The tick shows only after the join works.** While waiting: a spinner in the window, "Got it. Letting you
  in…". The plan put the tick first, but then a failed join would show a tick followed by an error.
- **Permission:** asked every time the scanner opens until it's allowed (`useCameraPermissions({ request: true })`).
  Refused → "Allow camera" asks again; once Android stops asking, the button opens Settings instead.
- **Plugin option name:** the plan said `recordAudioAndroidPermission`; the real `expo-camera` option is
  `recordAudioAndroid: false` (checked in the plugin's types).
- **One camera text:** image-picker and expo-camera both set the same iPhone camera question, so both now
  say "…to take a profile photo or scan an invite code." (Android doesn't show this text.)
- **Web:** no ⌗ button; `/scan` typed by hand still works (the browser asks for the webcam). Harmless, so left in.
- **Revisit if:** holding still on a wrong code should say so again after a while, or people want a torch button.

**Renaming the suite: owner only, checked by the database** (2026-12-08)
- **Context:** you asked for "suite name (owner can rename)" in Settings. But since 0001, *any* member could
  rename the suite with a direct `update` (finding 9, accepted only because the app had no button).
- **Options:** (a) use the direct update and just hide the button from non-owners; (b) an owner-only RPC
  and take the direct permission away.
- **What mattered:** an app-only check can be skipped by anyone with the publishable key and their login.
- **Choice:** (b), `rename_suite()` in 0013. My call while building, following the fix the security review
  suggested for finding 9 and the same pattern as `reset_suite_code` / `set_suite_home`.
- **Why:** the rule "only the owner renames" then holds even outside the app.
- **Revisit if:** you want any member to be able to rename (then: grant it back, or let the RPC skip the
  owner check).

**Rename saves on Save, not as you type** (2026-12-08)
- **Context:** your own name on the Profile page saves by itself after a pause.
- **Choice:** the suite's name waits for Save / Enter, with Cancel. My call.
- **Why:** everyone sees the suite's name live, so saving while typing would flash half-typed names on
  every roommate's phone.

**Roommates in Settings are read-only** (2026-12-08)
- **Context:** tapping a roommate on Home opens their page, which lives in the Home tab's stack.
- **Choice:** Settings just lists them. My call. **Why:** opening their page from Settings would jump you
  to the Home tab, and Back would land on Home, not Settings. Remove still lives on their page.
- **Revisit if:** you want the rows tappable (then: a copy of the roommate page in Settings' own stack).

**Removal notes readable by the whole suite**
- **Choice:** `suite_removals` can be read by the removed person **or** the current suite (your decision).
- **Why:** the removed person still needs to read it after they're out, and suitemates see the removal live.
  They only learn an account id and a time.

### Live updates

**Postgres Changes vs Broadcast from the database**
- **Choice:** Postgres Changes.
- **Why:** it reuses the tables' RLS with very little machinery. Broadcast scales further but needs triggers,
  private channels and more rules.
- **Revisit if:** den. reaches many thousands of users.

**Answering a plan is instant; making, changing or cancelling one waits**, decided 2026-12-22
- **Context:** showing a change before it's saved feels fast, but it has to be undone if the save fails.
- **Choice:** only my own answer is shown at once. The host's actions wait for the server.
- **Why:** an answer is one small thing that's easy to take back. The host's actions ask or tell other people, so "Plan
  cancelled." should only appear once it's true.
- **Revisit if:** waiting feels slow on dorm wifi.

**Picking a time: one day with a column per person**, decided 2026-12-22
- **Context:** the first mockup was one form with – / + buttons for the time. It was dense and hard to read.
- **Options:** that form, a week grid, or one day with a column per person.
- **Choice:** one day, a column each, in its own step after "what" and "who".
- **Why:** you see why a time doesn't work, and one step has one job. A week grid is too narrow for several people.
- **Revisit if:** suites get bigger than 8. Columns are already too thin for names with 7 or 8.

**A plan but no calendar: show the plan, not a free week**, decided 2026-12-22
- **Context:** someone who shares no calendar can still be in a plan, so there's one thing to show in their schedule.
- **Options:** the full schedule with everything else free, or only the plan, with "No calendar yet." instead of the grid.
- **Choice:** only the plan, and only if it's tomorrow. Plans on other days aren't shown on that person's page.
- **Why:** den. knows nothing about the rest of their time, and "free" would be a guess. It also keeps the "Connect
  calendar" button on my own Home.
- **Revisit if:** people without calendars make lots of plans and their pages feel empty.

**Plan pings: silent when you're asleep, not skipped**, decided 2026-12-22
- **Context:** status pings are dropped while you sleep. A plan needs an answer, so dropping it could mean missing dinner.
- **Options:** skip it, save it for the morning, or deliver it silently.
- **Choice:** deliver it silently, like a poke.
- **Why:** it's there when you wake up, and wakes nobody. Saving it means a second timer, and it could arrive too late.
- **Revisit if:** people miss asks because they never made a sound.

**Private Realtime channels, listen-only** ★
- **Context:** finding 7. Strangers could use den-dev's Realtime as a free message relay (proven live).
- **Options:** leave public channels on (the table rules still protect the data), or switch public off and use
  private channels with rules.
- **Choice:** public access off. One rule on `realtime.messages`: you may **listen** on `suite:<your suite
  id>:*`. There's no send rule (0006).
- **Why:** least privilege. den. only listens to database changes, so nobody needs to send anything.
- **Discovered along the way:** with no rule at all, *nobody* can join a private channel.
- **Revisit if:** we add Broadcast features like "typing…" (they'd need a send rule).

**Never listen to DELETE** ★
- **Context:** Realtime can't check RLS on a deleted row, because there's nothing left to check. Delete events
  could leak other suites' row ids.
- **Choice:** listen to INSERT/UPDATE only, and design around deletes:
  - the list uses soft delete;
  - leaving is announced by a `suites.members_changed_at` UPDATE (0009);
  - pausing the Map is an UPDATE to null, not a delete (0010).

### Map

**Map provider: MapLibre + OpenFreeMap (vs Mapbox, Google Maps)** ★, decided 2026-12-07
- **Context:** the Map tab needed a muted, custom-styled map that matches den., works in the browser (where we
  test) and on Android, with no surprise bills.
- **Options** (compared 2026-12-07):
  | | Mapbox | Google Maps (`react-native-maps`) | MapLibre + OpenFreeMap |
  |---|---|---|---|
  | Free tier | 25,000 mobile users / 50,000 web map loads a month (from third-party write-ups, not the official page) | Unclear for Android | Free. Open source library, tiles with no stated limits |
  | Billing card | Sources disagreed | Very likely (Google needs a billing account) | **None. No account, no key** |
  | Expo | Development build. Only partial web support | Runs in Expo Go, but **no web** | Development build. Web via `maplibre-gl` |
  | Styling | Very high (Mapbox Studio) | Medium (JSON recolours and hides; can't redesign) | **Very high. One style file for web and Android**, free editor (Maputnik) |
- **What mattered:** cost and no card, styling control, browser testing, Expo support.
- **Choice:** MapLibre (`maplibre-gl` v5 on web, `@maplibre/maplibre-react-native` on Android) with OpenFreeMap
  tiles and our recoloured Positron style ("den. muted", `den-map-style.json`).
- **Why:**
  - $0 with no card, so a spike can't become a bill.
  - Full control of every layer, and the same style works in the browser and on the phone.
  - MapLibre uses Mapbox's style format, so moving to MapTiler or Mapbox later is a tile address change, not a
    redesign. Google's styles can't be carried anywhere.
- **Costs we accepted:** a development build for Android, no uptime guarantee from OpenFreeMap, and map labels
  in Noto Sans (Figtree needs self-hosted glyphs, later).
- **Revisit if:**
  - OpenFreeMap becomes unreliable or adds limits → switch the tile address to MapTiler/Mapbox, keep the style;
  - we need search, directions or traffic;
  - den. outgrows "free with no guarantees" (a paid tile host with an SLA).

**Map privacy** ★, decided 2026-12-07 (Life360-like, with a smaller bite)
- **Opt-in, per person, off by default.** Why: location is the most sensitive thing den. touches.
  The switch is remembered per device.
- **Precise (rounded to ~10 m) vs approximate / "home or not home" only.** Choice: precise, rounded by the
  **server** too (this replaced the older "home/not home only" idea). Why: you wanted a real Life360
  alternative. Rounding means even a tampered app can't store more.
- **No history.** One row per person, overwritten each time. Why: less to leak. Only "where now" exists.
- **Foreground-only first.** Location is only used while den. is open, and the `app.json` background location
  and foreground service are off. Why: no background permission or Google Play declaration, and less battery.
- **Pause = wipe.** It sets the spot to null (UPDATE), so suitemates see it live. Leaving deletes the row.
- **Revisit if:** we build Map v2 (background + arrive/leave alerts).

**Precise / Approximate / Off, chosen once in Settings** (2026-12-23, your call)
- **Problem:** the on/off choice and the browser's permission were one thing. A browser that allows location
  for one visit only made den. switch your choice off, so you had to flip it and be asked every time.
- **Choice:** they're separate in `MyLocation.tsx`. `mode` is yours and stays until you change it; `permission` is
  whatever the phone or browser says now. If it was forgotten, opening the Map asks once and carries on.
  **Cost:** a browser that never remembers still asks once per visit. A website can't switch that off.
- **Approximate** = rounded to 2 decimals (~1 km) by the app and again by the database (`locations.approx`, 0031).
  Rounding to a fixed grid beats adding random wobble, which can be averaged away. Roommates see an 800 m circle
  (`src/lib/roughCircles.ts`), drawn in real metres on the map, so the pin never looks exact.
- **Going to Approximate wipes the precise spot first;** nothing is sent until that wipe has worked.
- **Android's own "Approximate" permission** counts as approximate too, even if you chose Precise.
- **Known limit:** your last spot stays visible (with its age) after den. closes. The page and privacy policy say so.

**Non-sharers get no pin** (changed 2026-12-08 after testing)
- **Options:** grey "not sharing" pins grouped at home, or only a faded avatar in the row.
- **Choice:** faded avatar only. **Why:** parked grey pins looked like random floating bubbles.

**"The device in front decides"** (2026-12-08)
- **Context:** the switch is per device, but the spot is per account. An incognito window said "roommates
  can't see you" while another device showed a 4-hour-old spot.
- **Choice:** opening den. with the switch off wipes any server spot.
- **Why:** what the screen says must be true.

**Owner sets the home spot** (2026-12-07/08)
- **How:** drag the map under a fixed pin, plus "jump to me". The label is the suite name.
- **Why owner only:** same reason as the code reset.

**Idle marker = hollow grey ring, not yellow**
- **Why:** yellow already means Studying ("pastel colour only where it means something").

**Following you in browsers: our own few lines, not expo-location** (2026-12-24)
- **Problem:** on a real iPhone, sharing stuck on "finding you…" forever.
- **Cause:** expo-location 58's web version looks its callback up by the browser's watch number, but stores it under its own
  (1, 2, 3…). Chrome's numbers happen to match. Safari's come from a counter shared with `setTimeout`, so they don't: the first
  spot is dropped and the watch cancelled. It also passes no error callback, so failures were silent.
- **How it was found:** read the library and WebKit's `Geolocation.cpp`, then reproduced it in Chrome by shifting the watch numbers.
- **Decision:** `followMe.web.ts` calls `navigator.geolocation` directly, with a 20-second timeout that shows the "can't find you"
  card. Phones keep expo-location (`followMe.ts`). Patching the library was the alternative; it would need redoing on each update.
- ⚠️ Not yet confirmed on a real iPhone.

### Profile pictures

**Photo, emoji or initial** (2026-12-08, your decision)
- **Context:** Profile phase 4 asked for take a photo / choose a photo / use my initial.
- **Options:** photos only (+ initial), or add emoji avatars too.
- **What mattered:** playful look, people who don't want their face in the app, no upload needed.
- **Choice:** all three. A photo beats an emoji, and an emoji beats the initial. An emoji sits on the person's colour.
- **Why:** emoji were my suggestion and you agreed. They're cheap (no emoji library, no upload) and private by default.
- **Revisit if:** people want emoji the list leaves out (see "How many emoji" below).

**One shared `Avatar` component first** (2026-12-08)
- **Context:** the avatar circle was hand-drawn in about 10 places.
- **Choice:** merge them into `src/components/Avatar.tsx` *before* adding emoji/photos, with no visible change
  (checked by screenshotting every screen before and after).
- **Why:** otherwise every new kind of avatar means editing ten files, and one would be missed.

**Take away what's under a photo, don't just cover it** (2026-12-23)
- **Context:** on Android, faded avatars (muted roommates, people not picked for a plan) showed the photo and the
  emoji at once. Android applies a parent's opacity to each child separately, so the hidden emoji shone through.
- **Options:** `needsOffscreenAlphaCompositing` on every faded wrapper (fades the group as one picture), or stop
  drawing the emoji/letter once the photo is in.
- **Choice:** stop drawing it, in `Avatar`.
- **Why:** one place fixes every screen, including future ones. The flag draws into a box the size of the view,
  which would crop map pin shadows and the ✓ badge, and is easy to forget on a new screen.

**Private bucket + short-lived links vs a public bucket** ★ (2026-12-08, your decision)
- **Context:** photos live in Supabase Storage. Your request says only suitemates may see them.
- **Options:** a *public* bucket (anyone with a photo's link can see it; links never change; simplest and
  fastest) or a *private* bucket (every view is checked against security rules; the app asks for a
  short-lived "signed" link to show a photo).
- **What mattered:** privacy ("only my suitemates"), simplicity, speed.
- **Choice:** private bucket. Only you can upload/replace/delete in your own folder, and only your current
  suitemates can view it.
- **Why:** with a public bucket, a link that's copied or leaked would keep working forever, and for people
  outside the suite too. A private bucket makes Storage follow the same "only my suite" rule as the
  database. The cost is an extra request for a link before a photo shows. Caching on the device hides most of that.
- **Revisit if:** photo loading feels slow even with caching.

**Strip location data (EXIF/GPS) from photos** (2026-12-08, your requirement)
- **Context:** phone photos can carry where they were taken. A dorm photo's GPS = your room.
- **Choice:** strip it before upload, and add a check/test that proves an uploaded photo has none.
- **How (step 4):** re-save the picture as a brand-new 512 × 512 JPEG (`expo-image-manipulator`): only the
  pixels go in. Then *check* the bytes about to be uploaded (`findPhotoMetadata`) and refuse if any EXIF,
  XMP, IPTC or comment block is left. **Why both:** the library's docs don't promise it drops EXIF on
  every platform, so instead of trusting it we prove it, for the exact file that gets uploaded.
- **Checked:** on the web, a photo with an EXIF/GPS block came out clean. ⚠️ Not yet on Android (next
  development build), but if Android ever kept EXIF, the check would refuse the upload rather than leak it.
- **Tests:** `node scripts/test-photo-metadata.mts` (synthetic JPEGs: clean, EXIF+GPS, XMP, IPTC, comment,
  padding, cut-off files, a PNG; since 2026-12-09 also stripping an Ultra-HDR-shaped file: 21 tests). Pass a file path to check a real photo.

**Android's encoder writes EXIF + XMP back: strip, then check** (2026-12-09, found on the A5 build)
- **What happened:** the first real selfie on the development build (Samsung) was refused: the dev log said
  `photo still has: EXIF, XMP`, even after re-saving. So the ⚠️ above was right to worry, and the check did
  its job (nothing leaked).
- **Likely cause:** newer Android cameras take **Ultra HDR** photos (normal picture + a hidden brightness
  layer, the "gain map"). When `expo-image-manipulator` saves (Android's `Bitmap.compress`), Android's
  encoder writes the gain map back: an XMP block describing it, an EXIF block, an index block (APP2 "MPF")
  and a second small picture after the first one ends. ⚠️ Whether that EXIF ever holds GPS isn't confirmed:
  the dev log now prints its tags and "GPS: yes/no" (`describePhotoMetadata`) on the next selfie.
- **Options:** (a) keep refusing (selfies on these phones never work); (b) allow XMP/EXIF if their
  contents look harmless (complicated, and trusts our reading of them); (c) **cut out every block that isn't
  needed to draw the picture**, then run the same check.
- **Choice:** (c), `stripPhotoMetadata()` in `src/lib/jpegMetadata.ts`. Keeps only the JFIF header, the colour
  profile, the tables, the pixel data and the end marker; drops every other APPn block, comments, and
  anything after the end marker (the gain map picture). **Why:** it doesn't depend on what Android writes,
  and it's *stricter* than before: only pixels can ever be uploaded. The check stays as the final gate.
- **Cost:** profile photos lose the HDR brightness layer (at 512 px that doesn't matter).
- **Tested 2026-12-09:** the next selfie uploaded fine, with no `removed from photo` log, so that one came out
  of the encoder already clean (Ultra HDR seems to depend on the shot). Still ⚠️: what that EXIF held. If the log
  ever appears, note its "GPS:" part here.
- **Watch for:** if a selfie ever shows up sideways, the dropped EXIF had an Orientation tag that the
  pixels relied on (not expected, because Android re-draws the pixels upright, but unconfirmed).

**Fixed emoji list, checked by the database** (2026-12-08)
- **Options:** any text in `avatar_emoji` with a length cap, or only emoji from our list.
- **Choice:** only our list.
- **Why:** nobody can put words or odd characters in someone's avatar. The cost is that adding emoji later
  needs a small migration.

**How many emoji, and which** (2026-12-08, you asked for "as many as possible")
- **Options:** a hand-picked 18–30, or generate the list from Unicode's official emoji list.
- **Choice:** generated: 1,109 emoji (`scripts/make-avatar-emoji.mjs`). Left out, and why (all about
  saves working and emoji drawing, never about taste):
  - **Anything that's more than one character**: skin tones, families, "person + thing" combos, and emoji
    that need the invisible "show as emoji" mark (U+FE0F, as in ❤️). Phones and keyboards don't always
    agree on whether that mark is there, so a save could fail for no visible reason.
  - **Anything newer than Emoji 13.0 (2020).** Older phones can't draw newer emoji and show an empty box.
    13.0 works from about Android 11 / iOS 14.
  - **Flags** (they're two letters glued together) and **skin-tone squares** (Unicode's "component" group).
- **No censoring** (your decision, 2026-12-08): the first version blocked 🖕 🍆 💦. You said den. isn't
  about censorship and each dorm decides for itself, so 0015 put them back and the script has no
  blocklist.
- **Revisit if:** someone asks for skin tones (that needs multi-character emoji and a careful
  database check), or a roommate on an old phone sees empty boxes.

**Emoji list in its own table, not one long check rule** (2026-12-08)
- **Options:** `check (avatar_emoji in ('😀', … 1,106 of them))`, or a `private.avatar_emojis` table that
  `avatar_emoji` must point to (a foreign key).
- **Choice:** the table. **Why:** changing the list later is just adding or deleting rows, not rebuilding a
  giant rule. If an emoji is ever removed, anyone using it goes back to their initial by themselves
  (`on delete set null`). It lives in `private` with no grants, so the app can't read or change it.
  It already paid off once: un-blocking three emoji (0015) was a three-row insert.
- **Checked:** run against a stand-in database (PGlite): a normal user's save still passes the check even
  though they can't read the list (the database checks foreign keys with the table owner's rights).

**Emoji search: names plus Unicode's everyday words** (2026-12-08, you asked for search)
- **Options:** search only the emoji's official names, or add Unicode's CLDR keywords too.
- **Choice:** both. **Why:** names alone miss what people actually type: "happy", "lol" or "love" found
  almost nothing ("face with tears of joy" doesn't contain "lol"). The cost: the app's list file grew
  from ~36 KB to ~80 KB. English only for now.
- **Revisit if:** den. gets other languages (CLDR has keywords for them too).

**Sheets fit their content** (2026-12-20, your call)
- **Context:** the mockups draw Change status and Invite as full-screen pages, so the sheets were built full
  height. As sheets, that left a big empty bottom half ("way too long, so much dead space").
- **Choice:** `Sheet` defaults to `size="fit"`: only as tall as its content, pinned to the bottom, capped just
  below the top of the screen. The avatar picker keeps `size="full"` (its height changes while you search).
  Invite now scrolls too, so a short phone can still reach "In the suite" (it was cut off before).
- **Why:** Home stays visible above the sheet, so it feels like a quick layer, not a new page.
- **Differs from the mockups** on purpose: they show these as whole pages.

**Sheets on the web: plain scroll view + touch-action** (2026-12-08, bug you found)
- **Bug:** on the web with a finger, a sheet couldn't be dragged down from its scrolling part, only
  closed with ✕. True for the status sheet too. Measured with fake touches (Chrome DevTools Protocol):
  - Grid at the top: the sheet didn't move at all.
  - Gesture library's scroll view replaced by React Native's plain one: the sheet moved.
- **Fix:** `SheetScrollView` (`src/components/Sheet.tsx`) uses the plain scroll view on the web only (phones
  keep the gesture library's one). While it's scrolled to the very top it also sets CSS
  `touch-action: pan-down`, so the browser only takes a finger moving up (to scroll) and leaves a downward
  pull to the sheet. Checked: the grid still scrolls, a downward swipe scrolls back to the top first, and
  only then pulls the sheet down.
- **Second bug, same day:** with an emoji already picked, the sheet opens scrolled down to it, and then
  *nothing* dragged it, not even the title. The sheet only asked "is the scroll area at the top?", not
  "did the drag start inside it?". Fix: `onBegin` notes where the finger went down, and `SheetScrollView`
  reports its top edge (`onLayout`). A drag that starts above the scroll area always moves the sheet. One
  that starts on it moves the sheet only when it's scrolled to the top.
- **Third bug (phones only):** the top-edge check worked on the web but not on the phone. On phones the
  gesture library wraps its scroll view in an invisible box (a keyboard helper), so `onLayout`'s "y inside
  my parent" was always 0 and every drag looked like it started inside the grid. Fix: measure the scroll
  area against the sheet itself with `measureLayout` (wrappers don't matter), and work out where the drag
  started from the drag itself (`y - translationY` when it activates) instead of a separate "finger down"
  event. Lesson: a parent-relative measurement breaks as soon as a library adds a wrapper you can't see.
- ⚠️ Why the gesture library's scroll view swallows the drag on the web wasn't pinned down.
- **Revisit if:** a gesture-handler update changes how its web scroll view works.

**Emoji picker as a sheet inside the Profile page** (2026-12-08, your choice: camera badge)
- **Options:** a sheet from the camera badge, or an always-visible emoji row on the page.
- **Choice:** the badge opens a sheet (design's camera badge), drawn *inside* the Profile page rather than
  as its own screen. **Why inside:** the page already shows "saving… / saved" and the error toast, so an
  emoji save gets them for free. Photo buttons join the same sheet in step 4.

**A new file name for every photo, and no overwriting** (2026-12-08)
- **Context:** your requirement: cache photos on the device by file path.
- **Options:** one fixed file per person (`<id>/avatar.jpg`, overwritten each time), or a new random name
  per upload.
- **Choice:** a new name per upload, and no UPDATE rule at all, so nobody can overwrite or move a file.
- **Why:** with one fixed name, a phone that cached the old photo would keep showing it. A new name = a new
  cache entry. Not allowing overwrites also means one less rule to get wrong. Cost: the app must delete the
  old file after switching (step 4).

**Photo size: 512 × 512, JPEG quality 0.8** (2026-12-08)
- **Why:** the biggest avatar is 120 points, about 360 pixels on a sharp phone screen, so 512 is crisp with
  room to spare. Around 50 KB a photo: fast on dorm Wi-Fi, and far under the 1 MB limit.
- **Revisit if:** photos ever get shown bigger (a full-screen view).

**Signed links last 1 hour, signed in batches** (2026-12-08)
- **Options:** minutes (tighter, but the web re-downloads every time a link changes), 1 hour, or days.
- **Choice:** 1 hour, kept in memory until 5 minutes before it runs out; paths asked for together are signed
  in one request. **Why:** someone who leaves can only use an old link for up to an hour (they'd already
  seen the photo anyway), and an hour covers a normal session. On a phone the link barely matters: the
  picture is cached by path.
- **Revisit if:** someone wants removal to cut off photos faster.

**Show the new photo before it's uploaded** (2026-12-08)
- **Options:** a spinner until the upload is done, or show the phone's own copy at once.
- **Choice:** at once (a `data:` link of the cleaned JPEG, `primePhoto`), with a spinner on the badge.
  `avatar_path` is only saved *after* the upload works, so roommates never get a path to a missing file.
- **Why:** "no dead screens" (the design rules), same feel as an emoji.

**One photo at a time, delete only the previous file** (2026-12-08)
- **Problem:** "delete every file except my new one" breaks if two uploads overlap: the first one's tidy-up
  deletes the second one's file.
- **Choice:** the avatar can't be tapped while a photo uploads, and after a save only *the photo it replaced*
  is deleted. A sweep of the whole folder only happens when an upload is refused for being full.

**At most 3 files in your photo folder** (2026-12-08)
- **Context:** without a limit, one account could upload thousands of 1 MB files and use up the project's
  storage (same worry as the 500-item list cap, finding 3).
- **Choice:** upload is refused while you already have 3 files. 3 = the old photo + the new one + one spare
  in case a delete fails.
- **Step 4:** the app now does clean up first: an upload refused for being full deletes everything but your
  current photo (`tidyMyPhotos`) and tries once more.

**Which photo is mine: a column on `profiles`** (2026-12-08)
- **Options:** look at whatever file is in the person's folder, or save its path in `profiles.avatar_path`.
- **Choice:** the column. **Why:** roommates already get profile changes live (0012), so a new photo shows up
  for them with no extra listening. The database checks the path is inside your own folder, so nobody can
  show someone else's photo as theirs.

### Build and tooling

**EAS cloud build vs a local Android Studio build** (2026-12-08)
- **Choice:** EAS cloud. **Why:** no Android Studio or Java on your PC, and less setup.
- **Revisit if:** build queue times or free-build limits get annoying.

**Development builds compile for `arm64-v8a` only** (2026-12-19, your decision)
- **Context:** the Google sign-in build hit the free plan's 45-minute limit and was stopped mid-compile
  (no error). Earlier builds ran at `NORMAL_PLUS` priority in about 20 min; this one ran at `NORMAL`.
- **Options:** retry as-is, pay for faster builds, or compile less.
- **Choice:** `eas.json` → `development` → `env.ORG_GRADLE_PROJECT_reactNativeArchitectures = "arm64-v8a"`.
  Gradle treats `ORG_GRADLE_PROJECT_*` environment variables as project properties, and React Native reads
  `reactNativeArchitectures` to decide which processor types to compile its C++ for (default: all four).
- **Why:** the native code (Reanimated, MapLibre, React Native itself) gets compiled once instead of four
  times. Nearly every phone from the last ~8 years is arm64.
- **Cost:** that dev APK won't install on 32-bit phones or x86 emulators. Preview and production builds
  still include everything.
- **Revisit if:** testing on an emulator or an old phone.

**Edge Functions are left out of the app's checks** (2026-12-09)
- `tsconfig.json` excludes and `eslint.config.js` ignores `supabase/functions/`. **Why:** that code runs in
  Deno on Supabase (it uses `Deno.serve` and `npm:` imports), which the app's TypeScript and ESLint don't
  know. Check it with `npx deno check supabase/functions/delete-account/index.ts` instead.

**Node scripts are linted as Node** (2026-12-10)
- `eslint.config.js` has a block for `scripts/**/*.js`: CommonJS, with Node's built-in names (`require`,
  `module`, `__dirname`, `__filename`, `process`). **Why:** `scripts/icons/make.js` failed the full lint
  on `__dirname`. Telling ESLint where it runs keeps it checked; ignoring it (like `supabase/functions/`)
  would hide real mistakes. The names are listed by hand rather than using the `globals` package,
  because that's only installed as a dependency of ESLint itself, not ours, and could vanish in an update.

**Eased timing, no springs.** **Why:** the springs wobbled, and you want motion quick and calm (150–300 ms).

**Haptics switch saved on the phone, and kept after sign-out** (2026-12-08)
- **Context:** you asked for "haptics on/off (saved on the device)".
- **Options:** save per account in the database; save on the phone as a `den.` key (wiped on sign-out);
  save on the phone under a separate `device.` key (kept).
- **Choice:** `device.haptics`, kept after sign-out. My call on the "kept" part.
- **Why:** it's a preference about the phone in your hand, not about you, so it shouldn't vanish when you
  sign out or follow you to another phone.

**One wrapper for every buzz** (2026-12-08)
- **Options:** check the switch in all 29 places, or one module with the same function names.
- **Choice:** `src/lib/haptics.ts`. **Why:** one place to change, and nothing can forget to check the
  switch. Files only changed their import line.

**Motion follows the phone, no in-app override** (2026-12-08)
- **Context:** you asked for motion "following the phone's reduce-motion setting". The design's row has a
  chevron, which hints at choices (e.g. "always reduce").
- **Choice:** follow the phone only. Reanimated already does this by default, so no code was needed beyond
  showing it. On Android the row opens the phone's accessibility settings.
- **Revisit if:** someone wants den. calmer than their phone. Reanimated's `<ReducedMotionConfig mode=…>`
  can force it (it logs a warning in development).

**Website animations run as CSS transitions** (2026-12-20)
- **Context:** on your S24 in Chrome, sheets on den.ericzhong.ca felt laggy, not 120Hz. Measured on a
  production build with the CPU slowed 4×: right after a tap, building the new screen blocked JavaScript for
  ~40ms + ~100ms. Reanimated's web animations are worked out frame by frame in JavaScript, so the invite sheet
  first appeared already ~60% of the way up, and the rest ran at 12–18ms a frame (120Hz needs 8ms).
- **Options:** make screens cheaper to build (helps, never fully fixes it); drop or shorten the animations
  (you wanted to keep them); hand them to the browser as CSS transitions.
- **Choice:** CSS transitions, website only, via Reanimated 4's own CSS support (on web it writes real
  `transition` styles; checked in `node_modules/react-native-reanimated/src/css/web/managers/`). Same
  durations, curves converted to their exact `cubic-bezier` twins. Phone code paths untouched.
- **Why:** the browser's compositor runs transform/opacity transitions on its own thread, so they keep going
  while JavaScript is blocked. After: the sheet starts fully off-screen and glides every frame.
- **Cost:** two code paths in the converted files (web/phone). Only transform and opacity can be handed off.
  Drags still run in JavaScript (they follow the finger), with the transition switched off meanwhile.
- **Not converted:** press-shrink, chip pop, status word swap and similar small ones. Short, and they play
  while nothing else is busy.
- **Revisit if:** a new big animation feels choppy on the website: use the same `webTransition` pattern.

**README demo = one animated WebP** (2026-12-23)
- **Choice:** `docs/readme/demo.webp`: 24 seconds, 60 frames a second, about 12 MB (it was 25 a second and 6.6 MB; you asked for smoother). It's the real web app with made-up
  roommates, filmed one frame at a time, then placed in phone frames with zooms and captions.
- **Why not a GIF or a video:** a GIF only has 256 colours. GitHub doesn't play a video file from the repository
  in a README; it has to be uploaded through GitHub's own editor.
- **Cost:** it's a recording, so it goes out of date when the screens change.

**Release = an APK on our own website, not Google Play** (2026-12-23, your decision)
- **Context:** a new personal Play account must run a closed test with 12 testers for 14 days before going public.
- **Choice:** the release is the website's download button. The file lives in the releases of the public GitHub `den` repository (one repository for code and downloads, decided 2026-12-23; it has to stay public for the download to work).
- **Cost:** people see Android's "unknown apps" warning, and phone-code updates mean downloading again. Android's
  developer verification (worldwide in 2027) means registering the app in Play Console, which needs no listing or testers.
- **Revisit if:** 12 testers ever turn up. ROADMAP has the Play-only list.

**Encrypted saved login** ★ (2026-12-23)
- **Options:** keep AsyncStorage; put the login in `expo-secure-store` (meant for short values, a session is too long);
  or keep the key in the Keystore and the encrypted login in AsyncStorage (Supabase's "LargeSecureStore" idea).
- **Choice:** the last one, with AES-256-GCM from `expo-crypto` instead of the AES-CTR library in Supabase's example.
- **Why:** GCM also notices tampering, runs as native code, and both libraries were already in the installed build.
- **When things go wrong:** key lost or text changed → signed out. Keystore error while reading → the login is kept for
  next time. Keystore error while saving → signed in until den. closes, never saved readable.
- **Limit:** protects copied files, not a phone that's unlocked or fully taken over.

**Release build settings** (2026-12-23)
- `eas.json` production: an APK, `autoIncrement` with `appVersionSource: remote` (Expo remembers the number), 32 + 64-bit
  ARM only (x86 is mostly emulators). Every profile names its `environment`, so none can end up on the wrong database by default.
- `app.json`: `allowBackup: false`, and `SYSTEM_ALERT_WINDOW` (draw over other apps, from Expo's template) is blocked.
- **Signed over-the-air updates: no.** Expo only offers them on paid plans. Two-step sign-in on Expo stands in for them.
- **`react-native-worklets` stays at 0.13.0** although Expo suggests 0.13.3: it stops the app if its JavaScript doesn't
  match the installed build. Move it together with the next development build.
- **`npm audit` (9 warnings, 2 high) accepted:** minimatch comes with Expo's build tools; css-select/css-what/domutils come with
  `react-native-svg`, which only gets den.'s own drawings, never people's input. Never `npm audit fix --force`.

**Backups: our own script, every Sunday** (2026-12-23)
- **Why:** the free Supabase plan has none, and `supabase db dump` needs Docker. `scripts/backup-den.ps1` uses `pg_dump`,
  checks the file really holds profiles and logins, then deletes its own copies older than 7 days (`/privacy` promises that).
- **Automatic:** a Windows task runs it daily just after midnight (or once the computer is on), and it only makes a backup
  if there's none since Sunday. Daily, so a missed Sunday is caught up and old copies go on time.
- **Password:** saved with PowerShell's `Export-Clixml`, which Windows encrypts for this account only (DPAPI). Trade-off:
  any program running as you could open it. Typing it weekly was safer, but easy to forget.
- **Limit:** one computer, without photos. If it stays off for over a week, old copies are deleted late.
- **Test it:** `scripts/test-backup.ps1` (pretend database tools).

**No Prettier.** **Why:** the files were never Prettier-formatted, and running it would rewrite everything.
TypeScript + ESLint are the checks.

### Calendar

**Calendar block colours: Busy = the person's colour, Free = near-white, Team = deep teal**, decided 2026-12-20
(replaces the earlier "Team = calm blue, Busy = grey, Free = green")
- **Context:** the user asked for the default block (Busy) to wear the person's chosen avatar colour, Free to be
  white/grey, and a Team colour that fits.
- **Busy:** `avatarColors[person.color]` (bg + text), so a week reads as *theirs* at a glance. Done in
  `tagStyle(kind, color)` in `TomorrowCard.tsx`; `KindTag` / `TomorrowCard` take a `color` prop and fall back to
  *my* colour (my own calendar pages leave it out).
- **Free:** `#F7F8F9` with a `#D6D8DC` hairline and muted text (`kindColors.free`). Open time should look like
  empty space, quieter than any event. The hairline is what keeps it visible on a white card.
- **Team:** solid `#16756E` with white text (`kindColors.team`). The old calm blue clashed with the **sky** avatar
  colour, so a sky person's Busy and Team would look the same. No avatar or status colour is teal, and being
  solid (like the black Plan tag) says "group thing". White on it is about 5.5:1 contrast.
- **Small grid too (same day, user's ask):** busy slots in the person's colour, free slots near-white with a
  hairline. Busy cells now get the pop-in (they're the coloured ones); past days fade with opacity on the
  cell's wrapper, because the cell's own fade-in animation owns its opacity.
- **Revisit if:** a teal avatar colour is ever added.

**Open rows only after an event**, decided 2026-12-20 (while building Task 1)
- **Context:** the plan says gaps of 60+ min between 8:00 and 23:00 become "Open", but its own test case
  (events at 10:00 and 13:00) expects no Open row for 8:00–10:00.
- **Choice:** Open rows fill gaps between events and after the last one, never before the first. Matches the
  design mockup, which starts with the first event.
- **Cost if wrong:** someone free all morning shows the morning as nothing rather than "Open". One line to change
  in `buildTomorrow`.

**An event counts for the day it starts**, decided 2026-12-20
- **Context:** Tomorrow lists one day; an event from 23:00 today to 1:00 tomorrow is on both.
- **Choice:** it's in today's list, not tomorrow's. The week grid still uses real overlap, so it blocks the
  right slots either way.

**Imports always refresh the phone's half of a row, even on edited events**, decided 2026-12-20 (Task 2)
- **Context:** the plan said "edited event → update times only". But each row keeps the user's edits in
  separate columns (`title_override`, `kind_override`, `removed`) and the display already lets them win.
- **Choice:** an import rewrites `starts_at`, `ends_at`, `title`, `kind` on every row and never writes the
  edit columns. Same result on screen, with one plus: switching a calendar to "busy only" wipes the real
  titles from the database even on edited or removed events, so nothing private lingers.
- **Side effect:** if you renamed an event but didn't pick a kind, and its calendar later switches to Team,
  it becomes Team. The kind you'd see follows the calendar until you pick one yourself.
- **Alternative:** skip edited rows entirely except for times. Simpler to explain, but would leave old titles
  stored on edited rows after a privacy downgrade.

**Each sharing choice shows an example of what roommates see**, decided 2026-12-20 (Task 6)
- **Context:** four modes (Not shared / titles / "Busy" / team) are easy to mix up from their names alone.
- **Choice:** every option in the sheet has a mini Tomorrow row ("they see 10:00 Chem lab Busy"), using a real
  event name from that calendar when den. has one. Showing beats explaining.

**On the website, calendars are read-only**, decided 2026-12-20 (Task 6). Since 2026-12-22 only true for calendars
from an Android phone: ones added by link are imported by the website itself, so they can be changed there.
- **Context:** a mode change only reaches the database's events when a phone imports.
- **Choice:** the web page lists calendars and their modes but can't change them. Otherwise switching a calendar
  to Not shared on the web would leave its events visible until the phone next opened den., which feels like a
  privacy bug. Event edits do work on the web (they act on rows directly).

**Hidden events stay listed (faded) on my Calendar page**, decided 2026-12-20 (Task 6)
- **Choice:** the row stays, faded and crossed out, with "Show it again" in its sheet (`restoreEvent`). Without
  that, the only way back was Hold to reset, which throws away every other edit too.

**"Removed" events are kept as tombstones**, decided 2026-12-20 (spec; built in Task 3)
- **Context:** removing an event in den. can't delete it from your phone (den. only reads calendars). If den.
  just deleted the row, the next import would see the event on the phone and add it straight back.
- **Choice:** the row stays with `removed = true`. Roommates can't see it (the read rule checks `not removed`);
  you can (so the app knows not to re-add it). When the event is deleted from the real calendar, the next
  import deletes the row for good. "Hold to reset" deletes every row, and the calendar list.
- **Term:** a *tombstone* is a row that only exists to say "this was deleted on purpose".

**Your calendar list is private, even from suitemates**, decided 2026-12-20 (spec; built in Task 3)
- **Why:** calendar names ("Therapy", "Job hunt") and which ones you keep off say more than the events you chose
  to share. Roommates only need the events, so `calendar_sources` has no suitemate read rule at all.

**Leaving a suite keeps your calendar rows**, decided 2026-12-20 (Task 3)
- **Context:** `locations` are deleted when you leave. Calendar rows aren't.
- **Why:** they're your own data and still match your phone; the read rule checks your suite live, so
  ex-suitemates stop seeing them the moment you leave, and a new suite sees them when you join. Deleting would
  only force a re-import. Adding or changing rows needs a suite (like the map); deleting doesn't, so Reset
  still works on its own.
- **Cost if wrong:** a person who leaves den.'s suites for good keeps rows nobody can see until they delete the
  account (which deletes them).

**`loadEvents` returns `null` on failure, not an empty list**, decided 2026-12-20 (Task 4)
- **Context:** the plan's signature was `Promise<CalendarEventRow[]>`.
- **Why:** an empty list means "no calendar", which draws the "No calendar yet." card. A dropped connection would
  wrongly tell you your roommate has no calendar. `null` lets the page show nothing instead.

**"No calendar yet." on your own page is text, not a link (until Task 6)**, decided 2026-12-20 (Task 4)
- **Why:** Settings → Calendar doesn't exist until Task 6; a link now would open a dead page. Task 6 adds the
  shortcut.

**Browser check uses the fake session, not dashboard rows**, decided 2026-12-20 (Task 4)
- **Context:** the plan said the user would insert two test rows in the dashboard.
- **Why:** `scripts/local/fake-session.js` already answers every database call inside the browser, so it got
  pretend calendar rows instead. Same check, nothing written to the real database.

**Phone ids capped at 200 characters**, decided 2026-12-20 (Task 3)
- **Why:** `calendar_key` / `source_key` come from the phone and are never shown, but without a limit a tampered
  app could store huge strings. Android's ids are short numbers; 200 is far above anything real.
  ⚠️ not checked against iOS's id format (iOS is later).

**No live updates for calendar tables (yet)**, decided 2026-12-20 (Task 3)
- **Why:** calendars change at most every 10 minutes (auto-import), and a roommate's page loads them when
  opened. Adding a table to Realtime later is one line. ⚠️ revisit if pages look stale in testing.

---

**Calendar import: the event key** (`sourceKey`), decided 2026-12-20 (Task 5)
- **Context:** an import finds "the same event" in the phone and in the database by its key, and that's what
  keeps a rename or "remove" made in den. The plan said "event id + start time". But then moving an event to
  another time would change its key, and the edit would be lost on every move.
- **Choice:** a one-off event's key is its phone id (`42`): move it anywhere, same key. Every repeat of a
  repeating event shares one id on Android, so repeats get `id@local-day#n` (`9@2027-01-13#0`): moving one
  later that day keeps its key. Android's own per-repeat "instance id" is documented as able to change, so
  it isn't used.
- ⚠️ **Limitation:** a repeat moved to another *day* gets a new key, so its den. edit is lost. And the first
  time you change a single repeat in Google Calendar, Android splits it into its own event with a new id, so
  that change loses its den. edit too (later moves of it keep it).

**Calendar permission: ask for read only**, decided 2026-12-20 (Task 5)
- **Context:** `app.json` blocks `WRITE_CALENDAR` (den. promises it never changes your calendar). But
  expo-calendar's `requestCalendarPermissions()` asks Android for read *and* write together, and answers
  "denied" if either is refused, so it would say "denied" even after you tapped Allow (checked in its source).
- **Choice:** on Android, ask with React Native's `PermissionsAndroid` for `READ_CALENDAR` only. expo-calendar's
  reading functions only need read. iOS (later) uses expo's own request.

**Calendar lives on Profile, with a preview of what roommates see**, decided 2026-12-20
- **Context:** Settings → Privacy → Calendar showed your raw events (real names, edit buttons) but never the
  result, so it was hard to tell what roommates actually saw.
- **Choice:** a "your week, as the suite sees it" section on Profile (next to "how your roommates see you")
  plus a row into the calendar page, which shows the same preview at the top. One entry point, not two.
- **Why this way:** the preview reuses the roommate page's maths and cards on the same rows roommates read,
  so it can't drift from the real thing. Putting the whole calendar page inside Profile was rejected: too long.
- **Cost:** one more scroll on Profile. Calendar is no longer under "privacy" in Settings, though it is a privacy setting.

**Calendar preview on Home; events edited from the detailed week**, decided 2026-12-20 (replaces "Calendar
lives on Profile, with a preview" above)
- **Context:** the user wanted the preview where it's seen (Home), and Profile and "your calendar." slimmed down.
- **Choice (user's):** Home ends with "Your week" (`SchedulePreview`). Profile keeps only the Calendar row.
  "your calendar." keeps connect, calendars, Import, Reset. The "next 7 days" list is gone; editing moved to
  my own detailed week: tap an event → small "Edit" pill on its card → the same `EventSheet`.
- **Hidden events:** the list was the only way to un-hide one, so my own week now draws them faded and struck
  through (`buildWeekDays(rows, now, withHidden)`). Roommates never get removed rows (the database filters them).
- **How edits show at once:** the week screen keeps an `edits` map laid over the loaded rows; a failed save
  puts the old values back. `WeekEvent` gained `id` and `removed`; the picked card is tracked by row id.
- **Gotcha (web):** the Edit pill can't sit inside the card's close button (nested `<button>` error), so the
  card is a plain view with the text as one button and Edit as another.
- **Cost:** the import covers two weeks but the week view shows one, so next week's events can't be edited
  until it starts. Fix if it bites: next/previous-week arrows on the week sheet. `upcomingDays` is now only
  used by its tests.
- **Not done:** the desktop board's Home column doesn't show "Your week" yet.

**Weeks run Sunday → Saturday, with a tap-through to exact times**, decided 2026-12-20
- **Context:** Monday → Sunday meant that on a Sunday the grid showed six days that were already over (the
  user saw old classes and thought the calendar was broken).
- **Choice (user's):** Sunday → Saturday, today circled, past days washed out, a >─── "now" marker, and a
  "See exact times ›" sheet with the whole week, hours down. A rolling "next 7 days" grid was offered and not picked.
- **Cost:** on a Saturday the grid is still mostly past days; the washed-out colours are what keep that readable.
  Narrow columns cut names short; tapping a block shows the full name.

**Calendar syncs only while den. is open**, decided 2026-12-20 (Task 5)
- **Choice:** import on open and on each return to the front (at most every 10 min). No background task
  (`expo-background-task` was offered for the build and declined): simpler, no battery or Play questions.
- **Cost:** if you don't open den. for a while, roommates see your calendar as it was when you last did.

**"Team" from guests**, decided 2026-12-20 (Task 5)
- **Choice:** an event counts as having guests if its guest list has anyone besides the calendar's own account
  (`ownerAccount`). A solo event usually lists nobody, or only you.
- **Cost if wrong:** if a calendar app lists you under a different email, a solo event would show as Team.
  Fix: also ignore the event's `organizerEmail`.

**Phone calendars and pasted links are told apart by the key**, decided 2026-12-22
- **Context:** iPhone people only have the website, which can't read a phone's calendar, so they'll paste a
  calendar link instead. Both kinds share the same two tables.
- **Choice:** linked calendars get a key starting `link:`. Each import only compares its own kind.
- **Why:** no change to the existing tables, and both kinds reuse the same merge rules.
- **Order matters:** phones must have this update before anyone can add a link, because an older app would
  delete the linked events.

**A pasted calendar link gets its own locked table**, decided 2026-12-22
- **Context:** the link can open someone's whole calendar, and it has to be saved so den. can check for changes.
- **Options:** a `url` column on `calendar_sources`, or a separate table.
- **Choice:** a separate table the app has no permissions on.
- **Why:** the app reads `calendar_sources` directly, so one wrong permission there would show the link. A table with no
  permissions at all is hard to open by accident.
- **Cost:** den. can't show you a link you already pasted. To change one, remove the calendar and add it again.

**A linked event's key uses the date written in the file**, decided 2026-12-22
- **Context:** an import finds "the same event" by its key. Android's key uses the day in the phone's own time zone.
- **Choice:** `link:<calendar>:<hash of the event's id>`, and `@<original day>#<n>` for repeats, with the day exactly as
  the calendar file writes it.
- **Why:** the same link gets read on a phone in one time zone and a laptop in another. A converted day could differ,
  and the import would delete the event and add it again without your edits.
- **Plus:** a repeat moved to another day keeps its key, so it keeps your rename (on Android it doesn't).

**If a calendar file looks wrong, change nothing**, decided 2026-12-22
- **Context:** events missing from an import get deleted. A download cut in half looks like many deleted events.
- **Choice:** no `END:VCALENDAR`, a line that makes no sense, or too much work → `retry` for that calendar.
- **Cost:** one broken line in a calendar stops that whole calendar from updating. Better than losing edits.

**Reset clears the edits instead of deleting the events**, decided 2026-12-22, replaced 2026-12-25 (below)
- **Context:** "Hold to reset calendar" used to delete every event, then import them again. With links, the second half
  can fail (a dead link, den.'s server down), and those events would be gone.
- **Choice:** set the rename, the kind and "hidden" back to empty, then import as usual.
- **Why:** an import already makes everything else match the real calendar, so the result is the same, and nothing is
  lost when a link can't be read.

**Sharing less doesn't wait for the import**, decided 2026-12-22
- **Context:** the import used to be what hid a calendar, but it opens every shared link first (up to 10 seconds). Lock
  the phone in that time, and roommates could still see what you'd just hidden.
- **Choice:** saving "Not shared" deletes that calendar's events right away, and "Busy" wipes their names. The import
  still runs after, as a backup.
- **Why:** hiding something is a privacy promise, so it can't depend on someone else's website being fast.

**Help for finding a calendar link is text steps in den., not links to help pages**, decided 2026-12-22
- **Context:** Apple's, Google's and Microsoft's help pages cover far more than the one link den. needs.
- **Choice:** 3 or 4 short steps each, using the companies' own button names, in one file (`calendarLinkCopy.ts`).
- **Why not screenshots:** they'd go out of date faster than words, and make the website heavier.
- **Cost:** when a company renames a button, the steps are wrong until someone changes them.

**Reset forgets the calendars too**, decided 2026-12-25
- **Context:** Reset only undid edits, so on a phone every calendar was still listed afterwards and it looked broken
  (your report).
- **Choice:** delete all my `calendar_sources` (pasted links go with them, `on delete cascade`), then all my
  `calendar_events`. No import afterwards.
- **"Connected" now means** access is allowed **and** a phone calendar is listed (`hasPhoneCalendar`). Android's
  permission survives a reset, so going by permission alone would list everything again the next moment.
- **Cost:** pasted links have to be pasted again. The hold warning says so.

**New calendars copy how you share now; the first ones show event names**, decided 2026-12-25 (your call; replaces
"starts as Not shared")
- **Context:** connecting a calendar and then seeing nothing made the feature look useless.
- **Choice:** nothing listed yet → `FIRST_MODE = 'titles'`. Otherwise `modeForNew` in `merge.ts` copies the current
  choice, for phone calendars and pasted links alike: all titles → titles, all "Busy" → "Busy", all Not shared →
  Not shared. Calendars already listed keep their setting.
- **Mixed settings (my call):** there's no single "current choice", so it takes what most have, and a tie goes to the
  more private one. Team counts as titles.
- **Where:** the app sets it. The database's `add_calendar_link` still saves links as `off`, then the app switches
  them, so no migration was needed. If the switch fails, the calendar just stays Not shared.
- **Cost (privacy):** on the first connect, event names reach roommates before you've looked through your calendars. The connect card
  says so first. `'busy'` (times only) would be the more private first choice: a one-word change.

**Buttons buzz on a finished tap**, decided 2026-12-25
- **Context:** `PressableScale` buzzed in `onPressIn`, which also fires when a scroll starts on a button.
- **Choice:** buzz in `onPress`, which a scroll cancels. The shrink stays on finger-down. `HoldToConfirmRow` has no
  tap to wait for, so it starts 150 ms later (React Native's `unstable_pressDelay`).
- **Cost:** the buzz comes when the finger lifts, a moment later than before. The delay prop has "unstable" in its
  name, so check it when upgrading React Native.

## 8. Decisions in progress (undecided)

**How den. reaches real users**
- **Context:** the development build is internal-only.
- **Options:** Google Play (internal testing → public), a direct APK link, EAS Update for over-the-air JS updates.
- **What mattered:** effort, review time, the Play Store's data-safety and privacy rules, how roommates install it.
- **Choice:** undecided (you asked not to decide yet; nothing in Map step 6 locks it in).
- **Revisit when:** roommates are ready for a week-long trial.

**Website preview builds** (discussed 2026-12-20)
- **Context:** Cloudflare can build a test copy of the site for every non-`main` branch.
- **For now:** off. Everything is pushed straight to `main`, so previews would never run; `npm run site:dev`
  is the local test copy, and Cloudflare's Deployments page can roll back a bad push.
- **Plan for a real launch:** turn previews on (Worker → Settings → Build; preview command
  `npx wrangler preview --config site/wrangler.jsonc`, not the default), work in branches, merge to
  `main` through a pull request. At the same time: a separate Supabase project for real users (previews
  stay on `den-dev`), and the Play Store key's SHA-256 added to `assetlinks.json`.
- **Revisit when:** people outside the suite start using den.

**How photos are cached on the device** (requirement decided 2026-12-08, method not yet)
- **Requirement:** cache by file path, so a photo isn't downloaded again every time. Each upload gets a new
  path, so a new photo is never hidden behind an old cached copy.
- **Options:** ⚠️ to check against the docs in step 4: e.g. `expo-image` with a cache key, or saving files
  ourselves with `expo-file-system`.
- **Choice:** undecided.

**Background location (Map v2)**
- **Options:** stay foreground-only, or share in the background + arrive/leave alerts.
- **What mattered:** privacy, battery, Google Play's background-location declaration, needing push notifications.
- **Choice:** undecided (roadmap "later").
- **Decided 2026-12-20: dropped.** Google Play wants a declaration, a video and a review for background
  location, which is too much hassle for den. `isAndroidBackgroundLocationEnabled` and
  `isAndroidForegroundServiceEnabled` are `false` from the calendar build on; the Map shares only while den. is open.

**Push notifications** (plan started 2026-12-09; A5 test code built 2026-12-09)
- **Context:** roadmap "Push notifications (opt-in pings)", and Nudge depends on it. Settings shows the
  section greyed out until then.
- **Rule already decided (2026-12-09): signing out everywhere must delete ALL of my push tokens.** A push
  token is the address a phone gets notifications at. It doesn't expire when you sign out, and sending to it
  doesn't need the access token, so a lost phone would keep showing "Jordan's asleep" forever otherwise.
  - Delete them **before** `signOut({ scope: 'global' })`, while this device is still signed in, e.g. a
    database function that deletes every token row where `user_id = auth.uid()`. The other phones can't do
    it themselves: by the time they notice they're signed out, they have no session to do it with.
  - If deleting the tokens fails (offline), stop and don't sign out, same as today's error.
  - Normal sign-out (`scope: 'local'`) should delete **this phone's** token only. Deleting your account
    deletes them through the cascade (`on delete cascade` from the user).
  - The sender should also delete any token the push service reports as no longer registered.
- **Plan approved 2026-12-09** (Part A = native setup + one development build; Part B = everything else,
  JS/SQL/server only, on that same build):
  - **Delivery:** Expo's push service (it talks to Firebase Cloud Messaging for us). Firebase project +
    `google-services.json` (public identifiers, Expo says it can be committed). The FCM V1 **service account
    key** is secret: uploaded to EAS only, local copy deleted. Expo "Enhanced Security for Push" on; its
    access token lives only in Supabase Edge Function secrets.
  - **Updates:** `expo-updates` with `runtimeVersion: { policy: "fingerprint" }`. A build and an update
    match only when their native fingerprints match, so an update that needs a library the build lacks is
    never downloaded. Caveat: edits inside our own function-style plugin may not change the fingerprint.
  - **Sending:** not a webhook (it fires on every change, so a burst = many pings). Instead a trigger on
    `statuses` writes/overwrites one queue row per person ("send after now + 30 s" = the debounce), and
    Supabase Cron (`'30 seconds'` schedule, supported on Postgres 15.1.1.61+) calls the `send-pings` Edge
    Function only when something is due. **Real-world delay: about 30–60 s after the last change** (30 s
    debounce + up to 30 s until the next cron tick), plus a few seconds for Expo/FCM. **Since 0022: about
    10–15 s** (10 s debounce + 5 s ticks; see "Faster pings" below).
  - **Cron → function auth:** a dedicated random secret, not Supabase's master key in Vault (Supabase warns
    the decrypted key passes through pg_net's readable request queue).
  - **Tokens:** `push_tokens` with no table grants (unreadable from the app), changed only through checked
    functions (save / forget this / forget all mine). Saving a token takes it away from any other account
    (shared phone). Dead tokens deleted on `DeviceNotRegistered` (immediate ticket, or receipts checked 15+
    min later; Expo keeps receipts 24 h).
  - **Who gets pinged:** never the person who changed; ~~never anyone whose own status is Sleeping~~
    (replaced 2026-12-10 by the "Sleep time" setting, see "Notification settings" below); only if
    "Let the suite know" was on (saved as a new `statuses` column); respecting each person's panel.
  - **Settings panel:** ~~defaults: everything on, hush off, no quiet hours; "hush when someone sleeps"~~
    (replaced 2026-12-10, see "Notification settings" below). Quiet hours use the phone's time zone, read
    with `expo-localization` (added to the build as insurance: adding it later would need a new build).
  - **Permission:** asked after joining/creating a suite with a friendly card, never on first launch.
    Denied → Settings shows "Off in your phone settings" + `Linking.openSettings()`.
  - **Tap** → that roommate's page (Home if they've left).
  - **Icon:** black, white "d", Home-green dot `#3DBE6A`; notification accent the same green. No light/dark
    icon variants: Android 13 themed icons (the monochrome layer) cover "match my phone".
  - **Splash: light only for now** — `#F2F3F5` + black "den." + green dot; the in-app animated splash (dot
    cycles the status colours) matches it exactly. **Why not dark too:** `userInterfaceStyle` is `"light"`,
    and the docs don't say whether the dark native splash still shows then, while React Native most likely
    reports "light" in that case, so the in-app splash couldn't match. Switching to `"automatic"` could darken
    Android's own dialogs/keyboard/crop screen. **Revisit:** dark theme + dark splash + `automatic` together
    in one future build (ROADMAP).
  - **Alternate app icons: skipped (2026-12-09).** Checked `expo-alternate-app-icons` (v11), `expo-dynamic-app-icon`
    and `@howincodes/expo-dynamic-app-icon`: none states SDK 58 support; all swap the launcher by disabling
    `MainActivity` in favour of an `activity-alias`, with open bugs (activity recreated on every dark-mode
    change; app won't open after first switch; duplicate icons; broken `den://` links). Notification taps and
    deep links go through that same activity. A dot-colour picker would need its own build later (ROADMAP).
- **Step A3 done (2026-12-09): native libraries + config, no app code yet.**
  - Installed with `npx expo install`: `expo-notifications` (receives pings), `expo-updates` (JS-only
    changes reach the phone without a new build), `expo-splash-screen` (launch screen), `expo-localization`
    (time zone for quiet hours). All four have native code, so they must be in the one build.
  - `app.json`: `android.googleServicesFile`, `runtimeVersion: { policy: "fingerprint" }`, splash plugin
    (`#F2F3F5`, image width 200, no `dark` block), notifications plugin (`icon`
    `./assets/notification-icon.png`, `color` `#3DBE6A`, `defaultChannel` `"status"`), and
    `expo-localization` with default options.
  - **Notification channels:** `"status"` (status-change pings) is the default. Nudge gets its own
    `"nudges"` channel later, so people can mute or tune nudges in Android settings without losing status
    pings. Android won't let an app change a channel's importance or sound after creating it, so each one
    needs to be right from the start. Channels are made in JS, so adding `"nudges"` later needs no new build.
  - **Gotchas to remember:**
    - `notification-icon.png` doesn't exist until step A4. The docs say it must be a 96×96 PNG, all white
      on transparent, or Android shows a grey square.
    - Part B must create the `"status"` channel (`setNotificationChannelAsync`) **before** asking
      permission or getting a token; on Android 13+ the permission prompt won't appear otherwise.
    - The docs say neither dev builds nor Expo Go show the real splash. Check it on a preview build.
  - `eas.json`: new `preview` (installable APK, channel `preview`) and `production` (channel `production`)
    profiles. A **channel** is the label a build listens on: `eas update --channel preview` reaches only
    preview builds. The development build loads JS from my computer, so it gets no channel.
- **Step A4 done (2026-12-09): icon + splash images.**
  - **Icon concept chosen: "1 · the full stop"** (from `design/App icon — three concepts`): white "d" plus
    the green period from "den." on black. Picked over "lights on" (dot inside the d) and "status badge"
    (dot on the corner) because it matches the logo exactly and still reads at notification size.
  - Made with **`scripts/icons/make.js`** (how to run it is in the comment at its top). It needs two tools
    that are deliberately **not in `package.json`**: `opentype.js` reads the real Figtree ExtraBold font file
    to get the letter shapes, `@resvg/resvg-js` turns the drawn SVG into PNGs. Install them just for the run
    with `npm install --no-save ...` (leaves `package.json` and the lockfile untouched). **Why not dev
    dependencies:** the icons change maybe once a year, and the app shouldn't carry tools it never uses.
    The script also writes a check sheet, `scripts/icons/preview.png`, which is git-ignored and never goes into
    `assets/`. Its second row shows the circle-masked icon at `MARK_SCALE` 1 / 0.93 / 0.86 at real
    home-screen size (48dp = 144px on a 3× phone) on a dark wallpaper, between plain placeholder "apps".
    `--preview-only` redraws just the check sheet, for trying sizes without touching `assets/`.
  - Proportions measured from the mockup: dot = about 1/5 of the "d" height, sitting on the baseline, gap
    0.075 × the d's height. Overall mark size is one knob, `MARK_SCALE` (1 = mockup size).
  - **Mark size: kept at the mockup's size (`MARK_SCALE` = 1), 2026-12-09.** The design chat had decided on
    ~14% smaller (0.86) together with concept 1, and it was applied briefly. After comparing 1 / 0.93 /
    0.86 side by side at real home-screen size (preview.png row 2), the user preferred the original 1.0.
    `MARK_SCALE` applies to the launcher icons (plain, adaptive foreground, monochrome) and stacks with the
    ⅔ adaptive shrink: the "d." is 46% of `icon.png`'s width and 0.46 × ⅔ ≈ 31% of the adaptive layer, so
    it looks the same size in both. The notification icon, favicon and splash fit their own canvas and
    don't use it.
  - **Noticed, not acted on:** on a dark wallpaper the black circle's edge almost disappears, so the "d."
    seems to float. Possible fix if it ever bothers: a slightly lighter black (e.g. `#1A1B1F`) for the adaptive
    background only (needs a new build).
  - **Notification icon has a wider gap (0.12).** Tested at a real 24×24 px: with the normal gap only one
    faint pixel separated the dot from the "d" (it nearly merged); 0.12 is the smallest gap that leaves two
    clean empty pixels. Only the notification icon changes; the launcher icons keep the mockup's gap.
  - Files in `assets/`: `icon.png` (1024, full black square; the phone rounds the corners itself),
    `android-icon-background.png` (plain black), `android-icon-foreground.png` (the "d." shrunk to 2/3, because
    Android's launcher shows only the middle 72 of the layer's 108 dp and crops the rest into
    circles/squircles), `android-icon-monochrome.png` (all-white "d." for Android 13 themed icons; the phone
    recolours it), `notification-icon.png` (96×96 white on transparent), `favicon.png` (web),
    `splash-icon.png` (black "den." + green dot on transparent, same spacing as `Wordmark.tsx`, kept inside
    the centre circle because Android 12+ may crop the splash image to a circle).
  - `app.json`: adaptive icon `backgroundColor` changed from Expo's default blue to `#111114`.
  - **Flipped to black "d" on white (2026-12-20, your call, in the App Links build).** Matches the app's
    white-card look. `ICON_BG` / `ICON_LETTER` at the top of `make.js` hold the two colours; adaptive
    `backgroundColor` is now `#FFFFFF`. Only the three launcher files changed: the notification and themed
    icons are recoloured by Android anyway, the splash was already black on light grey, and the favicon
    stays black (a white tile vanishes on a white browser tab). The old "edge disappears on a dark
    wallpaper" note now applies the other way round: on a light wallpaper the white circle's edge fades.
  - **Interview angle:** an Android *adaptive icon* is two layers (background + foreground) so each phone
    maker can apply its own shape and parallax; that is why the artwork needs a "safe zone".
- **Step A5 code (2026-12-09): test pings on the development build. Nothing saved yet.**
  - **`src/lib/push.ts`**, checked against the SDK 58 docs and the installed types (expo-notifications 58.1.11):
    - `startPush()` runs once at the top of `src/app/_layout.tsx` (outside the component, so it doesn't wait
      for fonts or sign-in). It creates the Android channel `"status"` with `setNotificationChannelAsync`:
      name "Roommate statuses", `AndroidImportance.DEFAULT` (sound + shows in the shade, no pop-up banner),
      `lightColor` `#3DBE6A`. **Why at launch, not with the permission card:** a push sent to a channel the
      phone doesn't have yet is **not shown** (Expo's push docs), and on Android 13+ the permission prompt
      doesn't even appear until a channel exists.
    - **Foreground handler** (`setNotificationHandler`): SDK 58 uses `shouldShowBanner` + `shouldShowList`
      (+ `shouldPlaySound`, `shouldSetBadge`); the old `shouldShowAlert` is deprecated. All on, badge off,
      so a ping shows even while den. is open. On Android the channel's importance still decides whether
      it pops up (DEFAULT = no pop-up).
    - **Taps:** `addNotificationResponseReceivedListener` logs `response.notification.request.content.data`
      (replaced in B5: taps now open the roommate's page).
      `getLastNotificationResponse()` (the non-deprecated, non-async one) also catches a tap that opened
      den. from fully closed, which can happen before the listener exists. Part B swaps the log for "open
      that roommate's page".
    - `getExpoPushToken()`: `getPermissionsAsync` → `requestPermissionsAsync` only if `canAskAgain` →
      `getExpoPushTokenAsync({ projectId })`, with `projectId` read the docs' way
      (`Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId`). Returns
      `{ ok, token }` or a reason (`web`, `denied`, `no-project`, `failed`). It talks to Expo's servers, so it
      can fail offline. **Not saved anywhere yet** (Part B).
    - **Web:** every function returns early. The library only supports Android and iOS for these calls, and
      you test in the browser a lot.
    - **Lint gotcha:** ESLint's `import/namespace` rule reports `Notifications.AndroidImportance` as missing
      (a false alarm: TypeScript and the runtime both find it), so the enum is imported by name.
  - **Temporary "Push test" row** in Settings → developer (`__DEV__` only, marked `TODO(Part B)`).
  - **`scripts/push-test.ps1`**: sends one message to `https://exp.host/--/api/v2/push/send` (format checked
    against Expo's "Send notifications with the Expo Push Service" page). The response is a **ticket**:
    `status: "ok"` + an id means Expo accepted it, not that the phone got it. `DeviceNotRegistered` = dead
    token. Images: `richContent: { image }` shows on Android by itself (iOS would need a Notification Service
    Extension).
  - **Expo access token while testing:** the plan keeps it for Part B (straight into Supabase secrets). The
    script works without it as long as Enhanced Security for Push is **off**; if you turn it on first, set
    `$env:EXPO_ACCESS_TOKEN` in that PowerShell window only.
  - **Tested 2026-12-09 on the dev build:** the ping arrived in the shade with no pop-up (as DEFAULT
    importance should), and Push test copied the token on the phone. **Samsung gotcha:** One UI hides each
    app's channels unless Settings → Notifications → Advanced settings → "Manage notification categories
    for each app" is on, so "Roommate statuses" doesn't show by default (confirmed: with it on, it shows). The ping showing at all proves the
    channel exists (pings to a missing channel are dropped). Also passed: tapping the ping logs
    `{ userId: "test" }`; a ping arrives while den. is open; `-Image` shows as a thumbnail when collapsed
    and a little bigger when expanded (normal for a 2:1 image on Samsung).
  - **Idea for Part B (not decided):** the roommate's avatar as the ping's image. Catch: photos are in a
    private bucket with 1-hour signed links, so a ping read later could show a broken image.
  - **Known Expo issue (from the docs):** on Android *development* builds, the splash screen may not show
    when den. is opened by tapping a notification. Debug builds only.
- **Step B1 (2026-12-09): push tokens saved for real.** Part B numbered here (my proposal, not yet
  confirmed): B1 tokens, B2 permission card, B3 sender (trigger → queue → cron → `send-pings`), B4
  Settings notifications panel, B5 tap → roommate page.
  - **Migration `0017_push_tokens.sql`:** table `push_tokens` (`token` primary key with a format check,
    `user_id` → `auth.users` **on delete cascade**, `created_at`, `updated_at` = last time that phone said
    "still me"). RLS on, no policies, **no grants**: the app can't even read its own rows. Three
    `security definer` functions, `authenticated` only: `save_push_token(new_token)` (upsert; a token
    owned by another account moves to the caller; keeps the 10 most recently seen per person; refuses
    non-Expo strings with `bad_token`), `forget_push_token(old_token)` (only if it's mine),
    `forget_all_my_push_tokens()`. Tests 211–230 in `rls_check.sql`.
  - **Why the table stays in `public` (not `private`):** the future `send-pings` function reads it with
    the service role through the API, which only sees exposed schemas. No grants means the app still
    can't touch it. ⚠️ B3 will need explicit grants for `service_role` (automatic API access is off).
  - **Why "saving moves the token to me" is OK:** the only way to know a token is to be that phone
    (tokens are never shown to anyone). Worst case, someone who copied a token off a phone could make
    that phone get *their* suite's pings. Accepted; same decision as the plan's "shared phone" rule.
  - **App:** `savePushToken()` runs from `Session.tsx` whenever `userId` is set (every launch + right
    after sign-in). It calls `getExpoPushToken({ ask: false })`: never shows the permission prompt (B2's
    card does that). The saved token is also kept on the phone as `den.pushToken`, so sign-out knows which
    one to forget without asking Expo's servers; the `den.` prefix means the sign-out clean-up wipes it.
  - **Sign out:** `forgetThisPhonesPushToken()` first. Offline → stay signed in ("Can't reach den. right
    now. Still signed in."). Session already dead (401) or an unexpected error → sign out anyway, because
    it's only the phone in your hand and being stuck signed in is worse. No saved token (web,
    notifications off) → skips straight to the old offline-friendly sign-out.
  - **Sign out everywhere:** `forgetAllMyPushTokens()` first; offline or unexpected error → stop, nothing
    signed out (it's the lost-phone button, it must not half-work).
  - **Gap noted:** if a session ends without our buttons (e.g. expiry), the token stays saved until the
    next person signs in on that phone (it moves to them) or the sender gets `DeviceNotRegistered`. B3's
    sender should also skip people who are no longer in a suite.
  - **Removed:** the temporary Push test row (and its `expo-clipboard` use in Settings; the library stays,
    Invite uses it).
- **Part B plan additions (2026-12-10):**
  - **B6: turn on Expo "Enhanced Security for Push".** With it on, Expo refuses any send that doesn't
    carry our Expo access token, so a leaked push token alone can't be used to ping someone. The access
    token lives **only** in Supabase Edge Function secrets (pasted there by the user, never in chat, git
    or the app). `scripts/push-test.ps1` then needs `$env:EXPO_ACCESS_TOKEN` set in that window only.
  - **B7: push red-team test.** Try to break it the way `docs/security-review.md` did for the database:
    read or steal tokens, send pings as someone else, ping people outside my suite, flood the queue, etc.
- ~~**Pings are text only (decided 2026-12-10). No sender photo.**~~ **Reversed 2026-12-18** (see "Ping faces + Poke" below): the 1-hour link worry was overblown, because the phone downloads the picture when the ping arrives and pings expire after 30 min. Emoji / initial people still get text only. Original reasons: Reasons: Expo can only attach a big
  expandable picture (`richContent.image`), not a small round avatar like chat apps show; avatars live in a
  **private** bucket, so the ping would need a signed link that expires (1 h) and a ping read later would
  show a broken image; and people who picked an emoji or initial have no photo to show anyway.
- **Notification settings (decided 2026-12-10; designed in the canvas: `design/Settings — notifications`,
  `Settings — quiet hours`, `Notis extended`; built in B4, see "Step B4" below):**
  - **Every ping type is ON by default**, including Sleeping and the shopping list (and Plans, later).
  - **"Sleep time"** (default on): no pings to me while **my** status is Sleeping. This replaces the old
    hard rule ("never ping anyone who's Sleeping"), so it's now a setting you can turn off.
  - **"Hush when someone sleeps" is dropped.**
  - **"Quiet hours"** has its own page: on/off (default **off**), from / until, which nights, and uses the
    phone's time zone. Pings during quiet hours are **skipped, not delayed** (no pile of stale pings at
    7 am saying who was home at 2 am).
  - **Per-roommate mute stays.**
- **Step B2 (2026-12-10): the "know who's home." card on Home** (`src/components/home/PingsCard.tsx`).
  ⚠️ Built from the written spec; the canvas board's screenshots weren't available, so the look still
  needs a pass against "Pings permission card (Home)".
  - **Where / when:** on Home, under my status card, above Roommates. Only on the phone (never web), only
    when permission isn't granted and "Not now" isn't in effect. Home only renders once signed in + in a
    suite (the tabs redirect to onboarding otherwise), so it can't appear during onboarding.
  - **States:** Ask (`canAskAgain` true: "know who's home." + a pretend ping using a real roommate's name +
    Turn on / Not now), Blocked (`canAskAgain` false: "pings are off." + Open settings → `Linking.openSettings()`
    + Not now), On (green "You're on. Quiet while you sleep.", success buzz, fades after 2 s).
  - **APIs (checked against the SDK 58 docs + installed types):** `getPermissionsAsync()` (no user-facing
    effect) and `requestPermissionsAsync()`, both returning `granted` + `canAskAgain`; the channel is
    created first because Android 13+ shows no prompt without one; `openSettings()` from `expo-linking`.
    New helpers in `push.ts`: `checkPushPermission()` / `askPushPermission()` → `granted | ask | blocked |
    unavailable`.
  - **Turn on → granted:** `savePushToken()` right away (not next launch). Android lets an app ask twice:
    the first "Don't allow" keeps the Ask state; the second makes `canAskAgain` false → Blocked.
  - **Back to the front (`AppState` → `active`):** re-checks. Not granted → granted (e.g. via Open settings)
    → saves the token, and shows On if the card was up. While Android's prompt is up, den. briefly goes to
    the background and back; an `asking` flag stops that from double-handling the answer.
  - **Not now:** saved on the phone as `device.pingsCard` = `{ count, until }`. Each tap hides it 7 days;
    the 3rd tap hides it for good. A `device.*` key (like `device.haptics`), so signing out keeps it: it's
    about the phone. (Side effect: someone new signing in on a shared phone inherits the snooze.) **Why on the phone,
    not in the database:** permission itself is per phone, so a second phone should still ask.
  - **Motion:** the space opens (height 0 → card, 300 ms eased, no spring), card fades + slides up 12 px,
    the pretend ping drops in 150 ms later; Ask → On glides the height and turns the card green. The box
    clips while animating, so it's 20 px bigger on every side (pulled back with negative margins) to keep
    the shadow. Buttons shrink + light buzz (`PressableScale`).
  - **Dev-only "Reset pings card" row** (Settings → developer, phone only): `resetPingsCard()` deletes
    `device.pingsCard`, then tells the card (`onPingsCardReset` listener) to re-check at once, because Home
    is already built in the background and wouldn't otherwise notice. It can't undo a granted permission
    (no app can revoke its own), so with pings on the card stays hidden; turn them off in the phone's
    settings first.
  - **Lint gotcha:** `react-hooks/set-state-in-effect` flagged calling the check at the top of the effect.
    Fixed by running it as `checkPushPermission().then(decide)` (state changes in a callback), not by
    disabling the rule.
- **Sign-out follow-up checked (2026-12-10): `unregisterForNotificationsAsync()` is NOT used.** The idea:
  in the normal sign-out fallback (online, but deleting the token failed, so we sign out anyway), also
  tell the phone to stop receiving pings. What I found:
  - The SDK 58 docs give it no description at all (only "Android, iOS", returns `Promise<void>`).
  - The source (`PushTokenModule.kt`, expo-notifications 58.1.11): on Android it calls Firebase's
    `FirebaseMessaging.deleteToken()`. That does kill the phone's current Firebase address.
  - **But it doesn't last.** After `getExpoPushTokenAsync()` has run once, the library turns on
    "auto server registration" (`DevicePushTokenAutoRegistration.fx.ts`). Every time the app starts, it
    calls `getDevicePushTokenAsync()` (which makes Firebase create a **new** address) and sends it to
    Expo's `push/updateDeviceToken` for the same device id. So the old Expo token still saved in our table
    would most likely start working again the next time den. is opened, even signed out.
  - The only way to stop that is `setAutoServerRegistrationEnabledAsync(false)`, which the source marks
    `@hidden` ("the purpose of the function needs to be reevaluated"). Not a documented API, so not used.
  - **So it wouldn't really stop pings; it would only pause them until the next launch.** The next sign-in
    would re-register fine (`getExpoPushTokenAsync` fetches a fresh address), but that's not enough.
  - **What covers this gap instead:** the next sign-in on that phone moves the token to the new person
    (`save_push_token`), and B3's sender will delete tokens Expo reports as `DeviceNotRegistered` and skip
    people who aren't in a suite. ✔ Closed in B7: pings only go to rows in `push_tokens`, so once the row is
    forgotten, Expo re-registering the phone changes nothing (`docs/push-security-review.md` #7).
- **Step B3a (2026-12-10): the ping queue. Nothing sends yet** (B3b = cron + `send-pings`).
  - **Migration `0018_ping_queue.sql`:** `statuses.let_suite_know` (default true; the app may write it),
    table `ping_queue` (one row per person, `on delete cascade` from `profiles`), trigger
    `statuses_queue_ping`. Tests 231–273 in `rls_check.sql`, with a new `sender` actor
    (`service_role`) and Carol added as an actor. The ping tests use Bob and Dana (Dana moves into
    Suite B first): Alice, Carol and Casey are already deleted by then (tests 80, 83, 229). `n` in
    the results is now the test number (it used to be the row number).
  - **How "ran out" is stored: it isn't.** A status only has `ends_at`; the phones grey it out once that
    has passed (`describeStatus`). No row changes, so no trigger fires. The saves that *look* like expiry
    ("keep going", dev "Expire my status in 1 minute") keep the **same status** with a new end time, and the
    trigger ignores those.
  - **The trigger queues only when:** `auth.uid()` = the row's owner (the person did it, not an admin
    edit in the dashboard), the status key changed (or it's their first status), and `let_suite_know`
    is true. Each queued change sets `send_after = now() + 30 s` (the debounce: 3 quick changes = 1 row).
  - **Skipping repeats (my design):** the row also remembers `sent_status` + `sent_ends_at`, written by
    the sender once a ping really went out. If a new loud status equals `sent_status` **and that pinged
    status hasn't run out**, the waiting ping is cancelled (`send_after = null`). Studying → Home →
    Studying within 30 s = nothing sent. **Why the end-time check:** "Studying until 3 pm" pinged, ran out,
    then at 8 pm Home → Studying: the suite last saw "ran out", so "studying" is news again.
  - **Quiet change (toggle off):** cancels any waiting ping **and forgets `sent_status`**. Why cancel:
    Home (loud) → Sleeping (quiet) would otherwise still announce "home" 30 s later, which is now wrong.
    Why forget: the suite now sees something other than the last ping, so a later loud change back to
    it is news. Cost: Studying (pinged) → Home (quiet) → Studying (loud) within 30 s sends "studying" again.
  - **Grants:** Supabase stopped giving new `public` tables any automatic grants (new projects
    2026-05-30, all projects 2026-10-30; [changelog](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically)),
    `service_role` included. So: `anon`/`authenticated` nothing; `service_role` `select` + `update
    (sent_status, sent_ends_at, send_after)`. No insert or delete: the sender can't invent pings or
    change what one says. `service_role` skips RLS, so these grants are its whole fence.
  - **Why `public`, not `private`:** same as `push_tokens`: the Edge Function reads it through the API,
    which only sees exposed schemas. No grants = still invisible to the app.
  - **App:** `saveMyStatus(key, endsAt, letSuiteKnow?)` sends `let_suite_know` with each change from the
    sheet; "keep going" leaves it out (the saved value stays). The toggle still starts **on** each time
    den. opens (remembered only for the session, as before). Not read back from the database.
  - **For B3b to get right:**
    - Mark a ping sent with a guard, e.g. `update … where user_id = $1 and send_after = <the value it
      read>`, so a change that arrived while sending isn't overwritten (it re-timed `send_after`).
    - Skip people with no suite, and pings whose status has already run out by send time.
    - Two cron runs must not send the same row twice (claim rows atomically).
  - **`let_suite_know` is write-only (decided 2026-12-10).** Otherwise suitemates could tell which
    changes were made quietly. The app never reads it back (the toggle starts on each launch), so 0018
    swaps 0001's whole-table `select` on `statuses` for `select (user_id, status, ends_at, note,
    updated_at)`. Tests 268–271: a roommate can't read it, you can't read your own (not even through
    `returning`), and the app's real save + read-back still works.
    - **Why it's safe for the app:** every read of `statuses` names its columns (`members.ts`,
      `status.ts`), and PostgREST only reads back the columns in `?select=`. `select *` would now fail.
    - **Realtime:** its row check compares each column against what the listener may read
      (`has_column_privilege`), so hidden columns should be left out of the payload. ⚠️ Not stated
      in Supabase's docs; confirmed only by the two-device live test after running 0018.
    - **Side effect:** any column added to `statuses` later is unreadable until it's added to the grant.
    - **Gotcha found by the first test run (2026-12-10): no more upsert for statuses.** The app saved
      with `upsert` (`insert … on conflict do update set let_suite_know = excluded.let_suite_know`).
      Reading `EXCLUDED.let_suite_know` counts as reading the column, so with no `select` on it the
      save failed with "permission denied for table statuses" (Postgres says "table" even for one
      column). `saveMyStatus` now does **update, then insert if there was no row** (then update
      again on a `23505` duplicate if another device inserted first): the same pattern as the profile
      save. Test 272 pins the upsert refusal, 273 shows the older app's upsert (no `let_suite_know`)
      still works, so phones on the old version keep saving. ⚠️ The "EXCLUDED needs SELECT" reason is
      inferred from the error; test 272 is what confirms it.
  - ⚠️ **Not covered:** "keep going" doesn't refresh `sent_ends_at`, so after extending a pinged status
    past its first end time, a quick bounce away and back can repeat the ping. Rare; left simple.
- **Step B3b (2026-12-10): pings really send.** Cron → `send-pings` → Expo. Docs checked 2026-12-10:
  Supabase "Scheduling Edge Functions", "Cron" + quickstart, "pg_net", "Vault", "Function configuration",
  "Secrets", "Securing Edge Functions"; Expo "Send notifications with the Expo Push Service"; the
  `functions deploy` / `secrets set` flags from `npx supabase@3.5.0 … --help`.
  - **The chain:** status saved → 0018's trigger queues it (30 s debounce) → **Cron** (`pg_cron`, job
    `send-pings`, schedule `'30 seconds'`) runs `private.kick_send_pings()` → nothing due = stop (no web
    request; that's almost every tick) → else **pg_net** `net.http_post` to `/functions/v1/send-pings`
    with header `x-den-secret` → the function claims, sends, cleans up.
  - **Cron → function auth (as planned):** our own 64-character random secret, made **inside the
    database** (`extensions.gen_random_bytes(32)` → hex, Vault name `send_pings_secret`), so nobody types
    it and it never passes through chat or a file. You copy it once from Vault into the Edge Function
    secret `SEND_PINGS_SECRET`. The function compares it in constant time (SHA-256 both, compare every
    byte). **Why not Supabase's secret key, as their docs do:** pg_net keeps requests (headers included)
    in `net.http_request_queue` until sent, and Supabase's own page warns "any role that can log in to your
    database can read the secret key while the request waits". This secret can only ask send-pings to
    send what's due anyway. The project address is in Vault too (`project_url`, not secret), so the same
    migration works on the future production project.
  - **JWT check off for this function** (`--no-verify-jwt` at deploy, confirmed in the CLI's own help):
    Supabase's gateway would otherwise demand a sign-in token, and cron has none. Our secret is the lock
    instead. Supabase's "Securing Edge Functions" page recommends the same for cron/pg_net callers.
    (`delete-account` keeps it on.)
  - **Claiming (`claim_due_pings`, 0019) ★:** one SQL statement locks up to 50 due rows with
    `for update skip locked` (a row another run holds is skipped, not waited for), sets `send_after =
    null`, writes `sent_status` / `sent_ends_at`, and returns name + status + recipients' tokens. So two
    overlapping runs can never get the same row. A status change landing mid-claim waits for the row
    lock, then sees the new `sent_status`: a bounce back to what's being sent is skipped as a repeat,
    anything else re-queues. The function reads status from the **locked** row (the newest version),
    not from the start-of-statement snapshot.
  - **At most once (decided by me 2026-12-10, ⚠️ not yet confirmed by you):** a ping is marked handled
    when it's claimed, before Expo answers. If Expo is down (after 2 retries: 1 s, 2 s, on 429/5xx), that
    ping is lost, not retried next tick. **Why:** a late "Jordan's home." is worse than none (same idea as
    quiet hours, "skipped, not delayed"), and a crash halfway can never double-send. Cost: after a lost
    ping, `sent_status` still says it went out, so a quick bounce back to it would be skipped.
  - **Skips** (sent to nobody, "last pinged" memory **forgotten** so a later real change isn't mistaken
    for a repeat): `no_suite` (left since changing), `ran_out` (`ends_at` passed before sending) and
    `stale` (due for over 5 min: cron or the function was down, or rows left over from B3a testing,
    which would otherwise all go out the moment send-pings first ran).
  - **Recipients:** same suite, not the sender, has a saved phone, and **"Sleep time"**: not anyone whose
    own status is Sleeping **and still current**. A Sleeping that ran out counts as awake (the app greys
    it out too). Built in as always-on; B4 makes it a per-person setting. A ping with no recipients is
    still marked sent (the suite can see it in the app anyway).
  - **The message** (`supabase/functions/send-pings/copy.ts`, one table for all 6 statuses; the wheel
    and the database have exactly these 6, the design mock's "at the gym" was never built): title
    `"<name>'s asleep."`, body `"Tiptoe mode."`, `channelId: "status"`, `data: { type: "status", userId }`,
    `priority: "high"` (Expo: "may wake sleeping devices"; normal "may be delayed"), `ttl: 1800` (Expo's
    default is 4 weeks: a phone that was off all day would wake to stale pings). One message per phone,
    batches of ≤ 100 (Expo's limit). ⚠️ Lines awaiting your approval.
  - **Expo access token:** if the Edge Function secret `EXPO_ACCESS_TOKEN` exists, it's sent as
    `Authorization: Bearer …`. So B6 = set that secret, then flip Enhanced Security on at expo.dev
    (secrets are read immediately, no redeploy). With the switch on and no secret, Expo answers 401
    `UNAUTHORIZED`: logged as a failed batch.
  - **Dead phones:** a ticket with `details.error === "DeviceNotRegistered"` → `forget_dead_push_tokens(
    dead, checked_before)`. `checked_before` = the time before claiming, so a phone that signed in again
    a moment ago (its `updated_at` is newer) is kept.
  - **Logs:** one line of counts per run (`claimed`, `skipped`, `messages`, `accepted`, `rejected`,
    `failedBatches`, `deadTokensDeleted`). Never tokens, names or statuses; database errors log only
    their code, Expo errors only theirs.
  - **Grants:** the sender calls the two 0019 functions (`service_role` only, `security definer`), so it
    still has **no** grants on `push_tokens`. 0018's direct `select` / `update` on `ping_queue` for
    `service_role` is now unused; left in place for now. ✔ Revoked in B7 (`0023`).
  - **Housekeeping:** `cron.job_run_details` isn't cleaned by Supabase (their docs say so) and a 30 s
    job adds ~2,900 rows a day, so job `send-pings-history-cleanup` deletes these jobs' history older
    than 2 days, nightly at 04:10 UTC. pg_net keeps responses 6 h by itself.
  - **Real-world delay:** 30 s debounce + 0–30 s until the next tick + a few seconds for Expo/FCM.
    (Since 0022: 10 s + 0–5 s. See "Faster pings".)
  - **TODO: receipts.** A ticket "ok" only means Expo accepted it. The real outcome comes later as a
    **receipt** (`POST /--/api/v2/push/getReceipts`, ≤ 1000 ids, check ~15 min later, kept 24 h). It can
    also say `DeviceNotRegistered`, or `MismatchSenderId` / `InvalidCredentials` (FCM setup problems).
    Plan: keep ticket ids + token in a small table, a second cron job checks them after 15 min, deletes
    dead tokens, logs counts of other errors. Not built: the ticket check already catches most dead
    phones, and the 10-phone cap (0017) bounds the rest.
  - **Tested:** Deno type check; the function ran locally under Deno against a fake Supabase + fake Expo
    (no / wrong secret → 401 with no database call; 151 messages → batches of 100 + 51; a 503 retried; a
    `DeviceNotRegistered` token deleted; Expo 401 not retried; logs had no names/tokens/statuses). SQL
    parsed with Postgres's own parser (`libpg-query`). `rls_check.sql` tests 274–317 (needs 0019 + 0020).
  - **Manual test plan (what SQL can't test):**
    1. **The door:** in PowerShell, `Invoke-RestMethod -Method Post` to the function URL with no header
       → 401 `not_allowed`; with a wrong `x-den-secret` → 401. (The right secret: never by hand.)
    2. **The real path:** phone signed in as you, den. **fully closed** (swiped away). A second account on
       the web in the same suite changes status with "Let the suite know" on → ping in the shade within
       ~30–60 s, saying the right name and line. Tapping it opens den. (B5 makes it open the roommate).
    3. **Debounce:** second account changes 3 times quickly → one ping, for the last one.
    4. **Repeat skip:** Studying → (ping) → Home → Studying within 30 s → no second ping.
    5. **Quiet:** toggle off → no ping. **Sleep time:** set *your* status to Sleeping → no ping.
    6. **Never yourself:** change your own status on the phone → no ping on it.
    7. **Logs:** Dashboard → Edge Functions → send-pings → Logs: only count lines.
    8. **Cron:** `select status, return_message, start_time from cron.job_run_details where jobid =
       (select jobid from cron.job where jobname = 'send-pings') order by start_time desc limit 10;`
       → `succeeded`. And `select status_code, timed_out from net._http_response order by created desc
       limit 5;` → 200 after a ping.
    9. **Dead phone (later, optional):** uninstall den. on a spare device that had a token, trigger a ping
       → that token disappears from `push_tokens` (may take a few pings: FCM doesn't always know at once).
    10. **Overlap (not testable by hand):** covered by `for update skip locked` + test 284.
- **Step B4 (2026-12-10): notification settings, wired into the sender.** How it looks and works:
  section 3, "Notification settings". Docs checked 2026-12-10: expo-localization SDK 58 (`getCalendars`,
  `timeZone`, plus the installed types), expo-linking `openSettings`, Postgres `AT TIME ZONE` / `extract(dow)`,
  Supabase RLS.
  - **Migration `0021_notification_settings.sql`:** `notification_prefs`, `ping_mutes`, two helpers, a leave
    trigger, and `claim_due_pings` replaced with `create or replace`: **same name, inputs and outputs**, so
    the `send-pings` Edge Function didn't change and **needs no redeploy**. Tests 318–406 in `rls_check.sql`.
  - **No row = defaults (as asked):** nobody gets a row until they change something. The sender
    `left join`s the settings and reads a missing value with `coalesce(…, default)`. So existing users keep
    every ping, and the table only holds people who changed something. Defaults: everything on, Sleep time
    on, quiet hours off, 11:00 pm – 8:00 am, every night.
  - **Columns, not a JSON blob:** one column per switch, so the database itself refuses junk (check rules)
    and the sender's SQL stays readable. Times are `time`, nights are `smallint[]` with 0 = Sunday (the same
    numbers as JavaScript's `getDay()` and Postgres's `dow`, so nothing needs translating).
  - **Who gets a ping now:** a suitemate with a saved phone, not the sender, AND master on AND that
    status's switch on AND hasn't muted the sender AND NOT (Sleep time on + their own Sleeping hasn't run
    out) AND NOT (quiet hours on + inside them in **their** zone). Skipped people are just left out:
    skipped, not delayed.
  - **Quiet hours maths (`private.in_quiet_hours`):** local time + weekday in the person's zone
    (`at time zone`). From < until (1–5 pm): quiet if from ≤ time < until on a picked day. From > until
    (11 pm – 8 am): quiet if time ≥ from on a picked night, **or** time < until and **yesterday** was a picked
    night ("the night it starts"). The end isn't included (8:00 am sharp = pings again). The week wraps too
    (Sun 3 am belongs to Saturday night). An unknown zone or no zone = never quiet (**my call:** a ping you
    didn't want is better than going silent for a reason nobody can see). Tested at fixed moments
    (318–333), including the same instant in Toronto vs Tokyo.
  - **Time zone:** the phone's IANA name (`expo-localization`), sent with every settings save and refreshed
    when den. opens (only if you have a row: no row = quiet hours off, so the zone doesn't matter). Check rule:
    Postgres must know the zone (`private.is_time_zone`). Check rules run as the person saving, so
    `authenticated` gets `execute` on that one helper (harmless: it only says yes/no about a zone name).
    ⚠️ **Edge case:** editing your settings in a browser in another time zone saves THAT zone, until your
    phone next opens den. Fine for a dorm; revisit if it ever bites.
  - **Mutes are invisible to the muted (as asked):** every rule on `ping_mutes` checks only
    `user_id = auth.uid()` (the muter). The muted person can't read it, delete it, change it (no update
    grant at all), or make one in the muter's name. **The sneaky way checked:** re-inserting the muter's
    exact row could have answered "already exists" (23505, a leak). Run on real Postgres (PGlite): RLS's
    check answers first with "not allowed" (42501), the same answer as for any row you can't make (test 361).
    Not shared with Realtime. The sender reads mutes only inside `claim_due_pings`.
  - **Mutes are forgotten when either person leaves the suite** (trigger `suite_members_forget_mutes`)
    (**my call**): a mute only means something between suitemates, and a stale one would silently mute
    someone who later moves back in. You can only mute someone in your suite, and not yourself.
  - **Mute is a separate table, not a column of ids in `notification_prefs`:** each mute is one insert or
    delete, so two quick mutes from two devices can't overwrite each other, and foreign keys clean up after
    deleted accounts.
  - **The app reads and writes the tables directly** (column grants + RLS, the den. pattern), not through
    RPC functions: the rules are simple "my own rows". Saving = update, then insert if there's no row
    (then update on `23505`), like statuses and profiles. Unlike statuses, an upsert would work here (I can
    read my own columns), but this keeps one pattern and never asks to rewrite `user_id`.
  - **The time picker (my call, as asked):** tap From or Until → a panel opens under the cards: 12 hour
    buttons, :00 / :15 / :30 / :45, am / pm, Done. **Why:** any time in 3 taps or fewer, every target
    ≥ 44 px, works the same on the phone and the web, and **no new native library** (so no new build). The
    alternatives: Android's own clock dialog (`@react-native-community/datetimepicker`) needs native code (a new
    build) and does nothing on web; a scroll wheel like the status wheel needs drag handling that fights the
    page's scrolling on the web, and its quarter-hour steps would be fiddly with a finger. Quarter hours are
    plenty for quiet hours. From = until is refused (toast; the database refuses it too).
  - **Times save after a pause:** a time change waits 700 ms after the last tap, then saves (picking
    11:30 pm = 1 save, not 3). Leaving the page saves anything waiting. Switches and nights save at once.
  - **Nights:** at least one stays picked (a warning buzz + "Keep at least one night, or switch quiet hours
    off."). The database allows none (= never quiet), but an "on" switch that does nothing would confuse.
    The summary names common sets: "every night", "school nights" (Sun–Thu), "weekends" (Fri + Sat).
  - **Phone permission on the page:** shown only when this phone isn't allowing notifications. **Added:**
    if Android can still ask, the button is **Turn on** (asks right there) instead of sending you to the
    phone's settings. While it's off, everything below is dimmed and can't be tapped (nothing would reach
    this phone anyway). One shared permission answer (`usePushPermission`), re-checked when den. comes back
    to the front, so the Settings row updates by itself.
  - **Settings row value:** On / Off from the master switch, or "Off in phone settings" when this phone
    isn't allowing notifications (both "never asked" and "blocked": either way nothing arrives). On the web
    (no phone permission) it follows the switch.
  - **Left out of the design, on purpose:**
    - **"also ping me about: Shopping list / Plans":** they come back when those features send pings
      (they'd be switches that do nothing today). Their columns get added then, defaulting to on.
    - **"Everything else (in class, gym, working…)":** den. only has the six statuses (see B3b's note on
      the mock's "at the gym"), so there's nothing for it to switch.
  - **Tested:** `tsc` + `eslint` clean; the web bundle builds (`expo export`, to a scratch folder). The SQL:
    parsed with Postgres's parser, then 0019 + 0021 **run on real Postgres in Node (PGlite, Postgres 17)**
    with stand-ins for Supabase's auth/roles: all 16 quiet-hours cases, the prefs/mutes rules, and every
    sender rule passed (51 checks). Not run there: the whole `rls_check.sql` (it needs Supabase's own
    schemas); that's your run.
  - **Manual test plan** (phone = you, signed in, den. fully closed unless a step says otherwise;
    web = your second account in the same suite, changing status with "Let the suite know" on; wait
    ~10–15 s for each ping since 0022):
    1. **Defaults:** before touching anything, web → Home → ping arrives (no row = everything on).
    2. **Settings row:** phone → Settings → "Notifications · On". Turn den.'s notifications off in Android's
       settings, come back → "Off in phone settings"; open the page → card + "Open phone settings" + the
       rest faded. Turn them back on, come back → the card folds away.
    3. **Master:** phone → Status pings off (groups fade) → web → Studying → no ping. On again.
    4. **One status:** phone → "Home" off → web → Home → no ping; web → Out → ping.
    5. **Mute:** phone → the web account's switch off (avatar fades, "Muted") → web → any status → no ping.
       On the web account, look everywhere (Settings, the roommate's page, Home): nothing hints at it.
       Unmute → next change pings.
    6. **Sleep time:** phone → your status Sleeping (no end time) → web → Home → no ping. Sleep time off →
       web → Studying → ping, though you're "asleep".
    7. **Quiet hours:** phone → Quiet hours → on, From = the current time minus 15 min (round to the
       quarter), Until = an hour later, tonight picked → web → change → no ping. Move From/Until to later
       tonight → next change pings. Check the summary line and "Uses your phone's time zone (Toronto)".
    8. **Midnight wrap** (optional, late): 11 pm – 8 am with only *yesterday's* night picked, after
       midnight → quiet. Only today's → pings.
    9. **Offline:** Settings → developer → Pretend I'm offline → flip a switch → it flips back, error
       buzz, toast. Pretend offline off → flip again → stays.
    10. **Two devices:** sign the phone account in on the web too, change a switch there, reopen the
        phone's Notifications page → it shows the change.
    11. **Picker:** From and Until can't be the same (toast); the last night can't be unpicked (toast);
        picking 11:30 pm = one save (Supabase → Table Editor → `notification_prefs` shows it after a moment).
    12. **SQL:** `rls_check.sql` → 318–406 PASS, summary PASS, cleanup 0.
- **Faster pings (2026-12-10, `0022_faster_pings.sql`): debounce 30 s → 10 s, cron tick 30 s → 5 s.**
  A ping now lands about **10–15 s** after someone's last change (+ a second or two for Expo/Google),
  instead of 30–60 s.
  - **Why 10 s:** still long enough to merge the quick flicks people really do (Home, "oh wait",
    Studying = one ping, for Studying; Studying → Home → Studying = none), but short enough that
    "Jordan's home." arrives while it's still news. Below ~5 s, a corrected mis-tap would often already
    have gone out.
  - **Why the tick had to drop too:** the wait is debounce + time until the next tick, so 30 s ticks would
    have eaten most of the gain. A tick that finds nothing due is one indexed lookup and no web request, so
    17,280 ticks a day cost almost nothing. Run history (`cron.job_run_details`) grows to ~17,000 rows a
    day; the nightly clean-up (0020) still keeps 2 days.
  - **Docs checked 2026-12-10** (Supabase Cron + quickstart): "You can use [1-59] seconds … to schedule
    sub-minute Jobs", Postgres 15.1.1.61+ (already true: `'30 seconds'` ran). "No more than 8 Jobs run
    concurrently" is advised: each kick takes milliseconds, and `send-pings` runs outside the database. To
    change a job: `cron.alter_job(job_id := …, schedule := …)`.
  - **One place for both numbers:** the one-row table `private.ping_timing` (`debounce_seconds`,
    `tick_seconds`, with check rules 1–300 and 1–59). The queue trigger reads the debounce from it, and a
    trigger on it calls `cron.alter_job` whenever the tick changes. **Why a table, not two constants in two
    functions:** changing either one later is a single `update` in the SQL Editor, with no migration, and they
    can't drift apart. In `private` with no grants **and RLS on with no policies** (the SQL Editor warned "table without RLS"; a second lock like every other table; the owner `postgres`, which the triggers run as, skips RLS): the app can't read or change it (tests 408–410).
  - **Unchanged:** the 5-minute "stale" cut-off, at-most-once sending, and the send-pings function (only its
    comments mention the new numbers, so no redeploy). Overlap is still safe: claiming rows uses
    `for update skip locked`, and a kick only calls the function while something is due.
  - **Tests:** 239, 244 (10 s) and 306 (`'5 seconds'`) updated; 407–418 new. Also run on PGlite with a
    stand-in `cron.job` (row 10/5, job re-timed to 5 s then 7 s, debounce 10 s then 20 s, junk refused,
    app can't read it).
- **Step B5 (2026-12-18): tap a ping → that roommate's page.** Phone-side only: every ping already carried
  `data: { type: 'status', userId }` (B3b), so no SQL, no redeploy, no build.
  - **Two halves:** `push.ts` keeps the tap as a "waiting tap" (a tiny store read with
    `useSyncExternalStore`); `PingTapOpener.tsx`, mounted inside the tabs, acts on it. **Why not navigate in
    the tap listener:** a cold-start tap arrives before the session, profile and suite have loaded, and
    navigating then would race the tabs' "are you set up?" redirect. Inside the tabs, the gate has already
    passed.
  - **Getting there:** already on that page → nothing. On a tab → `router.push('/roommate/[id]')` (switches to
    Home's stack). Something on top (a root `transparentModal` like `/status`, or another roommate's page) →
    `router.dismissAll()` and try again when `usePathname()` changes, at most 3 closes. **Why one layer per
    step:** `canDismiss()` isn't guaranteed to see the new state until the next render, so chaining calls in
    one go could act on stale state.
  - **Not in your suite → Home + toast "Can't open that one. They're not in your suite."** (your wording, so it's
    true both when they left and when the ping was for another account on this phone). **Options considered:**
    tell the two apart by adding the recipient to each ping (migration + redeploy), or a phone-side guess from
    sign-in times. **Choice:** neither, your call, the one honest message instead. About yourself → Home,
    quietly. Can't load roommates at all (offline, nothing saved) → stays put, quietly.
  - **Signed out:** the tap is ignored if `supabase.auth.getSession()` finds no session (it reads the phone's
    saved sign-in, no network), and the tabs drop any waiting tap when they redirect to onboarding. **Why
    both:** den. may already be open on the sign-in screens, where the tabs aren't mounted.
  - **Never trusted:** the data is checked for shape (`type === 'status'`, a UUID) and the opener only opens
    someone found in `useSuite().members`. Before B6 anyone with a phone's push token could send it a ping;
    the worst a fake can do is open a roommate's page you could open anyway. (Still checked after B6: the
    check costs nothing and doesn't depend on Expo's setting staying on.)
  - **Once only:** `clearLastNotificationResponse()` right after reading a tap (checked in the installed
    58.1.11 types; the `…Async` version is deprecated). **Why:** `getLastNotificationResponse()` keeps
    returning the last tap across JS reloads (e.g. an EAS Update), which would reopen the page every time.
  - **Clear old pings on open (your choice):** on launch and on every `AppState` → `active`,
    `getPresentedNotificationsAsync()` → `dismissNotificationAsync()` for each one whose data says
    `type: 'status'`. **Why only status pings:** a future nudge (own channel) should stay until seen.
    Pings that arrive *while* den. is open still show in the shade (B3b's handler) until the next open.
  - **Only a plain tap:** `actionIdentifier === DEFAULT_ACTION_IDENTIFIER`. No action buttons exist yet.
  - **Dev rows:** Settings → developer → "Pretend a ping was tapped" / "…from someone not in the suite"
    (`pretendPingTap`, 3 s delay, works on web, `__DEV__` only).
  - **Tested 2026-12-18 in the browser** (fake signed-in session, all requests answered locally): Settings →
    Jordan's page (Home tab lit); Back → Home; status sheet open → closed, then Jordan's page; Map tab +
    stranger → Home + toast; already on Jordan's page → stays, one Back reaches Home. **Not yet tested on
    the phone:** real taps (app open, in background, fully closed), the shade clearing, signed-out tap.
- **Step B6 (2026-12-18): Enhanced Security for Push is ON.** No code: `send-pings` already sent the
  `EXPO_ACCESS_TOKEN` secret as `Authorization: Bearer …` whenever it exists (B3b).
  - **What it stops:** before, anyone holding a phone's push token (`ExponentPushToken[…]`) could send that
    phone a ping that looks like den.'s. Now Expo refuses any send without our access token.
  - **Order (why it matters):** 1) Expo access token made on expo.dev (Account settings → Access tokens,
    named `den-dev send-pings`); 2) pasted by the user straight into Supabase → Edge Functions → Secrets as
    `EXPO_ACCESS_TOKEN` (dashboard, not `supabase secrets set`, so it isn't left in PowerShell history; never
    in chat, git or the app); 3) a real ping checked; 4) only then the switch flipped. The other way round,
    every ping fails until the secret exists.
  - **No redeploy was needed:** the new secret was picked up by the already-deployed function (a real ping
    arrived with the switch on, which only works if the token is sent).
  - **Tested 2026-12-18:** real status change → ping arrives (switch on) ✔; `scripts/push-test.ps1` with no
    token set → Expo `401 UNAUTHORIZED` "Insufficient permissions to send push notifications to
    @taihaole/den." and no ping ✔.
  - **Tradeoff ⚠️ (accepted for now): it's a personal access token.** Expo tokens have no scopes: whoever
    holds it can act as the whole Expo account (builds, credentials), not just send pings. **Options:**
    keep it (it only lives in Supabase secrets, and anyone who can read those already owns the database), or
    move the project into a (free) Expo organization and use a **robot user** with a read-only role, so a
    leak could only send pings. **Choice:** keep it; *consider* the robot user before public release (not a
    requirement). Exact transfer steps not checked yet.
  - **Side effect:** `scripts/push-test.ps1` now needs `$env:EXPO_ACCESS_TOKEN` set in that window to send
    anything. The B5 "never trusted" check stays anyway.
- **Step B7 (2026-12-18): push red-team review.** Report: `docs/push-security-review.md` (same style as
  `docs/security-review.md`: attacker = app + publishable key + own accounts, calling the API directly).
  Nothing run against den-dev; SQL/code read, Expo's docs checked, `0023` tried on local Postgres (PGlite).
  - **Fixed now:** `0023_revoke_sender_queue_grants.sql` takes back the sender's unused direct rights on
    `ping_queue` (a leaked secret key could have read every queued status). `revoke all` also removes
    column grants (Postgres docs, and proven locally: before = allowed, after = `42501`). Tests: 245 and new
    419 expect the sender blocked; 246 is now admin setup. Also fixed an out-of-date "until B6" comment in
    `src/lib/push.ts`.
  - **Biggest finding (#1):** Expo refuses a **whole** request whose addresses belong to more than one Expo
    project (`PUSH_TOO_MANY_EXPERIENCE_IDS`, "will not resolve itself"). `save_push_token` only checks the
    shape, and send-pings mixes every suite into one batch, so a planted foreign address can make other
    suites' pings silently disappear. Proposed fix: one Expo request per ping + recover by reading `details`.
  - **#2:** no cooldown: flipping between two statuses beats the debounce and the repeat check
    (~300 pings an hour). Proposed: per-person cooldown in `private.ping_timing` (suggested 2 min).
  - **#3:** the personal Expo token can publish OTA updates. B7 recommends the robot user before release
    (B6 left it as "consider"), plus update code signing in the release build.
  - Accepted: token hijack needs the unlocked phone (#4); rare 401 sign-out leaves a token (#7); public
    `send-pings` URL counts invocations (#9); a missing ping hints at a quiet change (#10).
  - Decided 2026-12-18 (user): #2 = **2 minutes**; #5 = **leave lock-screen text as is**.
- **B7 fixes (2026-12-18): findings #1 and #2 fixed.** Both in `docs/push-security-review.md` as Fixed.
  - **#1, send-pings only (redeploy):** one Expo request per ping, 4 in parallel (`eachLimited`), never
    two suites in one request. The Expo part moved to `supabase/functions/send-pings/expo.ts` (no
    Deno-only code, so Node can test it). On `PUSH_TOO_MANY_EXPERIENCE_IDS` the ping is split: by
    `details` groups if readable, else one request per phone. Groups refused as a whole while another
    group got through = another project's addresses → deleted via the existing `forget_dead_push_tokens`.
    Nothing went through = nothing deleted (protects real phones if *our* token breaks).
    - **Why not "keep only `@owner/den` from `details`"** (the review's first idea): it needs our exact
      experience name in a new secret, and Expo's docs don't show `details`' shape (checked 2026-12-18:
      only "a mapping of experience names to their associated push tokens", keys like
      `@username/projectAAA`; no example). "Send the groups apart and see which work" needs neither.
    - **Docs checked (2026-12-18):** ticket errors only list `DeviceNotRegistered`; receipts add
      `MessageTooBig`, `MessageRateExceeded`, `MismatchSenderId`, `InvalidCredentials`. No ticket error says
      "wrong project": that's only the whole-request error. `expo-server-sdk-node` doesn't special-case it
      either (passes `details` through untyped).
    - ⚠️ What Expo really returns for a foreign address under Enhanced Security wasn't tried live (needs
      a second Expo project). The code doesn't rely on it: any refused 4xx counts.
    - New log counts: `pings`, `requests`, `lost`, `splitPings`, `foreignTokens` (still numbers only).
    - **Tests:** `node supabase/tests/send_pings_check.mjs` (19 checks with a pretend Expo and a pretend
      `fetch`). Node 24 reads `.ts` by itself; its "MODULE_TYPELESS_PACKAGE_JSON" warning is harmless.
  - **#2, `0024_ping_cooldown.sql`:** per-person **cooldown 120 s**, in `private.ping_timing` next to the
    debounce and tick (one row, admin only, change with one `update`, 0 = off, max 1800). New
    `ping_queue.last_sent_at`, stamped by `claim_due_pings` only for pings really sent (skipped ones
    were never heard, so they don't start a cooldown). Trigger: `send_after = greatest(now() + debounce,
    last_sent_at + cooldown)` (`greatest` ignores null = never pinged). Merging comes free from the
    one-row-per-person queue: each change overwrites the waiting row, so one ping for the latest status;
    returning to the last-announced status cancels it (0018's repeat rule). A quiet change keeps
    `last_sent_at`, so it can't be used to skip the cooldown. Worst case 30 pings/hour (was ~300).
    - **Why a table column, not a code constant:** the other two timing numbers already live there
      (0022), so all three are in one place and changeable without a migration.
    - **Tests:** `rls_check.sql` 420–444; 416 now also sets the cooldown to 0 so 418 still tests the
      plain debounce (tests run in number order, so a setup step can't be squeezed in between).
      Run on local Postgres (PGlite) with stand-in tables: all pass with 0024, 21 fail without.
    - `claim_due_pings` keeps its name and shape, so this file alone needs no redeploy, and it stays
      `service_role` only (re-stated in 0024, test 443).
- **Ping faces + Poke (decided 2026-12-18; built the same day, see section 3):**
  - **Faces:** photo people's pings carry their photo; emoji / initial people get nothing extra (owner's
    choice; drawing a picture on the server was the other option, real work, emoji hardest).
  - **Poke replaces the roadmap's "Nudge"** and the roommate page's pretend nudge button.
  - **No cooldown or rate limit on pokes** (owner's decision). Mute is the only stop: a muted poke sends
    nothing. Worst case: a roommate pokes you over and over, loudly, until you mute them.
  - **Two channels** (`pokes` loud, `pokes-quiet` silent), picked per poke by the server.
  - **One quiet rule:** `private.is_quiet_now`, used by status pings AND pokes (owner's call, so they
    can't drift apart). So someone with Sleep time OFF gets a loud poke while sleeping, as with pings.
  - **Loud poke priority `high`** (owner asked); quiet poke `normal` (**my call**: no reason to wake a
    sleeping phone for a silent poke).
  - **`poke` deployed WITH JWT verification** (owner's guess, agreed: a signed-in person calls it, like
    `delete-account`). `send-pings` stays without, because Cron calls it with our own secret.
  - **Instant, not queued:** the app calls the function directly instead of going through `ping_queue` +
    cron (up to 5 s late). Nothing to queue, with no cooldown.
  - **Same "ok" for sent / muted / no phone** (**my call**), so a poke can't reveal someone's settings.
  - **`expo.ts` moved to `supabase/functions/_shared/`** so both functions send the same, tested way.
- **Known limit (2026-12-09): signing out needs a connection.** Normal sign-out deletes this phone's push
  token first (since B1), so offline it's blocked with "Can't reach den. right now. Still signed in."
  (only on a phone that saved a token). **Revisit:** let
  sign-out work offline and clean up the push token automatically when back online.

**When to add Google sign-in**
- **Decided 2026-12-19:** built now. See "Google sign-in: native sheet on phones, redirect on web" in section 7.

**Settings → help (Send feedback, Privacy policy)**
- **Context:** the design has a "help" section, but there's nowhere for feedback to go and no privacy
  policy page yet. Rows that do nothing felt worse than no rows, so they're left out for now.
- **Options:** an email link (`mailto:`), a form, an in-app feedback box saved to Supabase; a privacy
  policy web page (Google Play needs one anyway, like the account-deletion link).
- **Choice:** undecided.

**Version in the footer**
- **Context:** the design says "den. 0.1 beta"; `app.json` says `1.0.0`. The footer shows whatever
  `app.json` says.
- **Choice:** undecided. Changing `app.json`'s version also changes what EAS builds are labelled.

**"Suite full" vs "bad code" wording** (finding 13)
- **Context:** "full" tells a guesser the code is real.
- **Options:** keep the friendly words, or merge them into "not found".
- **Choice:** undecided (before public release).

---

## 9. Interview stories (about a minute each)

**1. Locking down a database the app talks to directly** ★
- **Problem:** with Supabase there's no server of ours in between. Anyone can pull the key out of the app and
  send their own requests.
- **Options:** trust the app to only ask for the right things, or make the database itself refuse everything else.
- **Chose:** the database. Revoke everything, grant column by column to signed-in users only, add RLS
  policies, and push risky actions into checked functions. Then I ran a red-team review against it.
- **Result:** 14 findings, including an open Realtime relay proven live, list wiping and code guessing. Fixed
  in two migration batches, each with SQL tests that FAILED first and PASSED after. 157 automated tests now
  guard it.

**1b. Deleting an account without putting the master key in the app** ★
- **Problem:** deleting a login needs Supabase's secret key, which skips every security rule. Anything inside
  an app can be pulled out, so the key can't go there.
- **Options:** a database function that deletes the login row itself, or a small server function.
- **Chose:** an Edge Function. Supabase injects the secret key into it as an environment variable on their
  servers; it verifies the caller's token, takes the id *only* from that token, deletes their photos through
  the Storage API, then the login. The database cascades the rest.
- **Result:** a test script where one user attacks another eight ways (forged token, admin endpoint,
  victim's id in the body…). The only one that "works" deletes the attacker, not the victim.

**2. The status save race** ★
- **Problem:** status changes save in the background. Tap two quickly and the first save can finish *last*,
  so the screen shows the wrong status. Live updates add echoes of your own saves arriving late.
- **Options:** block the UI while saving (feels slow), or optimistic updates with guards.
- **Chose:** optimistic + a save counter, so only the newest save may change the screen. Plus server-stamped
  `updated_at`, so an older echo never beats a newer version. Failures roll back with a buzz and a toast.
- **Result:** instant-feeling and always ends on your last pick. Profile edits reuse the same pattern.

**3. Realtime can't check deletes** ★
- **Problem:** Realtime filters each change through RLS as the listener, but a deleted row has nothing left to
  check. Delete events could leak to other suites.
- **Options:** listen to deletes anyway, or design so deletes don't need to be heard.
- **Chose:** never listen to DELETE.
  - Leaving stamps `suites.members_changed_at`, an UPDATE that only current members can see.
  - Map pause sets the spot to null instead of deleting the row.
  - The list hides instead of deleting.
- **Result:** joins, leaves, removals and pauses all show up live, and nothing leaks across suites.

**4. Soft delete vs Undo** ★ (security and UX together)
- **Problem:** swipe-to-delete needed Undo. A normal Undo re-inserts the item, but the security rule says new
  items are always "added by **you**", with a fresh time. Undoing a roommate's item would quietly turn it into
  yours, at the top of the list.
- **Options:** (1) hide with a `deleted_at` column, (2) a recycle-bin table + restore function, (3) delay the
  real delete until the toast closes.
- **Chose:** hide. It's one column, one grant, and the existing "my suite" rule covers it. The delayed delete
  loses data if the app closes, and the recycle bin is a lot of extra machinery.
- **Result:** Undo restores the exact row (same id, same "added by", same place). It later paid off twice:
  - when the security review found DELETE could wipe the list, we just revoked it;
  - Realtime never has to deal with deletes.

  The list cap counts recently hidden items so hiding can't be used to get round it.

**5. Getting a custom map onto Android**
- **Problem:** the muted map worked in the browser, but the phone map library has native code that Expo Go
  can't load. The first cloud build also failed.
- **Options:** switch to a map that runs in Expo Go (no web, little styling), or make a development build.
- **Chose:** a development build via EAS in the cloud (no Android Studio needed).
- **Result:** found that Gradle rejects the project name "den." because of the trailing period, and wrote a
  small config plugin to give Gradle `den` while the app keeps "den.". One style file now drives both the web
  and Android maps.

**6. Making the website feel native at 120Hz**
- **Problem:** sheets on the website felt laggy on a 120Hz phone, but the animation code was simple.
- **Options:** guess and tweak, or measure first. Measured frame gaps on a production build with the CPU
  slowed down: building the new screen froze JavaScript for ~140ms right as the 300ms slide started, and
  Reanimated on the web animates in JavaScript, so most of the slide was skipped.
- **Chose:** handed the big animations to the browser's compositor as CSS transitions (website only), with
  the same timings and curves, and switched them off while a finger drags the sheet.
- **Result:** compared old vs new builds frame by frame. Old: the sheet first showed up 60% of the way up.
  New: it starts off-screen and glides the whole way, even with a freeze in the middle.

---

## 10. Requests on file

Your requests, copied as you wrote them.

### Profile page request (2026-12-08)

Let's build the profile page in Settings to match design/profile-settings.png, in phases. Commit between
phases and update TECH-NOTES.md as you go. Explain each phase before building, and for any database change,
add tests to rls_check.sql first so I can see them fail, then pass.

**Phase 1: page, name and colour.** A "Profile" row in Settings opens the page: "you." title, big avatar, a
live "how your roommates see you" preview row, inline name editing, and 7 colour swatches (including grey).
Changes auto-save with a small "saved" indicator, using the same optimistic save and rollback as statuses.
Add profiles to the Realtime publication (new migration) so roommates see name and colour changes live, and
check it still respects RLS.

**Phase 2: delete account.** Hold-to-confirm, like Leave suite, with a clear warning about what gets
deleted. Check the Supabase docs for the safe way to let a user delete their own account (I don't think the
app can do it directly without the secret key, so explain the options), and never put the secret key in
the app. Decide what happens to their list items (I'd like them to stay, shown as "Someone"). Also note
that Google Play may require a web link for account deletion, and add it to the "before public release" list.

**Phase 3: change email.** The Change button opens a small flow: enter the new email, then confirm with a
code. Check the Supabase docs for how email change confirmation works, and remember our email limits.

**Phase 4: profile photos.** The camera badge opens a sheet: take a photo, choose from photos, use my
initial instead. Store photos in Supabase Storage with security rules (only I can upload or replace mine,
only my suitemates can see it), resize and compress before uploading, and set a size limit. Add Storage
tests too. The initial stays as the default fallback everywhere.

### Settings rebuild request (2026-12-08)

Rebuild the Settings tab to match design/settings.png. Link the profile card to the profile page. Wire up what
already works: suite name (owner can rename), roommates list, invite, leave suite, sign out, haptics on/off
(saved on the device), motion following the phone's reduce-motion setting, and the developer section (dev
builds only). Show the notifications section greyed out with "coming soon" until push notifications exist.
Location sharing can open a placeholder. Update TECH-NOTES.md.

(There's no `design/settings.png`. It was built to `design/Settings extended.png`.)
