// My suite in Supabase (the `suites` table).
//
//   fetchMySuite()            → the suite I'm in, or null if I'm not in one yet
//   readCachedSuite(userId)   → the copy kept on this device, so the app knows where
//                               to go the instant it opens
//   createSuite(name)         → start a new suite (I'm its owner), get its invite code
//   joinSuite(code)           → join a roommate's suite with their invite code
//   peekSuite(code)           → the suite's name + who's in it, BEFORE joining (invite links)
//   leaveSuite()              → leave the suite I'm in (and forget it on this device)
//   removeMember(personId)    → owner only: take someone out of the suite (their code goes stale too)
//   resetSuiteCode()          → owner only: a new invite code; the old one stops working
//   setSuiteHome(at)          → owner only: the suite's home spot on the Map (null = clear it)
//   renameSuite(name)         → owner only: a new name for the suite (Settings)
//   fetchMyRemoval()          → the "you were removed from …" note, if there is one
//   forgetSuiteOnDevice(me)   → wipe the device copies of the suite and its people
//
// No filter needed when fetching: the database's security rules (supabase/migrations/
// 0001_init.sql) only ever show me the ONE suite I belong to, so "give me suites" means
// "give me mine". Creating and joining go through two database functions, create_suite
// and join_suite, because those are the only ways into a suite (see the plan, section 3).
//
// Like auth.ts and profile.ts, everything returns a plain result the screens can switch on,
// so no screen ever shows a raw Supabase error. Friendly words live in src/lib/suiteCopy.ts.

import type { PostgrestError } from '@supabase/supabase-js';

import type { LngLat } from '../data/mockMap';
import type { AvatarColorKey } from '../theme';
import { supabase } from './supabase';
import { readCache, writeCache } from './deviceCache';

// home = the suite's spot on the Map (0011_suite_home.sql), or null if the owner hasn't set one.
export type MySuite = { id: string; name: string; code: string; home: LngLat | null };

// How a suite row arrives from the database. Positions are [longitude, latitude] in the app
// (the order MapLibre wants), but two separate columns in the database.
type SuiteRow = { id: string; name: string; code: string; home_lat: number | null; home_lng: number | null };
const SUITE_COLUMNS = 'id, name, code, home_lat, home_lng';

function suiteFromRow(row: SuiteRow): MySuite {
  const home: LngLat | null = row.home_lat !== null && row.home_lng !== null ? [row.home_lng, row.home_lat] : null;
  return { id: row.id, name: row.name, code: row.code, home };
}

export type SuiteProblem = 'signedOut' | 'offline' | 'unknown';
export type SuiteFetchResult = { ok: true; suite: MySuite | null } | { ok: false; reason: SuiteProblem };

// Why creating or joining didn't work. Most come straight from the database functions,
// which stop with a short word (e.g. raise exception 'bad_code').
export type SuiteActionProblem =
  | 'badCode' // join: no suite has that code
  | 'tooManyTries' // join: 10 wrong codes in the last hour (0007_security_batch_2.sql)
  | 'suiteFull' // join: already 8 people
  | 'alreadyInSuite' // you're in one already (one suite per person)
  | 'noProfile' // the database has no name for you yet
  | SuiteProblem;
export type SuiteActionResult =
  | { ok: true; suite: MySuite }
  | { ok: false; reason: 'alreadyInSuite'; suite: MySuite | null } // + the one you're in, if we could get it
  | { ok: false; reason: Exclude<SuiteActionProblem, 'alreadyInSuite'> };

const CACHE_KEY = 'den.mySuite';
const MEMBERS_CACHE_KEY = 'den.suiteMembers'; // saved by members.ts; cleared here on leaving

// Copies saved before Map step 5 have no `home`: treat that as "not set".
export const readCachedSuite = async (userId: string) => {
  const cached = await readCache<MySuite>(CACHE_KEY, userId);
  return cached ? { ...cached, home: cached.home ?? null } : null;
};
export const writeCachedSuite = (userId: string, suite: MySuite | null) => writeCache(CACHE_KEY, userId, suite);

// Left, or removed: the device copies of the suite and its people go.
export async function forgetSuiteOnDevice(userId: string) {
  await writeCache(CACHE_KEY, userId, null);
  await writeCache(MEMBERS_CACHE_KEY, userId, null);
}

export async function fetchMySuite(): Promise<SuiteFetchResult> {
  const { data: auth } = await supabase.auth.getSession(); // read from the device, no network
  const userId = auth.session?.user.id;
  if (!userId) return { ok: false, reason: 'signedOut' };

  const { data, error, status } = await supabase
    .from('suites')
    .select(SUITE_COLUMNS)
    .maybeSingle<SuiteRow>(); // "one row or none", instead of an error when there's none

  if (error) {
    // supabase-js reports "couldn't reach the server at all" as status 0.
    if (status === 0) return { ok: false, reason: 'offline' };
    if (__DEV__) console.warn('[den] fetchMySuite failed:', error.code, error.message);
    return { ok: false, reason: 'unknown' };
  }
  const suite = data ? suiteFromRow(data) : null;
  await writeCache(CACHE_KEY, userId, suite);
  return { ok: true, suite };
}

