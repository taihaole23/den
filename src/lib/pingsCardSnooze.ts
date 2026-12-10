// "Not now" on the "know who's home." card (src/components/home/PingsCard.tsx), remembered on
// this phone.
//
//   isPingsCardSnoozed() → true while the card should stay hidden
//   snoozePingsCard()    → "Not now" was tapped
//   resetPingsCard()     → forget every "Not now" (Settings → developer, dev builds only)
//   onPingsCardReset()   → the card listens, so it re-checks without waiting for den. to reopen
//
// Rules: each "Not now" hides the card for 7 days. The 3rd "Not now" hides it for good, so
// nobody gets nagged forever. (They can still turn pings on in Settings or the phone's settings.)
//
// Saved like the Haptics switch (src/lib/haptics.ts): about this phone, not about you, so it's
// NOT a "den." key and signing out leaves it alone.

import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'device.pingsCard';
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SNOOZES = 3; // after the 3rd "Not now", never again

type Snooze = { count: number; until: number }; // until = a time in ms (Date.now() style)

async function readSnooze(): Promise<Snooze> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<Snooze>) : null;
    return { count: Number(saved?.count) || 0, until: Number(saved?.until) || 0 };
  } catch {
    return { count: 0, until: 0 }; // unreadable? Act like it was never snoozed.
  }
}

export async function isPingsCardSnoozed(): Promise<boolean> {
  const { count, until } = await readSnooze();
  return count >= MAX_SNOOZES || Date.now() < until;
}

export async function snoozePingsCard() {
  const { count } = await readSnooze();
  const next: Snooze = { count: count + 1, until: Date.now() + SNOOZE_MS };
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
}

// ─── Reset (dev only) ───
const resetListeners = new Set<() => void>();

export async function resetPingsCard() {
  await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
  resetListeners.forEach((listener) => listener());
}

// Returns the "stop listening" function, ready for a useEffect clean-up.
export function onPingsCardReset(listener: () => void) {
  resetListeners.add(listener);
  return () => {
    resetListeners.delete(listener);
  };
}
