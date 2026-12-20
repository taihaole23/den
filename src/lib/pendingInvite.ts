// The "pending invite": a suite code from a tapped invite link, remembered on this device
// while the person signs in and sets up their profile. The start route (src/state/startRoute.ts)
// reads it, so after onboarding they land on the "Join Suite 4B?" card instead of having to
// type the code on "find your suite."
//
//   savePendingInvite('K7Q2MX') → remember it (the /join/[code] screen, when signed out)
//   clearPendingInvite()        → forget it (joined, "Not now", or signed out)
//   usePendingInvite()          → the code, or null (none, or older than 24 hours)
//
// Saved as { code, savedAt } in AsyncStorage (localStorage on web, so it survives the page
// leaving for Google sign-in and coming back).
//
// The key is deliberately NOT a "den." key: those are wiped by clearDeviceCache() whenever
// den. opens signed out (src/state/Session.tsx), which is exactly when someone taps a link
// before signing in. Like the Haptics switch, it belongs to the device, not to an account.
// Session.tsx clears it on a real sign-out instead.
//
// Read once when den. starts; after that this file keeps its own copy, and every screen using
// the hooks re-draws when it changes.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'device.pendingInvite';
const MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

type Saved = { code: string; savedAt: number }; // savedAt = Date.now() style

// undefined = not read from storage yet; null = there isn't one.
let current: Saved | null | undefined;
const listeners = new Set<() => void>();

function set(next: Saved | null) {
  current = next;
  listeners.forEach((listener) => listener());
}

// Starts reading as soon as anything imports this file (i.e. when den. starts).
AsyncStorage.getItem(STORAGE_KEY)
  .then((raw) => {
    if (current !== undefined) return; // saved/cleared while we were reading: that's newer
    const saved = raw ? (JSON.parse(raw) as Partial<Saved>) : null;
    const ok = typeof saved?.code === 'string' && typeof saved.savedAt === 'number';
    set(ok ? { code: saved.code as string, savedAt: saved.savedAt as number } : null);
  })
  .catch(() => {
    if (current === undefined) set(null); // unreadable? Act like there's none.
  });

export async function savePendingInvite(code: string): Promise<void> {
  const next: Saved = { code, savedAt: Date.now() };
  set(next);
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
}

export async function clearPendingInvite(): Promise<void> {
  set(null);
  await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Plain strings/booleans, so React sees "no change" unless something really changed.
const codeNow = () => (current && Date.now() - current.savedAt < MAX_AGE_MS ? current.code : null);
const checkedNow = () => current !== undefined;

// The code, or null. Null too while it's still being read: use usePendingInviteChecked() when
// "not read yet" must not be mistaken for "none" (the start route does).
export function usePendingInvite(): string | null {
  return useSyncExternalStore(subscribe, codeNow, codeNow);
}

export function usePendingInviteChecked(): boolean {
  return useSyncExternalStore(subscribe, checkedNow, checkedNow);
}
