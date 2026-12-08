// Everyone in my suite (me included): who they are and what they're up to.
//
//   fetchSuiteMembers()          → the people in my suite, each with their profile and status
//   readCachedMembers(userId)    → the copy kept on this device, so Home can draw instantly
//
// Three tables, asked at the same time and joined up here:
//   suite_members  → who's in the suite (and their role / when they joined)
//   profiles       → their name, colour and avatar emoji
//   statuses       → their current status (missing = they haven't set one yet)
// No "which suite" filter anywhere: the database's security rules (supabase/migrations/
// 0001_init.sql) only ever show me my own suite's rows, so "give me everyone" means
// "give me my suite".
//
// Like suite.ts, it returns a plain result the screens can switch on, never a raw error.

import { supabase } from './supabase';
import { readCache, writeCache } from './deviceCache';
import type { AvatarColorKey, StatusKey } from '../theme';

// A status exactly as the database keeps it. Times stay as text (ISO, e.g.
// "2026-12-04T23:00:00+00:00") so the device copy can be saved as-is.
export type SavedStatus = {
  key: StatusKey;
  endsAt: string | null; // null = no end time given
  note: string | null;
  updatedAt: string; // when it was set
};

export type Member = {
  id: string; // their account id
  name: string;
  color: AvatarColorKey;
  emoji?: string | null; // avatar emoji, null = their initial (missing in device copies from before 0014)
  photo?: string | null; // their photo's path in Storage, null = none (missing in device copies from before 0016)
  role: 'owner' | 'member';
  joinedAt: string;
  status: SavedStatus | null; // null = no status yet
};

export type MembersProblem = 'signedOut' | 'offline' | 'unknown';
export type MembersFetchResult = { ok: true; members: Member[] } | { ok: false; reason: MembersProblem };

// The device copy remembers which suite it was for, so a copy from an old suite is ignored.
type CachedMembers = { suiteId: string; members: Member[] };
const CACHE_KEY = 'den.suiteMembers';

export async function readCachedMembers(userId: string, suiteId: string): Promise<Member[] | null> {
  const cached = await readCache<CachedMembers>(CACHE_KEY, userId);
  return cached?.suiteId === suiteId ? cached.members : null;
}

// Live updates change a member's status between fetches, so they save the copy too.
export const writeCachedMembers = (userId: string, suiteId: string, members: Member[]) =>
  writeCache<CachedMembers>(CACHE_KEY, userId, { suiteId, members });

// A `statuses` row → the shape the app uses. (Also used for live updates.)
export const statusFromRow = (row: StatusRow): SavedStatus => ({
  key: row.status as StatusKey,
  endsAt: row.ends_at,
  note: row.note,
  updatedAt: row.updated_at,
});

// Is status `a` newer than `b`? (Compared as real times: the formats can differ.)
export const isNewerStatus = (a: SavedStatus, b: SavedStatus) => Date.parse(a.updatedAt) > Date.parse(b.updatedAt);

// The rows as they come back from each table.
type MemberRow = { user_id: string; role: 'owner' | 'member'; joined_at: string };
type ProfileRow = { id: string; name: string; color: string; avatar_emoji: string | null; avatar_path: string | null };
export type StatusRow = { user_id: string; status: string; ends_at: string | null; note: string | null; updated_at: string };

export async function fetchSuiteMembers(suiteId: string): Promise<MembersFetchResult> {
  const { data: auth } = await supabase.auth.getSession(); // read from the device, no network
  const userId = auth.session?.user.id;
  if (!userId) return { ok: false, reason: 'signedOut' };

  // All three at once: about as quick as asking for one.
  const [members, profiles, statuses] = await Promise.all([
    supabase
      .from('suite_members')
      .select('user_id, role, joined_at')
      .order('joined_at') // longest-standing first; Home keeps this order within each group
      .order('user_id'), // same tie-break as the database's "who becomes owner" rule
    supabase.from('profiles').select('id, name, color, avatar_emoji, avatar_path'),
    supabase.from('statuses').select('user_id, status, ends_at, note, updated_at'),
  ]);

  for (const result of [members, profiles, statuses]) {
    if (result.error) {
      // supabase-js reports "couldn't reach the server at all" as status 0.
      if (result.status === 0) return { ok: false, reason: 'offline' };
      if (__DEV__) console.warn('[den] fetchSuiteMembers failed:', result.error.code, result.error.message);
      return { ok: false, reason: 'unknown' };
    }
  }

  // Look-ups by account id, so joining them up is quick.
  const profileById = new Map((profiles.data as ProfileRow[]).map((p) => [p.id, p]));
  const statusById = new Map((statuses.data as StatusRow[]).map((s) => [s.user_id, s]));

  const list: Member[] = [];
  for (const row of members.data as MemberRow[]) {
    const profile = profileById.get(row.user_id);
    if (!profile) continue; // can't really happen (every member has a profile), but never draw a nameless row
    const status = statusById.get(row.user_id);
    list.push({
      id: row.user_id,
      name: profile.name,
      color: profile.color as AvatarColorKey,
      emoji: profile.avatar_emoji,
      photo: profile.avatar_path,
      role: row.role,
      joinedAt: row.joined_at,
      status: status ? statusFromRow(status) : null,
    });
  }

  await writeCachedMembers(userId, suiteId, list);
  return { ok: true, members: list };
}