export const createSuite = (name: string) => callSuiteFunction('create_suite', { suite_name: name.trim() });

// Codes are stored in capitals; the database also tidies spaces and case itself.
export const joinSuite = (code: string) => callSuiteFunction('join_suite', { invite_code: code.trim().toUpperCase() });

// ─── Peek before joining (0026_peek_suite.sql) ────────────────────────────────
// For the "Join Suite 4B?" card an invite link opens. The database hands back only the suite's
// name and each member's first name, colour and emoji: no photos, ids or statuses. A wrong code
// counts toward the same 10-wrong-per-hour limit as joining, and gives back nothing (null).
export type PeekMember = { name: string; color: AvatarColorKey; emoji: string | null };
export type PeekResult =
  | { ok: true; suite: { name: string; members: PeekMember[] } }
  | { ok: false; reason: 'badCode' | 'tooManyTries' | 'offline' | 'unknown' };

type PeekReply = { name: string; members: { name: string; color: string; emoji: string | null }[] } | null;

export async function peekSuite(code: string): Promise<PeekResult> {
  const { data: auth } = await supabase.auth.getSession();
  // The join screen only peeks once you're signed in with a profile; anything else is a surprise.
  if (!auth.session) return { ok: false, reason: 'unknown' };

  const { data, error, status } = await supabase.rpc('peek_suite', { invite_code: code.trim().toUpperCase() });
  if (error) {
    const reason = reasonFrom(error, status, 'peek_suite', { too_many_tries: 'tooManyTries' as const });
    return { ok: false, reason };
  }
  const reply = data as PeekReply;
  if (!reply?.name) return { ok: false, reason: 'badCode' };
  return {
    ok: true,
    suite: {
      name: reply.name,
      // The database only allows the app's colour names, so the cast is safe.
      members: (reply.members ?? []).map((m) => ({ name: m.name, color: m.color as AvatarColorKey, emoji: m.emoji })),
    },
  };
}

// The database's error words → our reasons.
const problemWords: Record<string, SuiteActionProblem> = {
  bad_code: 'badCode', // older databases (before 0007); now a wrong code just gives back no suite
  too_many_tries: 'tooManyTries',
  suite_full: 'suiteFull',
  already_in_suite: 'alreadyInSuite',
  no_profile: 'noProfile',
  not_signed_in: 'signedOut',
};

async function callSuiteFunction(
  fn: 'create_suite' | 'join_suite',
  args: Record<string, string>,
): Promise<SuiteActionResult> {
  const { data: auth } = await supabase.auth.getSession();
  const userId = auth.session?.user.id;
  if (!userId) return { ok: false, reason: 'signedOut' };

  const { data, error, status } = await supabase.rpc(fn, args);
  if (error) {
    const reason = reasonFrom(error, status, fn, problemWords);
    if (reason === 'alreadyInSuite') {
      // Not really a problem: look up the suite you're already in, so the app can take you there.
      const mine = await fetchMySuite();
      return { ok: false, reason, suite: mine.ok ? mine.suite : null };
    }
    return { ok: false, reason };
  }

  // Both functions hand back the whole suite row; we keep just what the app uses.
  // A wrong invite code gives back NO suite (since 0007_security_batch_2.sql: the database
  // writes the wrong guess down, which an error would undo). Depending on how it arrives
  // that's null or a row of empty fields, so check for an id.
  const row = data as SuiteRow | null;
  if (!row?.id) return { ok: false, reason: 'badCode' };
  const suite = suiteFromRow(row);
  await writeCachedSuite(userId, suite);
  return { ok: true, suite };
}

// Leaving = deleting my own row in suite_members (the one kind of delete the rules allow
// there). The database takes care of the rest (handle_member_left in 0001_init.sql): if I
// was the owner, the longest-standing member becomes owner; if nobody's left, the suite and
// its list are deleted. If it worked, the saved copies of the suite are wiped from the device.
export type LeaveResult = { ok: true } | { ok: false; reason: SuiteProblem };

export async function leaveSuite(): Promise<LeaveResult> {
  const { data: auth } = await supabase.auth.getSession();
  const userId = auth.session?.user.id;
  if (!userId) return { ok: false, reason: 'signedOut' };

  const { error, status } = await supabase.from('suite_members').delete().eq('user_id', userId);
  if (error) {
    if (status === 0) return { ok: false, reason: 'offline' };
    if (__DEV__) console.warn('[den] leaveSuite failed:', error.code, error.message);
    return { ok: false, reason: 'unknown' };
  }
  // (Deleting nothing isn't an error: if I'd already left, I'm out either way.)
  await forgetSuiteOnDevice(userId);
  return { ok: true };
}

// ─── Owner only (0007_security_batch_2.sql) ───────────────────────────────────
// The database checks I'm the owner itself; the app only hides the buttons from everyone else.
export type OwnerProblem =
  | 'notOwner' // I'm not the owner (maybe it changed hands a moment ago)
  | 'notInSuite' // remove: they're not in my suite (any more)
  | 'useLeave' // remove: that's me (leaving is Settings → Leave suite)
  | SuiteProblem;
