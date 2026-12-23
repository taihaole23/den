// Opens what a tapped ping is about: a person's page (push step B5) or a plan (plans task 5).
// Draws nothing but its own toast.
//
// Lives inside the tabs (src/app/(tabs)/_layout.tsx), so it only runs once you're signed in and
// set up. src/lib/push.ts remembers the tap (the "waiting tap"); this waits until your roommates
// (or plans) have loaded, then:
//
//   roommate is in your suite          → their page (switching to the Home tab if needed)
//   not in your suite (left, or the
//     ping was for another account)    → Home, with "Can't open that one. They're not in your suite."
//   it's about you                     → Home, quietly (the server never sends that, but just in case)
//   can't load your roommates at all   → stays put, quietly (offline with nothing saved: can't tell)
//
//   a plan I'm in                      → that plan's sheet
//   not there                          → ask the database once more first: den. may have been asleep
//                                        since the plan was made. Still not there → Home, "That plan's gone."
//   couldn't ask (offline)             → stays put, "Couldn't reach den. Try again."
//
// Something open on top (the status sheet, Profile, another roommate's page)? It's closed first,
// one layer per step: after each close the screen's address changes and this runs again. At most
// 3 closes, so it can never get stuck going round in circles.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'expo-router';

import { planProblemLine } from '../lib/planCopy';
import { dropPingTap, getWaitingPingTap, subscribeToPingTaps } from '../lib/push';
import type { PingTap } from '../lib/push';
import { pingTapCopy } from '../lib/pushCopy';
import { usePlans } from '../state/Plans';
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
  const { plans, checked, refreshPlans, toast: plansToast } = usePlans();
  const toast = useToast();
  const showToast = toast.show;
  const showPlansToast = plansToast.show; // drawn above every screen
  const islandClearance = useIslandClearance();
  const closes = useRef(0);
  // The extra look for a plan that isn't here: which tap it was for, and whether the database answered.
  const [looked, setLooked] = useState<{ tap: PingTap; ok: boolean } | null>(null);
  const lookingFor = useRef<PingTap | null>(null);

  // One step towards `target`. True once we're there (or on our way, with nothing left to close).
  const step = useCallback(
    (target: string, open: () => void) => {
      if (pathname === target) return true; // already there
      if (TABS.has(pathname) || !router.canDismiss() || closes.current >= MAX_CLOSES) {
        open();
        return true;
      }
      closes.current += 1;
      router.dismissAll(); // close what's on top; the new address brings us back here
      return false;
    },
    [pathname, router]
  );

  // A person.
  useEffect(() => {
    if (!tap) {
      closes.current = 0;
      return;
    }
    if (!('userId' in tap)) return;
    if (members === null) {
      if (membersFailed) dropPingTap(); // can't tell who's in the suite: leave things as they are
      return; // otherwise still loading: this runs again when they arrive
    }

    const person = tap.userId !== userId ? members.find((m) => m.id === tap.userId) : undefined;
    const arrived = person
      ? // No fromX/fromY: there's no row to fly the avatar from, so the page simply fades in.
        step(`/roommate/${person.id}`, () => router.push({ pathname: '/roommate/[id]', params: { id: person.id } }))
      : step('/', () => router.navigate('/'));
    if (!arrived) return;
    dropPingTap();
    if (!person && tap.userId !== userId) showToast(pingTapCopy.notInSuite);
  }, [tap, members, membersFailed, userId, router, step, showToast]);

  // A plan.
  useEffect(() => {
    if (!tap || !('planId' in tap)) return;
    const { planId } = tap;

    if (plans?.some((p) => p.id === planId)) {
      const arrived = step(`/plan/${planId}`, () => router.push({ pathname: '/plan/[id]', params: { id: planId } }));
      if (arrived) dropPingTap();
      return;
    }
    if (checked === 'no') return; // plans are still loading: this runs again when they arrive

    if (looked?.tap !== tap) {
      if (lookingFor.current === tap) return; // already asking
      lookingFor.current = tap;
      refreshPlans().then((ok) => setLooked({ tap, ok }));
      return;
    }
    if (!looked.ok) {
      dropPingTap();
      showPlansToast(planProblemLine('offline'));
      return;
    }
    if (!step('/', () => router.navigate('/'))) return;
    dropPingTap();
    showPlansToast(planProblemLine('gone'));
  }, [tap, plans, checked, looked, refreshPlans, router, step, showPlansToast]);

  return <Toast toast={toast.current} bottom={islandClearance + space.sm} />;
}
