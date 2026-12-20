# Putting den. online at den.ericzhong.ca

A one-time setup, done by hand in four dashboards. After it, every push to `main` on GitHub
rebuilds and redeploys the site by itself (about 2–4 minutes).

What ends up live:

| Address | What it is |
|---|---|
| `https://den.ericzhong.ca/` | The front page (placeholder for now) |
| `https://den.ericzhong.ca/app` | The den. web app |
| `https://den.ericzhong.ca/join/CODE` | Invite links (redirect into `/app/join/CODE`) |
| `https://den.ericzhong.ca/.well-known/assetlinks.json` | Lets Android open invite links in the app |

Button names below are from Cloudflare's, Supabase's and Google's docs at the time of writing.
If one has moved, look for the same words nearby.

---

## 1. EAS: the app's fingerprint (do this first)

Android only opens `den.ericzhong.ca` links in the app if the website names the app's signing key.

1. In a terminal in the project folder: `npx eas credentials`
2. Pick **Android** → profile **development** → it shows the **Keystore** details.
3. Copy the **SHA-256 Fingerprint** (looks like `AB:CD:12:...`, 32 pairs).
4. Paste it into `site/public/.well-known/assetlinks.json`, replacing `PASTE_DEV_KEYSTORE_SHA256_HERE`
   (keep the quotes). It's public information; it's fine in git.
5. Still in the terminal: `npx eas env:list` and check each environment (development, preview,
   production). `DEN_WEB_BASE_URL` must **not** be there. An empty list is fine (that's how it was
   on 2026-12-20).

> Later, the Play Store build has a different key. Its SHA-256 gets added to the same list then.

## 2. Cloudflare: the site

Dashboard: dash.cloudflare.com → **Workers & Pages** → **Create** → **Import a repository**
(under the Workers tab, not Pages).

1. Connect GitHub and pick the **`den`** repository.
2. **Project name:** `den-site` (must match `name` in `site/wrangler.jsonc`).
3. **Production branch:** `main`.
4. **Build command:** `npm run build:site`
5. **Deploy command:** `npx wrangler deploy --config site/wrangler.jsonc`
6. **Root directory / path:** leave as the repository root (`/`).
7. **Build variables** (Advanced settings → Variables). Copy the values from your `.env.local`:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_KEY`
   - `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`

   These three are public-safe (they end up in the app anyway). **Do not** add `DEN_WEB_BASE_URL`:
   the build script sets it itself. If the build log complains about Node's version, add
   `NODE_VERSION` = `22`.
8. **Save and Deploy.** Wait for the build to go green. You get a `den-site.<something>.workers.dev`
   address. Open `<that address>/app` to check.
9. The Worker → **Settings** → **Domains & Routes** → **Add** → **Custom Domain** →
   `den.ericzhong.ca`. Cloudflare makes the DNS record and the HTTPS certificate for you (can take a
   few minutes).

## 3. Supabase: allow sign-in to come back to the live site

Supabase dashboard → project **den-dev** → **Authentication** → **URL Configuration**.

1. **Site URL:** `https://den.ericzhong.ca/app`
2. **Redirect URLs** → **Add URL** → `https://den.ericzhong.ca/app/onboarding`
   Keep the `localhost` ones: they're for testing on your computer.

## 4. Google Cloud: allow Google sign-in from the live site

console.cloud.google.com → project **den-app** → **APIs & Services** → **Credentials** → the
**Web** OAuth client (not the Android one).

1. **Authorized JavaScript origins** → **Add URI** → `https://den.ericzhong.ca` (no `/app`, no slash
   at the end).
2. **Authorized redirect URIs:** no change (that one is Supabase's own address).
3. **Save.** Google says changes can take a few minutes to apply.

---

## Checking it worked

- `https://den.ericzhong.ca/join/<a real code>` → lands on the join card (or sign-in, then the card).
- Email code sign-in and Google sign-in both work at `https://den.ericzhong.ca/app`.
- On a laptop: open Settings, press reload → still Settings.
- In a terminal (type `curl.exe`, not `curl`: in PowerShell, `curl` is a nickname for a different command):
  - `curl.exe -i https://den.ericzhong.ca/.well-known/assetlinks.json` → `200`, `content-type: application/json`, no `location:` line.
  - `curl.exe -i https://den.ericzhong.ca/app/nope.js` → `404`.

## Running it on your computer

```
npm run build:site   # builds the web app into site/public/app
npm run site:dev     # serves the whole site at http://localhost:8787
```
