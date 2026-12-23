// Shared app state for MY location on the Map (Map steps 2 and 4: see ROADMAP.md).
//
//   const { mode, sharing, rough, spot, problem, choose } = useMyLocation();
//   choose('precise' | 'approx' | 'off')   ← Settings → Location sharing is the one place that does this
//
// Two separate things decide whether you're sharing:
//   mode        what YOU chose. Remembered on this device until you change it.
//   permission  what the phone / browser allows right now. Some browsers forget it after every
//               visit, so losing it never changes your choice: den. asks again once when you open
//               the Map (resume), and if you say yes, carries on with the choice you'd made.
//
// The rules (from the Map plan):
//   - Off by default. Choosing Precise or Approximate asks for permission first.
//   - Only while den. is open: we follow your position while the app (or browser tab) is
//     in front, on any tab, and stop the moment it goes to the background.
//   - Latest spot only. Nothing is kept from before. Precise is rounded to about 10 m,
//     Approximate to about 1 km (the database rounds again, so it can't be skipped).
//   - Going to Approximate wipes the precise spot on the server before anything else is sent.
//   - Turning it off forgets your spot straight away.
//   - The choice is remembered on this device, for your account only (deviceCache.ts).
//   - The device in front decides (decided 2026-12-08): opening den. on a device where it's
//     off wipes any old spot your account left on the server (say, from another
//     browser hours ago). So "location off · roommates can't see you" is always true.
//
// Step 4: your spot is also sent to Supabase (src/lib/locations.ts), so your suitemates see it:
//   - while sharing is on, den. is in front, and you're in a suite;
//   - when you move, but at most once every 15 seconds (walking doesn't flood the server);
//   - and every 2 minutes even if you haven't moved, so your pin stays "live" for others.
// Turning it off wipes your spot on the server. If that fails (offline), we keep trying every
// 30 seconds until it works, and remember to on this device in case den. is closed first.
//
// How the following works: expo-location's watchPositionAsync() calls us back every
// time you move about 10 m (in the browser it uses the browser's own location feature).
// It hands back a "subscription"; calling its remove() stops the following.

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import * as Location from 'expo-location';

import type { LngLat } from '../data/mockMap';
import { readCache, writeCache } from '../lib/deviceCache';
import { saveMySpot, wipeMySpot } from '../lib/locations';
import { useSession } from './Session';
import { useSuite } from './Suite';

const CACHE_KEY = 'den.mapSharing';
const WIPE_KEY = 'den.mapWipePending'; // "switched off, but the server may still have my spot"

const SEND_EVERY = 15_000; // at most one send per 15 s while moving
const STILL_HERE_EVERY = 2 * 60_000; // re-send this often while standing still
const WIPE_RETRY = 30_000; // wiping failed: try again this often

// 4 decimal places ≈ 11 m north–south (a bit less east–west here). Close enough to
// see which building someone's in, without pinpointing which room. 2 places ≈ 1.1 km.
const round = (n: number, rough: boolean) => (rough ? Math.round(n * 100) / 100 : Math.round(n * 10_000) / 10_000);

export type LocationMode = 'precise' | 'approx' | 'off';

// ask     → not asked yet, or the browser forgot (it only allowed one visit)
// denied  → said no, or blocked in settings
type Permission = 'unknown' | 'ask' | 'granted' | 'denied';

export type MySpot = { at: LngLat; updatedAt: number };

// What went wrong, if anything (words for each are in src/lib/mapCopy.ts):
//   denied      → you said no to the permission question
//   blocked     → location is blocked for den. (said no before, or turned off in settings)
//   unavailable → allowed, but the phone / browser can't work out where you are
export type LocationProblem = 'denied' | 'blocked' | 'unavailable';

type MyLocationState = {
  mode: LocationMode; // what you chose
  sharing: boolean; // you chose to share AND it's allowed
  rough: boolean; // your spot is approximate: you chose that, or it's all the phone gives den.
  phoneOnlyRough: boolean; // you chose Precise, but Android only allows den. an approximate spot
  needsAsk: boolean; // you chose to share, but the permission question has to be asked (again)
  asking: boolean; // waiting on the permission question
  spot: MySpot | null; // null = off, or no fix yet
  problem: LocationProblem | null;
  choose: (next: LocationMode) => Promise<void>;
  resume: () => Promise<void>; // ask for permission (again), keeping your choice
};

const MyLocationContext = createContext<MyLocationState | null>(null);

