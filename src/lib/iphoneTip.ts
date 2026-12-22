// "Nicer full screen": the tip card iPhone Safari visitors see on Home, and whether this phone
// has closed it (src/components/iphone/SafariTip.tsx draws it).
//
//   const { visible, close } = useIphoneTip();
//
// Only in iPhone Safari: the home-screen app is already full screen, and other iPhone browsers
// don't have the steps the popup shows (src/lib/place.ts). × closes it for good.
//
// Saved under a "device." key, not a "den." one, so signing out doesn't bring it back.
// Works like pendingInvite.ts: read once, then a copy is kept here. So × still works for this visit
// when the browser won't save anything, and the card never flashes up before we know it was closed.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { getPlace } from './place';

const STORAGE_KEY = 'device.iphoneTipClosed';

// How tall the card is. Home leaves this much extra room at the bottom while it shows.
export const TIP_HEIGHT = 76;

const inSafari = getPlace() === 'iphone-safari'; // can't change while the page is open

let closed: boolean | undefined; // undefined = not read from storage yet
const listeners = new Set<() => void>();

function set(next: boolean) {
  closed = next;
  listeners.forEach((listener) => listener());
}

if (inSafari) {
  AsyncStorage.getItem(STORAGE_KEY)
    .then((saved) => {
      if (closed === undefined) set(saved !== null);
    })
    .catch(() => {
      if (closed === undefined) set(false); // can't read? Act like it was never closed.
    });
}

function close() {
  set(true);
  AsyncStorage.setItem(STORAGE_KEY, 'yes').catch(() => {});
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const visibleNow = () => inSafari && closed === false;

export function useIphoneTip(): { visible: boolean; close: () => void } {
  return { visible: useSyncExternalStore(subscribe, visibleNow, visibleNow), close };
}
