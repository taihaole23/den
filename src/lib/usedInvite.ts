// The "used invite": the invite code this iPhone's den. icon has already dealt with.
//
// Why: an icon added from the invite page may open on that same /join/CODE address EVERY time,
// not just the first. Once you've joined, said "Not now", or the code turned out to be no good,
// it shouldn't ask again: the join screen (src/app/join/[code].tsx) goes to the normal start instead.
//
//   saveUsedInvite('K7Q2MX') → "this one's done", for the next time den. opens
//   useUsedInvite()          → the code that was already done when den. OPENED, null if none,
//                              or undefined while that's still being read
//
// "When den. opened" is on purpose: saving a code doesn't change what the hook says until the next
// open, so the screen you're looking at (say, "that code's no good") never disappears under you.
//
// Home-screen app only (src/lib/place.ts). Everywhere else a link is tapped on purpose, so it always
// gets its page, and this file saves nothing. A "device." key, so signing out doesn't wipe it.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { getPlace } from './place';

const STORAGE_KEY = 'device.usedInvite';
const inApp = getPlace() === 'iphone-app'; // can't change while the page is open

let atOpen: string | null | undefined = inApp ? undefined : null; // undefined = not read yet
const listeners = new Set<() => void>();

function set(next: string | null) {
  atOpen = next;
  listeners.forEach((listener) => listener());
}

if (inApp) {
  AsyncStorage.getItem(STORAGE_KEY)
    .then(set)
    .catch(() => set(null)); // can't read? Act like there's none: they just see the invite again.
}

export async function saveUsedInvite(code: string): Promise<void> {
  if (inApp) await AsyncStorage.setItem(STORAGE_KEY, code).catch(() => {});
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const usedNow = () => atOpen;

export function useUsedInvite(): string | null | undefined {
  return useSyncExternalStore(subscribe, usedNow, usedNow);
}