// Tagged with whose it is, so if someone else signs in on this device they start
// from off instead of seeing the last person's spot (same idea as MyStatus.tsx).
// wipePending: the server may still have a spot I don't want there. Nothing is sent until it's gone.
type Mine = {
  userId: string;
  mode: LocationMode;
  permission: Permission;
  coarse: boolean; // Android's own "Approximate" permission
  spot: MySpot | null;
  problem: LocationProblem | null;
  wipePending: boolean;
};
const blank = {
  mode: 'off' as LocationMode,
  permission: 'unknown' as Permission,
  coarse: false,
  spot: null,
  problem: null,
  wipePending: false,
};

type Allowed = { permission: Permission; coarse: boolean; problem: LocationProblem | null };

// Turns expo-location's answer into ours.
function readPermission(answer: Location.LocationPermissionResponse): Allowed {
  const coarse = answer.android?.accuracy === 'coarse';
  if (answer.granted) return { permission: 'granted', coarse, problem: null };
  // Browsers: allowed, but the first look for you failed. Following you may still work.
  if (answer.status === 'granted') return { permission: 'granted', coarse, problem: 'unavailable' };
  if (answer.status === 'undetermined') return { permission: 'ask', coarse, problem: null };
  // Android may let us ask once more (canAskAgain). Browsers always claim so, but never do.
  const blocked = Platform.OS === 'web' || !answer.canAskAgain;
  return { permission: 'denied', coarse, problem: blocked ? 'blocked' : 'denied' };
}

