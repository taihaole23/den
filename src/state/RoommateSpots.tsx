// Shared app state: my suitemates' latest spots on the Map (Map step 4: see ROADMAP.md).
//
//   const { spots, refreshSpots, applyLiveLocation } = useRoommateSpots();
//   spots.get(personId) → { at, updatedAt }   (at = null: they've paused sharing)
//                        undefined            (they've never shared, or we haven't loaded yet)
//
// How it stays up to date:
//   - Loads once each time the suite changes (sign in, create, join).
//   - Live updates (src/state/LiveUpdates.tsx) pass each new or changed `locations` row to
//     applyLiveLocation(), so pins move without refreshing. They also call refreshSpots() after
//     every (re)connect, to catch anything missed while we weren't listening.
//   - Someone who leaves has their row deleted by the database, which we never hear about
//     (we don't listen for deletes). That's fine: the Map only draws people who are still in
//     the suite's member list, and that list updates live already (0009).
//
// Not saved on the device on purpose: where people are is the one thing we don't want lying
// around on a phone. It's a tiny fetch.

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { fetchSuiteSpots, spotFromRow } from '../lib/locations';
import type { LocationRow, SavedSpot } from '../lib/locations';
import { useSession } from './Session';
import { useSuite } from './Suite';

type RoommateSpotsState = {
  spots: ReadonlyMap<string, SavedSpot>;
  refreshSpots: () => void;
  applyLiveLocation: (row: LocationRow) => void;
};

const RoommateSpotsContext = createContext<RoommateSpotsState | null>(null);

// Tagged with whose and which suite, so nobody ever sees spots from a suite they've left
// or from the last person signed in on this device (same idea as Suite.tsx).
type Found = { userId: string; suiteId: string; spots: Map<string, SavedSpot> };
const NONE: ReadonlyMap<string, SavedSpot> = new Map();

export function RoommateSpotsProvider({ children }: { children: ReactNode }) {
  const { userId } = useSession();
  const suiteId = useSuite().savedSuite?.id ?? null;
  const [found, setFound] = useState<Found | null>(null);
  const spots = found && found.userId === userId && found.suiteId === suiteId ? found.spots : NONE;

  const load = useCallback(async (forUser: string, forSuite: string) => {
    const result = await fetchSuiteSpots();
    // Failed (offline)? Keep what's on screen; the next reconnect fetches again.
    if (result.ok) setFound({ userId: forUser, suiteId: forSuite, spots: result.spots });
  }, []);

  useEffect(() => {
    if (!userId || !suiteId) return;
    let current = true; // false once the person or suite changes: ignore a late answer
    fetchSuiteSpots().then((result) => {
      if (current && result.ok) setFound({ userId, suiteId, spots: result.spots });
    });
    return () => {
      current = false;
    };
  }, [userId, suiteId]);

  const refreshSpots = useCallback(() => {
    if (userId && suiteId) load(userId, suiteId);
  }, [userId, suiteId, load]);

  // One spot arrived live. Only keep it if it's newer than what we have (a late message, or
  // the echo of a fetch we already did, shouldn't move a pin backwards).
  const applyLiveLocation = useCallback(
    (row: LocationRow) => {
      if (!userId || !suiteId) return;
      const spot = spotFromRow(row);
      setFound((prev) => {
        const base = prev && prev.userId === userId && prev.suiteId === suiteId ? prev.spots : new Map<string, SavedSpot>();
        const known = base.get(row.user_id);
        if (known && known.updatedAt >= spot.updatedAt) return prev;
        const next = new Map(base);
        next.set(row.user_id, spot);
        return { userId, suiteId, spots: next };
      });
    },
    [userId, suiteId],
  );

  return (
    <RoommateSpotsContext value={{ spots, refreshSpots, applyLiveLocation }}>{children}</RoommateSpotsContext>
  );
}

export function useRoommateSpots() {
  const value = useContext(RoommateSpotsContext);
  if (!value) throw new Error('useRoommateSpots must be used inside <RoommateSpotsProvider>');
  return value;
}
