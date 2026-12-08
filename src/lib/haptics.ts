// Every buzz in den. goes through here, so Settings → Haptics can switch them all off at once.
//
// It looks exactly like expo-haptics (same three functions, same names), so a file just imports
//   import * as Haptics from '../lib/haptics';
// instead of 'expo-haptics', and nothing else changes. Each function checks the switch first:
//   on  → passes the buzz on to expo-haptics
//   off → does nothing (and still hands back a finished Promise, so `.catch(() => {})` works)
//
// The switch is saved on this device (AsyncStorage), not in the database: it's about this
// phone, not about you, so another phone of yours keeps its own. It's also NOT a "den." key,
// so signing out (clearDeviceCache in deviceCache.ts) leaves it alone.
//
// It starts as "on" and reads the saved value as soon as the app loads. Until that answer
// arrives (a few milliseconds), a buzz would still happen: there's nothing to buzz that early.

import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ExpoHaptics from 'expo-haptics';

export { ImpactFeedbackStyle, NotificationFeedbackType } from 'expo-haptics';

const STORAGE_KEY = 'device.haptics'; // "on" / "off"

let enabled = true;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

AsyncStorage.getItem(STORAGE_KEY)
  .then((saved) => {
    if (saved === 'off') {
      enabled = false;
      tell();
    }
  })
  .catch(() => {}); // unreadable? Stay on.

const done = Promise.resolve();

export const impactAsync = (style?: ExpoHaptics.ImpactFeedbackStyle) =>
  enabled ? ExpoHaptics.impactAsync(style) : done;

export const notificationAsync = (type?: ExpoHaptics.NotificationFeedbackType) =>
  enabled ? ExpoHaptics.notificationAsync(type) : done;

export const selectionAsync = () => (enabled ? ExpoHaptics.selectionAsync() : done);

// ─── The switch (Settings → feel → Haptics) ───
export const hapticsEnabled = () => enabled;

export function setHapticsEnabled(next: boolean) {
  enabled = next;
  tell();
  AsyncStorage.setItem(STORAGE_KEY, next ? 'on' : 'off').catch(() => {});
}

function watch(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Re-renders whenever the switch flips (same idea as useFakeOffline in devNetwork.ts).
export function useHapticsEnabled() {
  return useSyncExternalStore(watch, hapticsEnabled);
}