export function MyLocationProvider({ children }: { children: ReactNode }) {
  const { userId } = useSession();
  const suiteId = useSuite().savedSuite?.id ?? null;
  const [mine, setMine] = useState<Mine | null>(null);
  const [asking, setAsking] = useState(false);
  const { mode, permission, coarse, spot, problem, wipePending } = mine && mine.userId === userId ? mine : blank;
  const wanted = mode !== 'off';
  const sharing = wanted && permission === 'granted';
  const rough = mode === 'approx' || coarse;

  // Change part of MY state (for whoever's signed in now), starting from blank if it was someone else's.
  const update = useCallback(
    (forUser: string, change: Partial<Omit<Mine, 'userId'>>) =>
      setMine((prev) => ({ ...(prev?.userId === forUser ? prev : { ...blank, userId: forUser }), ...change })),
    [],
  );
  // Wipe my spot on the server (the effect below does it), and remember to in case den. closes first.
  const startWipe = useCallback(
    (forUser: string) => {
      update(forUser, { wipePending: true });
      writeCache(WIPE_KEY, forUser, true);
    },
    [update],
  );
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');

  // Is den. in front? (On the web: is this browser tab the one you're looking at?)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => sub.remove();
  }, []);

  // Whoever signs in starts from off (see `Mine` above), then gets their saved choice back.
  // If it's off here, any spot still on the server came from another device (or an old session):
  // wipe it, so roommates see the same thing this screen says.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const [unfinished, saved] = await Promise.all([
        readCache<boolean>(WIPE_KEY, userId), // a wipe didn't get through last time: finish it
        readCache<LocationMode | boolean>(CACHE_KEY, userId),
      ]);
      if (cancelled) return;
      // Before the Location page this was a plain on/off switch: on meant precise.
      const savedMode: LocationMode = saved === true ? 'precise' : saved || 'off';
      update(userId, { mode: savedMode, wipePending: !!unfinished || savedMode === 'off' });
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, update]);

  // Check what's allowed (without asking): when den. opens with sharing chosen, and each time it
  // comes back to the front, e.g. after a trip to the phone's settings.
  useEffect(() => {
    if (!userId || !wanted || !appActive) return;
    let cancelled = false;
    Location.getForegroundPermissionsAsync()
      .then(readPermission)
      .catch((): Allowed => ({ permission: 'ask', coarse: false, problem: null })) // can't check: asking will tell
      .then((now) => {
        if (cancelled) return;
        setMine((prev) => {
          if (prev?.userId !== userId) return prev;
          // Safari keeps answering "ask" even after you said yes for this visit: a yes stands.
          if (now.permission === 'ask' && prev.permission !== 'unknown') return prev;
          if (now.permission === prev.permission && now.coarse === prev.coarse) return prev;
          return { ...prev, ...now, spot: now.permission === 'granted' ? prev.spot : null };
        });
        // Taken away or blocked: roommates shouldn't be left with an old spot.
        if (now.permission === 'denied') startWipe(userId);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, wanted, appActive, startWipe]);

  // Follow your position while sharing is on AND den. is in front.
  useEffect(() => {
    if (!userId || !sharing || !appActive) return;
    let subscription: Location.LocationSubscription | null = null;
    let stopped = false;
    Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Balanced, distanceInterval: 10 },
      (fix) => {
        const at: LngLat = [round(fix.coords.longitude, rough), round(fix.coords.latitude, rough)];
        update(userId, { problem: null, spot: { at, updatedAt: fix.timestamp } });
      },
      () => update(userId, { problem: 'unavailable' }),
    )
      .then((sub) => {
        if (stopped) sub.remove(); // switched off before following had even started
        else subscription = sub;
      })
      .catch(() => update(userId, { problem: 'unavailable' }));
    return () => {
      stopped = true;
      subscription?.remove();
    };
  }, [userId, sharing, rough, appActive, update]); // rough: start over, so the next spot is rounded the new way

  // --- Sending my spot to the server (step 4) ---
  // The newest spot, for the timers below (they fire between re-draws).
  const spotRef = useRef(spot);
  useEffect(() => {
    spotRef.current = spot;
  });
  const lastSent = useRef(0);
  const canSend = !!userId && !!suiteId && sharing && appActive && !wipePending; // a wipe always goes first

  // A new spot: send it, or if we sent one less than 15 s ago, send the newest one when the
  // 15 s are up. (Each new spot replaces the waiting one, so only the newest goes.)
  useEffect(() => {
    if (!canSend || !spot) return;
    const timer = setTimeout(
      () => {
        const latest = spotRef.current;
        if (!latest) return;
        lastSent.current = Date.now();
        saveMySpot(latest.at, rough); // fails quietly: the next move or the 2-minute re-send tries again
      },
      Math.max(0, lastSent.current + SEND_EVERY - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [canSend, spot, suiteId, rough]);

  // Standing still: watchPositionAsync stays quiet, so re-send every 2 minutes to say "still here".
  useEffect(() => {
    if (!canSend) return;
    const timer = setInterval(() => {
      const latest = spotRef.current;
      if (!latest) return;
      lastSent.current = Date.now();
      saveMySpot(latest.at, rough);
    }, STILL_HERE_EVERY);
    return () => clearInterval(timer);
  }, [canSend, rough]);

  // Switched off (or to Approximate): wipe my spot on the server, and keep trying until it works.
  useEffect(() => {
    if (!userId || !wipePending) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const attempt = async () => {
      const done = await wipeMySpot();
      if (stopped) return;
      if (done) {
        update(userId, { wipePending: false });
        writeCache(WIPE_KEY, userId, false);
      } else {
        timer = setTimeout(attempt, WIPE_RETRY);
      }
    };
    attempt();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [userId, wipePending, appActive, update]); // appActive: back in front → try again straight away

  const resume = useCallback(async () => {
    if (!userId) return;
    setAsking(true);
    try {
      const now = readPermission(await Location.requestForegroundPermissionsAsync());
      update(userId, now);
      if (now.permission === 'denied') startWipe(userId);
    } catch {
      update(userId, { permission: 'denied', problem: 'unavailable' });
      startWipe(userId);
    } finally {
      setAsking(false);
    }
  }, [userId, update, startWipe]);

  const choose = useCallback(
    async (next: LocationMode) => {
      if (!userId) return;
      // The old spot was rounded the old way (or shouldn't exist any more): forget it here straight away.
      update(userId, { mode: next, spot: null, problem: null });
      writeCache(CACHE_KEY, userId, next);
      lastSent.current = 0; // the first spot after a change goes out without the 15 s wait
      if (next !== 'precise') startWipe(userId); // off, or approximate: nothing exact may stay on the server
      if (next !== 'off') await resume(); // already allowed? Then this doesn't show anything.
    },
    [userId, update, startWipe, resume],
  );

  return (
    <MyLocationContext
      value={{
        mode,
        sharing,
        rough,
        phoneOnlyRough: sharing && mode === 'precise' && coarse,
        needsAsk: wanted && permission === 'ask',
        asking,
        spot: sharing ? spot : null,
        problem: wanted ? problem : null,
        choose,
        resume,
      }}
    >
      {children}
    </MyLocationContext>
  );
}

export function useMyLocation() {
  const value = useContext(MyLocationContext);
  if (!value) throw new Error('useMyLocation must be used inside <MyLocationProvider>');
  return value;
}
