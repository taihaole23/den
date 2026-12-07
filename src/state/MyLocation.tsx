// Shared app state for MY location on the Map (Map step 2: see ROADMAP.md).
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
//
// Step 2 keeps all of this on the device: nobody else sees it yet. In step 4 the
// latest spot gets sent to Supabase, and turning it off deletes it there too.
//
// How the following works: expo-location's watchPositionAsync() calls us back every
// time you move about 10 m (in the browser it uses the browser's own location feature).
// It hands back a "subscription"; calling its remove() stops the following.

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { AppState } from 'react-native';
import * as Location from 'expo-location';

import type { LngLat } from '../data/mockMap';
import { readCache, writeCache } from '../lib/deviceCache';
import { useSession } from './Session';

const CACHE_KEY = 'den.mapSharing';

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
type Mine = { userId: string; sharing: boolean; spot: MySpot | null; problem: LocationProblem | null };
const blank = { sharing: false, spot: null, problem: null };

export function MyLocationProvider({ children }: { children: ReactNode }) {
  const { userId } = useSession();
  const [mine, setMine] = useState<Mine | null>(null);
  const [asking, setAsking] = useState(false);
  const { sharing, spot, problem } = mine && mine.userId === userId ? mine : blank;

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
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const saved = await readCache<boolean>(CACHE_KEY, userId);
      if (!saved || cancelled) return;
      try {
        const permission = await Location.getForegroundPermissionsAsync();
        if (cancelled) return;
        if (permission.granted) update(userId, { sharing: true });
        else writeCache(CACHE_KEY, userId, false); // permission was taken away: back to off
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

  const turnOn = useCallback(async () => {
    if (!userId) return;
    setAsking(true);
    update(userId, { problem: null });
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.granted) {
        update(userId, { sharing: true });
        writeCache(CACHE_KEY, userId, true);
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
    update(userId, { sharing: false, spot: null, problem: null }); // "pause = delete my location": forget it straight away
    writeCache(CACHE_KEY, userId, false);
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
