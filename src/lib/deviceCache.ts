// Small copies of my data kept on this device, so den. can open instantly (and
// offline) instead of waiting for the database every time.
//
//   readCache(key, userId)          → the saved copy, or null
//   writeCache(key, userId, value)  → save a copy (null removes it)
//   clearDeviceCache()              → forget everything den. saved (used on sign-out)
//
// Lives in AsyncStorage (the app's private storage; localStorage on web), next to
// the sign-in session. Every copy is tagged with the account id, so if someone else
// signs in on this device they never see the last person's data.
//
// Every key starts with "den." so clearDeviceCache() can find them all. (The sign-in
// session itself is saved by Supabase under its own "sb-..." key, which we leave alone:
// signing out removes that one.)

import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'den.';
export type CacheKey = `${typeof PREFIX}${string}`;

type Tagged<T> = { userId: string; value: T };

export async function readCache<T>(key: CacheKey, userId: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Tagged<T>;
    return saved.userId === userId ? (saved.value ?? null) : null; // (?? null: a copy in an older format)
  } catch {
    return null; // unreadable copy? Act like there isn't one; the database has the real thing.
  }
}

export async function writeCache<T>(key: CacheKey, userId: string, value: T | null) {
  try {
    if (value === null) await AsyncStorage.removeItem(key);
    else await AsyncStorage.setItem(key, JSON.stringify({ userId, value } satisfies Tagged<T>));
  } catch {
    // Couldn't write the copy? No harm: the database still has the real thing.
  }
}

export async function clearDeviceCache() {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const ours = keys.filter((key) => key.startsWith(PREFIX));
    if (ours.length > 0) await AsyncStorage.multiRemove(ours);
  } catch {
    // Nothing more we can do. Copies are tagged with the account id, so a
    // different person signing in still won't see them.
  }
}
