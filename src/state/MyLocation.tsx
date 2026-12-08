// Shared app state for MY location on the Map (Map steps 2 and 4: see ROADMAP.md).
//
//   const { sharing, spot, problem, turnOn, turnOff } = useMyLocation();
//
// The rules (from the Map plan):
//   - Off by default. Turning it on asks the phone / browser for permission first.
//   - Only while den. is open: we follow your position while the app (or browser tab) is
//     in front, on any tab, and stop the moment it goes to the background.
//   - Latest spot only, rounded to about 10 m. Nothing is kept from before.
//   - Turning it off forgets your spot straight away.
//   - The switch is remembered on this device, for your account only (deviceCache.ts).
//   - The device in front decides (decided 2026-12-08): opening den. on a device where the
//     switch is off wipes any old spot your account left on the server (say, from another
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
import { AppState } from 'react-native';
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
// see which building someone's in, without pinpointing which room.
const round = (n: number) => Math.round(n * 10_000) / 10_000;

export type MySpot = { at: LngLat; updatedAt: number };

// What went wrong, if anything (words for each are in src/lib/mapCopy.ts):
//   denied      → you said no to the permission question
//   blocked     → location is blocked for den. (said no before, or turned off in settings)
//   unavailable → allowed, but the phone / browser can't work out where you are
export type LocationProblem = 'denied' | 'blocked' | 'unavailable';

type MyLocationState = {
  sharing: boolean;
  asking: boolean; // waiting on the permission question
  spot: MySpot | null; // null = off, or no fix yet
  problem: LocationProblem | null;
  turnOn: () => Promise<void>;
  turnOff: () => void;
};

const MyLocationContext = createContext<MyLocationState | null>(null);

// Tagged with whose it is, so if someone else signs in on this device they start
// from off instead of seeing the last person's spot (same idea as MyStatus.tsx).
// wipePending: switched off, but the server hasn't confirmed my spot is gone yet.
type Mine = {
  userId: string;
  sharing: boolean;
  spot: MySpot | null;
  problem: LocationProblem | null;
  wipePending: boolean;
};
const blank = { sharing: false, spot: null, problem: null, wipePending: false };

export function MyLocationProvider({ children }: { children: ReactNode }) {
  const { userId } = useSession();
  const suiteId = useSuite().savedSuite?.id ?? null;
  const [mine, setMine] = useState<Mine | null>(null);
  const [asking, setAsking] = useState(false);
  const { sharing, spot, problem, wipePending } = mine && mine.userId === userId ? mine : blank;

  // Change part of MY state (for whoever's signed in now), starting from blank if it was someone else's.
  const update = useCallback(
    (forUser: string, change: Partial<Omit<Mine, 'userId'>>) =>
      setMine((prev) => ({ ...(prev?.userId === forUser ? prev : { ...blank, userId: forUser }), ...change })),
    [],
  );
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');

  // Is den. in front? (On the web: is this browser tab the one you're looking at?)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => sub.remove();
  }, []);

  // Whoever signs in starts from off (see `Mine` above), then gets their saved switch back. If it was
  // on, we only carry on if permission is still allowed (it can be taken away in settings).
  // If it's off here, any spot still on the server came from another device (or an old session):
  // wipe it, so roommates see the same thing this screen says.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      if (await readCache<boolean>(WIPE_KEY, userId)) {
        if (cancelled) return;
        update(userId, { wipePending: true }); // a wipe didn't get through last time: finish it
      }
      const saved = await readCache<boolean>(CACHE_KEY, userId);
      if (cancelled) return;
      if (!saved) {
        update(userId, { wipePending: true }); // the wipe below (only touches a spot that's still there)
        return;
      }
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (cancelled) return;
        if (permission.granted) update(userId, { sharing: true });
        else {
          // Permission was taken away: back to off, and wipe the spot the server may still have.
          update(userId, { wipePending: true });
          writeCache(CACHE_KEY, userId, false);
          writeCache(WIPE_KEY, userId, true);
        }
      } catch {
        // Couldn't even check: stay off. The switch is still there to try again.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, update]);

  // Follow your position while sharing is on AND den. is in front.
  useEffect(() => {
    if (!userId || !sharing || !appActive) return;
    let subscription: Location.LocationSubscription | null = null;
    let stopped = false;
    Location.watchPositionAsync(
      { accuracy: Location.Accuracy.Balanced, distanceInterval: 10 },
      (fix) => {
        const at: LngLat = [round(fix.coords.longitude), round(fix.coords.latitude)];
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
  }, [userId, sharing, appActive, update]);

  // --- Sending my spot to the server (step 4) ---
  // The newest spot, for the timers below (they fire between re-draws).
  const spotRef = useRef(spot);
  useEffect(() => {
    spotRef.current = spot;
  });
  const lastSent = useRef(0);
  const canSend = !!userId && !!suiteId && sharing && appActive;

  // A new spot: send it, or if we sent one less than 15 s ago, send the newest one when the
  // 15 s are up. (Each new spot replaces the waiting one, so only the newest goes.)
  useEffect(() => {
    if (!canSend || !spot) return;
    const timer = setTimeout(
      () => {
        const latest = spotRef.current;
        if (!latest) return;
        lastSent.current = Date.now();
        saveMySpot(latest.at); // fails quietly: the next move or the 2-minute re-send tries again
      },
      Math.max(0, lastSent.current + SEND_EVERY - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [canSend, spot, suiteId]);

  // Standing still: watchPositionAsync stays quiet, so re-send every 2 minutes to say "still here".
  useEffect(() => {
    if (!canSend) return;
    const timer = setInterval(() => {
      const latest = spotRef.current;
      if (!latest) return;
      lastSent.current = Date.now();
      saveMySpot(latest.at);
    }, STILL_HERE_EVERY);
    return () => clearInterval(timer);
  }, [canSend]);

  // Switched off: wipe my spot on the server, and keep trying until it works.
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

  const turnOn = useCallback(async () => {
    if (!userId) return;
    setAsking(true);
    update(userId, { problem: null });
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.granted) {
        update(userId, { sharing: true, wipePending: false }); // sharing again: the next spot replaces any old one
        writeCache(CACHE_KEY, userId, true);
        writeCache(WIPE_KEY, userId, false);
      } else {
        update(userId, { problem: permission.canAskAgain ? 'denied' : 'blocked' });
      }
    } catch {
      update(userId, { problem: 'unavailable' });
    } finally {
      setAsking(false);
    }
  }, [userId, update]);

  const turnOff = useCallback(() => {
    if (!userId) return;
    // "Pause = wipe my location": forget it here straight away, and wipe it on the server (above).
    update(userId, { sharing: false, spot: null, problem: null, wipePending: true });
    writeCache(CACHE_KEY, userId, false);
    writeCache(WIPE_KEY, userId, true);
  }, [userId, update]);

  return (
    <MyLocationContext value={{ sharing, asking, spot, problem, turnOn, turnOff }}>{children}</MyLocationContext>
  );
}

export function useMyLocation() {
  const value = useContext(MyLocationContext);
  if (!value) throw new Error('useMyLocation must be used inside <MyLocationProvider>');
  return value;
}
