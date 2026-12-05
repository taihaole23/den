// A pretend "no signal" switch, for testing error states while building den.
//
// Every request Supabase makes (loading roommates, saving your profile, sending
// an email code…) goes through `fetch`. We hand Supabase our own fetch (see
// src/lib/supabase.ts) that checks this switch first:
//   off → a normal request, nothing changes
//   on  → wait a moment (so loading states are visible), then fail exactly the
//         way a phone with no signal does. Nothing is sent, nothing is deleted.
//
// The switch lives only in memory: reloading the app turns it off again.
// It only exists in development (__DEV__); a real release build ignores it.

import { useSyncExternalStore } from 'react';

const FAKE_DELAY = 600; // ms: about how long a real request takes to give up quickly

let offline = false;
const listeners = new Set<() => void>();

export function setFakeOffline(next: boolean) {
  offline = __DEV__ && next;
  listeners.forEach((listener) => listener());
}

// For the Settings toggle: re-renders whenever the switch flips.
export function useFakeOffline() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => offline,
  );
}

export const devFetch: typeof fetch = async (input, init) => {
  if (__DEV__ && offline) {
    await new Promise((resolve) => setTimeout(resolve, FAKE_DELAY));
    // The same kind of error the browser/phone throws when there's no connection.
    throw new TypeError('Network request failed (pretend offline is on in Settings)');
  }
  return fetch(input, init);
};
