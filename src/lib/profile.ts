// My profile (name, avatar colour, avatar emoji, photo) in the Supabase `profiles` table.
//
//   fetchMyProfile()        → my saved name + colour, or null if I haven't made one yet
//   saveMyProfile(profile)  → writes it: updates my row if it exists, otherwise adds it,
//                             and hands back the row as saved (with the server's time)
//   readCachedProfile(id)   → the copy kept on this device, so the app can show my real
//                             name the instant it opens, before the database answers
//   profileFromRow(row)     → a row as it arrives live (src/lib/realtime.ts) → a SavedProfile
//
// Every saved version carries `updatedAt`: the server's clock at the moment it was saved
// (0012_live_profiles.sql). Live updates can arrive late, so this is how the app tells
// which of two versions is the newer one (isNewerProfile).
//
// Like auth.ts, both return a plain result the screens can switch on, so no screen
// ever shows a raw Supabase error. Friendly words live in src/lib/profileCopy.ts.
//
// The database's security rules (supabase/migrations/0001_init.sql) make sure I can
// only ever read or write MY OWN row, whatever this code asks for.

import type { PostgrestError } from '@supabase/supabase-js';

import { supabase } from './supabase';
import { readCache, writeCache } from './deviceCache';
import type { AvatarColorKey } from '../theme';

// emoji: null = no emoji, show my initial (0014_avatar_emoji.sql).
// photo: where my photo is in Storage ("<my id>/<name>.jpg"), null = none (0016_avatar_photos.sql).
// A photo beats an emoji, and an emoji beats the initial.
export type Profile = { name: string; color: AvatarColorKey; emoji: string | null; photo: string | null };
// What a save sends. Leave `emoji` / `photo` out to keep whatever is saved (onboarding only knows name + colour).
export type ProfileUpdate = Omit<Profile, 'emoji' | 'photo'> & { emoji?: string | null; photo?: string | null };
// As the database has it. updatedAt can be missing only in a device copy from before 0012.
export type SavedProfile = Profile & { updatedAt?: string };

// A profile row exactly as the database sends it (also what live updates deliver).
export type ProfileRow = {
  id: string;
  name: string;
  color: string;
  avatar_emoji: string | null;
  avatar_path?: string | null; // missing only if 0016 hasn't been run
  updated_at: string;
};

export type ProfileProblem = 'signedOut' | 'offline' | 'unknown';

export type FetchResult = { ok: true; profile: SavedProfile | null } | { ok: false; reason: ProfileProblem };
export type SaveResult = { ok: true; profile: SavedProfile } | { ok: false; reason: ProfileProblem };

export const profileFromRow = (
  row: Pick<ProfileRow, 'name' | 'color' | 'avatar_emoji' | 'avatar_path' | 'updated_at'>
): SavedProfile => ({
  name: row.name,
  color: row.color as AvatarColorKey,
  emoji: row.avatar_emoji ?? null,
  photo: row.avatar_path ?? null,
  updatedAt: row.updated_at,
});

// The columns every read and save asks for.
const COLUMNS = 'name, color, avatar_emoji, avatar_path, updated_at';

// Is `a` newer than `b`? Without both times we can't tell, so we say yes (take the new one).
export const isNewerProfile = (a: SavedProfile, b: SavedProfile) =>
  !a.updatedAt || !b.updatedAt || Date.parse(a.updatedAt) >= Date.parse(b.updatedAt);

// Who's signed in, read from the session saved on this device (no network needed).
async function myId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

// The copy on this device (see deviceCache.ts): tagged with my account id, so if
// someone else signs in here they never see the last person's name.
const CACHE_KEY = 'den.myProfile';

// (A copy saved before emoji or photos existed has no `emoji` / `photo`: that means none.)
export const readCachedProfile = (userId: string) =>
  readCache<SavedProfile>(CACHE_KEY, userId).then((p) => (p ? { ...p, emoji: p.emoji ?? null, photo: p.photo ?? null } : null));
// Live updates change my profile between fetches, so they save the copy too.
export const writeCachedProfile = (userId: string, profile: SavedProfile | null) =>
  writeCache(CACHE_KEY, userId, profile);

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
    .select(COLUMNS)
    .eq('id', id)
    .maybeSingle(); // "one row or none", instead of an error when there's none

  if (error) return { ok: false, reason: problemFrom(error, status, 'fetchMyProfile') };
  const profile = data ? profileFromRow(data) : null;
  await writeCache(CACHE_KEY, id, profile);
  return { ok: true, profile };
}

export async function saveMyProfile({ name, color, emoji, photo }: ProfileUpdate): Promise<SaveResult> {
  const id = await myId();
  if (!id) return { ok: false, reason: 'signedOut' };
  const row = { name: name.trim(), color };

  // Not one "upsert": our rules only allow *changing* name and color (never id),
  // and an upsert can try to rewrite id too. So: try to update my row...
  // (.select() hands back the row as saved, so we get the server's updated_at.)
  // The emoji and photo only go along when given: undefined = leave it as it is.
  const changes = {
    ...row,
    ...(emoji === undefined ? {} : { avatar_emoji: emoji }),
    ...(photo === undefined ? {} : { avatar_path: photo }),
  };
  const updated = await supabase.from('profiles').update(changes).eq('id', id).select(COLUMNS);
  if (updated.error) return { ok: false, reason: problemFrom(updated.error, updated.status, 'saveMyProfile') };
  let saved = updated.data[0];
  if (!saved) {
    // ...and if there wasn't one yet, add it. (Name + colour only: a new profile starts
    // without an emoji or photo, and our rules don't let them be written on the way in.)
    const inserted = await supabase.from('profiles').insert({ id, ...row }).select(COLUMNS).single();
    if (inserted.error) return { ok: false, reason: problemFrom(inserted.error, inserted.status, 'saveMyProfile') };
    saved = inserted.data;
  }
  const profile = profileFromRow(saved);
  await writeCache(CACHE_KEY, id, profile);
  return { ok: true, profile };
}
