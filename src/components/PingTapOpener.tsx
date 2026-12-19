// Opens the page a tapped ping is about (push step B5). Draws nothing but its own toast.
//
// Lives inside the tabs (src/app/(tabs)/_layout.tsx), so it only runs once you're signed in and
// set up. src/lib/push.ts remembers the tap (the "waiting tap"); this waits until your roommates
// have loaded, then:
//
//   roommate is in your suite          → their page (switching to the Home tab if needed)
//   not in your suite (left, or the
//     ping was for another account)    → Home, with "Can't open that one. They're not in your suite."
//   it's about you                     → Home, quietly (the server never sends that, but just in case)
//   can't load your roommates at all   → stays put, quietly (offline with nothing saved: can't tell)
//
// Something open on top (the status sheet, Profile, another roommate's page)? It's closed first,
// one layer per step: after each close the screen's address changes and this runs again. At most
// 3 closes, so it can never get stuck going round in circles.

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'expo-router';

import { dropPingTap, getWaitingPingTap, subscribeToPingTaps } from '../lib/push';
import { pingTapCopy } from '../lib/pushCopy';
import { useSession } from '../state/Session';
import { useSuite } from '../state/Suite';
import { space } from '../theme';
import { useIslandClearance } from './IslandTabBar';
import { Toast, useToast } from './Toast';

// The four tabs' addresses (route groups like "(home)" don't show up in them).
const TABS = new Set(['/', '/map', '/list', '/settings']);
const MAX_CLOSES = 3;

export function PingTapOpener() {
  const tap = useSyncExternalStore(subscribeToPingTaps, getWaitingPingTap, getWaitingPingTap);
  const pathname = usePathname();
  const router = useRouter();
  const { userId } = useSession();
  const { members, membersFailed } = useSuite();
  const toast = useToast();
  const showToast = toast.show;
  const islandClearance = useIslandClearance();
  const closes = useRef(0);

  useEffect(() => {
    if (!tap) {
      closes.current = 0;
      return;
    }
    if (members === null) {
      if (membersFailed) dropPingTap(); // can't tell who's in the suite: leave things as they are
      return; // otherwise still loading: this runs again when they arrive
    }

    const person = tap.userId !== userId ? members.find((m) => m.id === tap.userId) : undefined;
    const target = person ? `/roommate/${person.id}` : '/';
    const finish = () => {
      dropPingTap();
      if (!person && tap.userId !== userId) showToast(pingTapCopy.notInSuite);
    };

    if (pathname === target) return finish(); // already there
    if (TABS.has(pathname) || !router.canDismiss() || closes.current >= MAX_CLOSES) {
      if (person) {
        // No fromX/fromY: there's no row to fly the avatar from, so the page simply fades in.
        router.push({ pathname: '/roommate/[id]', params: { id: person.id } });
      } else if (pathname !== '/') {
        router.navigate('/');
      }
      return finish();
    }
    closes.current += 1;
    router.dismissAll(); // close what's on top; the new address brings us back here
  }, [tap, pathname, members, membersFailed, userId, router, showToast]);

  return <Toast toast={toast.current} bottom={islandClearance + space.sm} />;
}
