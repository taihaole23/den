// "Are notifications allowed on this phone?", shared by Settings and the Notifications page.
//
//   const { permission, ask } = usePushPermission();
//   permission: null (still checking) | 'granted' | 'ask' | 'blocked' | 'unavailable' (web)
//   ask(): shows Android's prompt (if it still may) and saves the push token on a yes.
//
// One answer for the whole app (a tiny store), so the Settings row changes the moment the
// Notifications page gets a yes. Checks again every time den. comes back to the front: that's
// how it notices "Open phone settings" → switched on → back to den.

import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { askPushPermission, checkPushPermission, savePushToken } from './push';
import type { PushPermission } from './push';

let current: PushPermission | null = null;
const listeners = new Set<() => void>();

function set(next: PushPermission) {
  const wasOff = current !== null && current !== 'granted';
  current = next;
  listeners.forEach((listener) => listener());
  if (next === 'granted' && wasOff) savePushToken(); // just turned on: this phone gets pings now
}

let asking = false; // Android's prompt sends den. to the background and back: don't double-check
const recheck = () => {
  if (!asking) checkPushPermission().then(set);
};

let watching = 0;
let appState: { remove: () => void } | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (watching++ === 0) {
    recheck();
    appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') recheck();
    });
  }
  return () => {
    listeners.delete(listener);
    if (--watching === 0) {
      appState?.remove();
      appState = null;
    }
  };
}

export async function askForPush(): Promise<PushPermission> {
  asking = true;
  try {
    const answer = await askPushPermission();
    set(answer);
    return answer;
  } finally {
    asking = false;
  }
}

export function usePushPermission() {
  const permission = useSyncExternalStore(subscribe, () => current);
  // A screen that mounts later still gets a fresh look.
  useEffect(() => {
    recheck();
  }, []);
  return { permission, ask: askForPush };
}
