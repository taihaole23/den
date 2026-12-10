// MY status in the Supabase `statuses` table (one row per person, overwritten on each change).
//
//   fetchMyStatus()              → my saved status, or null if I've never set one
//   saveMyStatus(key, endsAt, letSuiteKnow?)   (an update, or an insert the first time; never an upsert)
//                                → saves it, and hands back the row exactly as the database
//                                  stored it (including the server's own `updated_at`).
//                                  letSuiteKnow = the sheet's "Let the suite know" toggle: the
//                                  database queues a ping only if it's on (0018). Left out
//                                  ("keep going") = the saved value stays as it was.
//   readCachedStatus(userId)     → the copy kept on this device, so Home shows the right
//                                  status the instant the app opens
//   endsAtFor(duration)          → when a picked duration runs out
//
// Why the row comes back from the server: `updated_at` ("since 8:40 pm") is stamped by the
// database itself (a trigger in supabase/migrations/0001_init.sql; the app isn't even allowed
// to write it). So the time everyone sees comes from one clock, not each person's phone.
//
// Like profile.ts, everything returns a plain result, never a raw Supabase error.
// The database's security rules only let me read and write MY OWN row.

import type { PostgrestError } from '@supabase/supabase-js';

import { supabase } from './supabase';
import { readCache, writeCache } from './deviceCache';
import type { SavedStatus } from './members';
import type { DurationKey } from './statusCopy';
import type { StatusKey } from '../theme';

export type StatusProblem = 'signedOut' | 'offline' | 'unknown';

export type StatusFetchResult = { ok: true; status: SavedStatus | null } | { ok: false; reason: StatusProblem };
export type StatusSaveResult = { ok: true; status: SavedStatus } | { ok: false; reason: StatusProblem };

const CACHE_KEY = 'den.myStatus';

export const readCachedStatus = (userId: string) => readCache<SavedStatus>(CACHE_KEY, userId);
export const writeCachedStatus = (userId: string, status: SavedStatus | null) => writeCache(CACHE_KEY, userId, status);

// Who's signed in, read from the session saved on this device (no network needed).
async function myId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

// supabase-js reports "couldn't reach the server at all" as status 0.
function problemFrom(error: PostgrestError, status: number, what: string): StatusProblem {
  if (status === 0) return 'offline';
  if (__DEV__) console.warn(`[den] ${what} failed:`, error.code, error.message);
  return 'unknown';
}

// A row as the database sends it → the shape the app uses.
type StatusRow = { status: string; ends_at: string | null; note: string | null; updated_at: string };
const fromRow = (row: StatusRow): SavedStatus => ({
  key: row.status as StatusKey,
  endsAt: row.ends_at,
  note: row.note,
  updatedAt: row.updated_at,
});

export async function fetchMyStatus(): Promise<StatusFetchResult> {
  const id = await myId();
  if (!id) return { ok: false, reason: 'signedOut' };

  const { data, error, status } = await supabase
    .from('statuses')
    .select('status, ends_at, note, updated_at')
    .eq('user_id', id)
    .maybeSingle(); // "one row or none": none = never set a status

  if (error) return { ok: false, reason: problemFrom(error, status, 'fetchMyStatus') };
  const saved = data ? fromRow(data) : null;
  await writeCache(CACHE_KEY, id, saved);
  return { ok: true, status: saved };
}

export async function saveMyStatus(
  key: StatusKey,
  endsAt: string | null,
  letSuiteKnow?: boolean
): Promise<StatusSaveResult> {
  const id = await myId();
  if (!id) return { ok: false, reason: 'signedOut' };

  // note: null for now; the line under the status ("until 11:00 pm", "since 8:40 pm")
  // is worked out from the times, so it's right in every roommate's time zone.
  const changes = {
    status: key,
    ends_at: endsAt,
    note: null,
    ...(letSuiteKnow === undefined ? {} : { let_suite_know: letSuiteKnow }),
  };

  // Overwrite my row, or add it the very first time.
  // Why not one "upsert": an upsert reads the values it writes back in (Postgres's EXCLUDED),
  // and that needs permission to READ let_suite_know, which nobody has (0018 keeps it
  // write-only). A plain update or insert only needs permission to write it.
  let result = await updateMyRow(id, changes);
  if (!result.error && !result.data) {
    result = await insertMyRow(id, changes); // no row yet: my first status ever
    // Another of my devices added it a moment ago ("duplicate key")? Then it exists: update it.
    if (result.error?.code === '23505') result = await updateMyRow(id, changes);
  }

  const { data, error, status } = result;
  if (error) return { ok: false, reason: problemFrom(error, status, 'saveMyStatus') };
  if (!data) return { ok: false, reason: 'unknown' }; // (only if the row vanished mid-save)
  const saved = fromRow(data);
  await writeCache(CACHE_KEY, id, saved);
  return { ok: true, status: saved };
}

// Both send back the row as saved (only the columns the app may read). maybeSingle: none = no row.
type StatusChanges = { status: StatusKey; ends_at: string | null; note: null; let_suite_know?: boolean };
const SAVED_COLUMNS = 'status, ends_at, note, updated_at';

const updateMyRow = (id: string, changes: StatusChanges) =>
  supabase.from('statuses').update(changes).eq('user_id', id).select(SAVED_COLUMNS).maybeSingle();

const insertMyRow = (id: string, changes: StatusChanges) =>
  supabase
    .from('statuses')
    .insert({ user_id: id, ...changes })
    .select(SAVED_COLUMNS)
    .maybeSingle();

// When a duration runs out, as ISO text for the database. null = no end time.
//   30 min / 1 hour → that long from now
//   Tonight         → the next 9:00 am (at 2 am that's 9 am today; at 11 pm, tomorrow)
//   Until I change  → null: no end time, never runs out
//   Custom          → the sheet passes its own picked time instead (null here is only a fallback)
export function endsAtFor(duration: DurationKey, now = new Date()): string | null {
  switch (duration) {
    case '30m':
      return new Date(now.getTime() + 30 * 60_000).toISOString();
    case '1h':
      return new Date(now.getTime() + 60 * 60_000).toISOString();
    case 'tonight': {
      const nineAm = new Date(now);
      nineAm.setHours(9, 0, 0, 0);
      if (nineAm <= now) nineAm.setDate(nineAm.getDate() + 1);
      return nineAm.toISOString();
    }
    case 'open':
    case 'custom':
      return null;
  }
}
