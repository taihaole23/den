<div align="center">

<a href="https://den.ericzhong.ca">
  <img src="docs/readme/demo.webp" width="100%" alt="A 24-second tour of den. Eric sets his status to sleeping and Jordan's phone updates by itself. Then the shared shopping list, answering a plan, the map, and the desktop view.">
</a>

One glance tells you who's home, who's asleep and who's down to hang. Made for dorm roommates.

**[Open it in your browser](https://den.ericzhong.ca/app)** &nbsp;·&nbsp; **[Download for Android](https://github.com/taihaole23/den/releases/latest/download/den.apk)** &nbsp;·&nbsp; **[Website](https://den.ericzhong.ca)**

</div>

<br>

## What it does

<table>
  <tr>
    <td width="33%"><img src="docs/readme/status.webp" alt="Six statuses: a wheel for picking what you're up to and for how long"></td>
    <td width="33%"><img src="docs/readme/list.webp" alt="One shared list: oat milk has just been added by Jordan"></td>
    <td width="33%"><img src="docs/readme/plans.webp" alt="A time for all: four roommates' calendars side by side, with a dinner placed where everyone is free"></td>
  </tr>
  <tr>
    <td width="33%"><img src="docs/readme/week.webp" alt="Who's free when: a roommate's day and a grid of their free time this week"></td>
    <td width="33%"><img src="docs/readme/map.webp" alt="An opt-in map: roommates shown as pins around the suite"></td>
    <td width="33%"><img src="docs/readme/pings.webp" alt="Pings you pick: a switch for each status you want to hear about"></td>
  </tr>
</table>

- **Status:** home, sleeping, studying, guests over, out, or down to hang. Set how long it lasts and it runs out by itself.
- **Shared list:** add it once and everyone sees it. Swipe something away by accident? Undo puts it back exactly where it was.
- **Plans:** pick who's coming, find a gap in everyone's week, and they answer with one tap.
- **Calendars:** import from your phone or paste a calendar link. Share titles, or just "busy".
- **Map:** off until you turn it on. Precise, approximate, or gone.
- **Pokes:** a tap that says "hey". It arrives silently if they're asleep.

<br>

<img src="docs/readme/desktop.webp" alt="den. on a computer: who's home on the left, a roommate's week on the right">

## How it's built

One TypeScript codebase makes the Android app and the website.

```mermaid
flowchart LR
  A["Android app"] <--> S
  W["Website"] <--> S

  subgraph S["Supabase"]
    direction TB
    Auth["Sign-in<br/>Google or email code"]
    DB[("Postgres<br/>security rules on every table")]
    RT["Realtime<br/>one private channel per suite"]
    EF["Edge Functions<br/>pings, pokes, calendar links"]
    DB --> RT
    DB --> EF
  end

  EF --> P["Expo Push"]
  P --> N["Pings on phones"]
```

| Part | Made with |
|---|---|
| **App** | Expo, React Native, Expo Router, TypeScript |
| **Motion** | Reanimated and Gesture Handler |
| **Backend** | Supabase: Postgres, Auth, Realtime, Storage, Edge Functions |
| **Map** | MapLibre with OpenFreeMap tiles and a custom muted style |
| **Hosting** | Cloudflare Workers for the website, EAS for Android builds |

## The interesting problems

**The app talks straight to the database.** Anyone can pull the public key out of an app and send their own requests, so the database has to be the one that says no. Everything starts out forbidden, then gets allowed column by column. [Over 600 SQL checks](supabase/tests/rls_check.sql) play fake users trying to read, change or join things they shouldn't.

**A live feed can't check who may see a delete.** Once a row is gone, there's nothing left to check permissions against. So den. never listens for deletes: leaving a suite, pausing your location and removing a list item are all *updates*, which can be checked. That's also what makes Undo restore the exact same item.

**Two quick taps can save in the wrong order.** Statuses change on screen instantly and save in the background, so an old save could finish last and win. A save counter and server-stamped times make sure your last pick always sticks.

**Animations stuttered on the web.** Opening a sheet froze JavaScript for about 140 ms, right as the slide began. Handing the big animations to the browser's own compositor keeps them moving through the freeze.

More of these, with the options I turned down and why, are in the [tech notes](docs/TECH-NOTES.md).

## Run it yourself

You'll need Node and a [Supabase](https://supabase.com) project of your own.

```bash
git clone https://github.com/taihaole23/den.git
cd den
npm install
```

Run the files in `supabase/migrations/` in order in Supabase's SQL Editor, then create `.env.local`:

```bash
EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
EXPO_PUBLIC_SUPABASE_KEY=sb_publishable_...
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=...   # only for Google sign-in
```

```bash
npm run web
```

That's enough for the browser version. Android needs its own [development build](https://docs.expo.dev/develop/development-builds/introduction/), because the map and Google sign-in use native code. Push pings and calendar links also need the Edge Functions deployed; [the production setup guide](docs/production-setup.md) covers everything.

## Find your way around

```
src/app          screens (each file is a route)
src/components   the pieces screens are made of
src/state        shared state: session, suite, statuses, plans
src/lib          data, live updates, calendars, animation helpers
supabase         migrations, Edge Functions and security tests
site             the website and its Cloudflare Worker
```

[How it works](HOW-IT-WORKS.md) explains each feature in plain English. [The roadmap](ROADMAP.md) has what's next.

<br>

<div align="center">
Designed and built by Eric Zhong. The people in these pictures are made up.

Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, tiles by <a href="https://openfreemap.org">OpenFreeMap</a>.
</div>
