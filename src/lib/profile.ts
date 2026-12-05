// My profile (name + avatar colour) in the Supabase `profiles` table.
//
//   fetchMyProfile()        → my saved name + colour, or null if I haven't made one yet
//   saveMyProfile(profile)  → writes it: updates my row if it exists, otherwise adds it
//   readCachedProfile()     → the copy kept on this device, so the app can show my real
//                             name the instant it opens, before the database answers
//
// Like auth.ts, both return a plain result the screens can switch on, so no screen
// ever shows a raw Supabase error. Friendly words live in src/lib/profileCopy.ts.
//
// The database's security rules (supabase/migrations/0001_init.sql) make sure I can
// only ever read or write MY OWN row, whatever this code asks for.

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PostgrestError } from '@supabase/supabase-js';

import { supabase } from './supabase';
import type { AvatarColorKey } from '../theme';

export type Profile = { name: string; color: AvatarColorKey };

export type ProfileProblem = 'signedOut' | 'offline' | 'unknown';

export type FetchResult = { ok: true; profile: Profile | null } | { ok: false; reason: ProfileProblem };
export type SaveResult = { ok: true } | { ok: false; reason: ProfileProblem };

// Who's signed in, read from the session saved on this device (no network needed).
async function myId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

// ─── The copy on this device ──────────────────────────────────────────────────
// Kept in AsyncStorage (the app's private storage; localStorage on web), next to
// the sign-in session. It's tagged with the account id, so if someone else signs
// in on this device they never see the last person's name.
const CACHE_KEY = 'den.myProfile';
type Cached = Profile & { userId: string };

async function writeCache(userId: string, profile: Profile | null) {
  try {
    if (profile) await AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ userId, ...profile } satisfies Cached));
    else await AsyncStorage.removeItem(CACHE_KEY);
  } catch {
    // Couldn't write the copy? No harm: the database still has the real thing.
  }
}

export async function readCachedProfile(): Promise<Profile | null> {
  try {
    const [id, raw] = await Promise.all([myId(), AsyncStorage.getItem(CACHE_KEY)]);
    if (!id || !raw) return null;
    const cached = JSON.parse(raw) as Cached;
    return cached.userId === id ? { name: cached.name, color: cached.color } : null;
  } catch {
    return null;
  }
}

// supabase-js reports "couldn't reach the server at all" as status 0.
function problemFrom(error: PostgrestError, status: number, what: string): ProfileProblem {
  if (status === 0) return 'offline';
  if (__DEV__) console.warn(`[den] ${what} failed:`, error.code, error.message);
  return 'unknown';
}

export async function fetchMyProfile(): Promise<FetchResult> {
  const id = await myId();
  if (!id) return { ok: false, reason: 'signedOut' };

  const { data, error, status } = await supabase
    .from('profiles')
    .select('name, color')
    .eq('id', id)
    .maybeSingle(); // "one row or none", instead of an error when there's none

  if (error) return { ok: false, reason: problemFrom(error, status, 'fetchMyProfile') };
  const profile = data ? { name: data.name, color: data.color as AvatarColorKey } : null;
  await writeCache(id, profile);
  return { ok: true, profile };
}

export async function saveMyProfile({ name, color }: Profile): Promise<SaveResult> {
  const id = await myId();
  if (!id) return { ok: false, reason: 'signedOut' };
  const row = { name: name.trim(), color };

  // Not one "upsert": our rules only allow *changing* name and color (never id),
  // and an upsert can try to rewrite id too. So: try to update my row...
  const updated = await supabase.from('profiles').update(row).eq('id', id).select('id');
  if (updated.error) return { ok: false, reason: problemFrom(updated.error, updated.status, 'saveMyProfile') };
  if (updated.data.length === 0) {
    // ...and if there wasn't one yet, add it.
    const inserted = await supabase.from('profiles').insert({ id, ...row });
    if (inserted.error) return { ok: false, reason: problemFrom(inserted.error, inserted.status, 'saveMyProfile') };
  }
  await writeCache(id, row);
  return { ok: true };
}