export type RemoveResult = { ok: true } | { ok: false; reason: OwnerProblem };
export type NewCodeResult = { ok: true; code: string } | { ok: false; reason: OwnerProblem };

const ownerProblemWords: Record<string, OwnerProblem> = {
  not_owner: 'notOwner',
  not_in_suite: 'notInSuite',
  use_leave: 'useLeave',
  not_signed_in: 'signedOut',
};

// remove_member(target uuid) → nothing back. It also gives the suite a new code, and (since
// 0008_removed_notice.sql) leaves the removed person a note so their app can tell them.
export async function removeMember(personId: string): Promise<RemoveResult> {
  const { data: auth } = await supabase.auth.getSession();
  if (!auth.session) return { ok: false, reason: 'signedOut' };

  const { error, status } = await supabase.rpc('remove_member', { target: personId });
  if (error) return { ok: false, reason: reasonFrom(error, status, 'remove_member', ownerProblemWords) };
  return { ok: true };
}

// reset_suite_code() → the new code, as text.
export async function resetSuiteCode(): Promise<NewCodeResult> {
  const { data: auth } = await supabase.auth.getSession();
  if (!auth.session) return { ok: false, reason: 'signedOut' };

  const { data, error, status } = await supabase.rpc('reset_suite_code');
  if (error) return { ok: false, reason: reasonFrom(error, status, 'reset_suite_code', ownerProblemWords) };
  if (typeof data !== 'string' || !data) return { ok: false, reason: 'unknown' };
  return { ok: true, code: data };
}

// set_suite_home(lat, lng) → nothing back. Owner only; null clears it (0011_suite_home.sql).
// The database rounds it to ~10 m, so the app does too, to show exactly what was saved.
export type HomeProblem = 'notOwner' | 'badSpot' | SuiteProblem;
export type HomeResult = { ok: true; home: LngLat | null } | { ok: false; reason: HomeProblem };

const homeProblemWords: Record<string, HomeProblem> = {
  not_owner: 'notOwner',
  bad_spot: 'badSpot',
  not_signed_in: 'signedOut',
};

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

export async function setSuiteHome(at: LngLat | null): Promise<HomeResult> {
  const { data: auth } = await supabase.auth.getSession();
  if (!auth.session) return { ok: false, reason: 'signedOut' };

  const home: LngLat | null = at ? [round4(at[0]), round4(at[1])] : null;
  const { error, status } = await supabase.rpc('set_suite_home', { lat: home?.[1] ?? null, lng: home?.[0] ?? null });
  if (error) return { ok: false, reason: reasonFrom(error, status, 'set_suite_home', homeProblemWords) };
  return { ok: true, home };
}

// rename_suite(new_name) → the name as saved (trimmed). Owner only (0013_rename_suite.sql).
export type RenameProblem = 'notOwner' | 'badName' | SuiteProblem;
export type RenameResult = { ok: true; name: string } | { ok: false; reason: RenameProblem };

const renameProblemWords: Record<string, RenameProblem> = {
  not_owner: 'notOwner',
  bad_name: 'badName',
  not_signed_in: 'signedOut',
};

export async function renameSuite(name: string): Promise<RenameResult> {
  const { data: auth } = await supabase.auth.getSession();
  if (!auth.session) return { ok: false, reason: 'signedOut' };

  const { data, error, status } = await supabase.rpc('rename_suite', { new_name: name.trim() });
  if (error) return { ok: false, reason: reasonFrom(error, status, 'rename_suite', renameProblemWords) };
  if (typeof data !== 'string' || !data) return { ok: false, reason: 'unknown' };
  return { ok: true, name: data };
}

// ─── "You were removed" (0008_removed_notice.sql) ─────────────────────────────
// One note per person, readable only by them. It carries the suite's name because once
// you're out, the rules won't show you the suite any more.
export type Removal = { suiteId: string; suiteName: string; removedAt: string };
type RemovalRow = { suite_id: string; suite_name: string; removed_at: string };

export const removalFromRow = (row: RemovalRow): Removal => ({
  suiteId: row.suite_id,
  suiteName: row.suite_name,
  removedAt: row.removed_at,
});

// null = no note, or we couldn't check (offline): either way, no notice.
export async function fetchMyRemoval(): Promise<Removal | null> {
  const { data, error } = await supabase
    .from('suite_removals')
    .select('suite_id, suite_name, removed_at')
    .maybeSingle(); // the rules only ever show me my own
  if (error) {
    if (__DEV__) console.warn('[den] fetchMyRemoval failed:', error.code, error.message);
    return null;
  }
  return data ? removalFromRow(data as RemovalRow) : null;
}

function reasonFrom<P extends string>(
  error: PostgrestError,
  status: number,
  fn: string,
  words: Record<string, P>,
): P | 'offline' | 'unknown' {
  if (status === 0) return 'offline'; // couldn't reach the server at all
  const known = words[error.message];
  if (known) return known;
  if (__DEV__) console.warn(`[den] ${fn} failed:`, error.code, error.message);
  return 'unknown';
}
