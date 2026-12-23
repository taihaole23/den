// Live updates: connects Supabase Realtime (src/lib/realtime.ts) to the app's shared state.
//
// It draws nothing. It sits inside all the providers (src/app/_layout.tsx), and while I'm
// signed in and in a suite, it listens to that suite and passes each change on:
//   a status changed       → Suite.tsx (the roommate's row on Home morphs)
//                            and MyStatus.tsx too, if it's mine (changed on another device)
//   a list item changed    → ShoppingList.tsx
//   the owner removed me   → Suite.tsx forgets the suite → Find your suite, with a notice
//   …or removed someone else → Suite.tsx fetches the members again, so they drop off Home
//   a profile changed      → Suite.tsx (that roommate's name / colour, everywhere)
//                            and MyStatus.tsx too, if it's mine (changed on another device)
//   a spot on the Map moved → RoommateSpots.tsx (their pin moves, or goes grey if they paused)
//   some plan changed      → Plans.tsx fetches the ones I'm in again
//   someone joined or left → fetch the members again (they appear / drop off Home), and the
//                            suite too (the same signal fires when the invite code changes)
//   just (re)connected     → fetch the suite, members, my status, the list, the spots and
//                            the plans once, to catch up
//   channel refused        → check I'm still in the suite (being removed is one way to get refused)
//
// Signing out, leaving the suite or joining another one stops it (and starts a new one if
// there's a new suite to listen to).

import { useEffect, useRef } from 'react';

import { listenToSuite } from '../lib/realtime';
import { useMyStatus } from './MyStatus';
import { usePlans } from './Plans';
import { useRoommateSpots } from './RoommateSpots';
import { useSession } from './Session';
import { useShoppingList } from './ShoppingList';
import { useSuite } from './Suite';

export function LiveUpdates() {
  const { userId } = useSession();
  const suite = useSuite();
  const myStatus = useMyStatus();
  const list = useShoppingList();
  const spots = useRoommateSpots();
  const plans = usePlans();
  const suiteId = suite.savedSuite?.id ?? null;

  // The newest versions of everything, for changes that arrive later. (Keeping them in a ref
  // means the connection isn't restarted every time the screen re-draws.)
  const latest = useRef({ userId, suite, myStatus, list, spots, plans });
  useEffect(() => {
    latest.current = { userId, suite, myStatus, list, spots, plans };
  });

  useEffect(() => {
    if (!userId || !suiteId) return;
    let checking = false; // a refused channel retries; one check at a time is plenty
    const recheck = () => {
      if (checking) return;
      checking = true;
      latest.current.suite.recheckSuite().finally(() => {
        checking = false;
      });
    };

    return listenToSuite(suiteId, {
      onStatus: (row) => {
        const now = latest.current;
        if (row.user_id === now.userId) now.myStatus.applyLiveStatus(row);
        now.suite.applyLiveStatus(row);
      },
      onItem: (row, event) => latest.current.list.applyLiveItem(row, event),
      onRemoved: (row) => latest.current.suite.applyRemoval(row),
      // Someone joined or left (or the code changed): fetch the people, and the suite itself
      // (that brings a new invite code along too).
      onSuiteChanged: () => {
        latest.current.suite.applyMembersChanged(); // anyone who left turns to dust on Home
        recheck();
      },
      onLocation: (row) => latest.current.spots.applyLiveLocation(row),
      onProfile: (row) => {
        const now = latest.current;
        if (row.id === now.userId) now.myStatus.applyLiveProfile(row);
        now.suite.applyLiveProfile(row);
      },
      onPlansChanged: () => void latest.current.plans.refreshPlans(),
      onTrouble: recheck,
      onConnected: () => {
        const now = latest.current;
        recheck();
        now.suite.refreshMembers();
        now.myStatus.refreshMyStatus();
        now.list.refreshList();
        now.spots.refreshSpots();
        void now.plans.refreshPlans();
      },
    });
  }, [userId, suiteId]);

  return null;
}
