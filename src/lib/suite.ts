// My suite in Supabase (the `suites` table).
//
//   fetchMySuite()            → the suite I'm in, or null if I'm not in one yet
//   readCachedSuite(userId)   → the copy kept on this device, so the app knows where
//                               to go the instant it opens
//
// No filter needed: the database's security rules (supabase/migrations/0001_init.sql)
// only ever show me the ONE suite I belong to, so "give me suites" means "give me mine".

import { supabase } from './supabase';
import { readCache, writeCache } from './deviceCache';

export type MySuite = { id: string; name: string; code: string };

export type SuiteProblem = 'signedOut' | 'offline' | 'unknown';
export type SuiteFetchResult = { ok: true; suite: MySuite | null } | { ok: false; reason: SuiteProblem };

const CACHE_KEY = 'den.mySuite';

export const readCachedSuite = (userId: string) => readCache<MySuite>(CACHE_KEY, userId);

export async function fetchMySuite(): Promise<SuiteFetchResult> {
  const { data: auth } = await supabase.auth.getSession(); // read from the device, no network
  const userId = auth.session?.user.id;
  if (!userId) return { ok: false, reason: 'signedOut' };

  const { data, error, status } = await supabase
    .from('suites')
    .select('id, name, code')
    .maybeSingle(); // "one row or none", instead of an error when there's none

  if (error) {
    // supabase-js reports "couldn't reach the server at all" as status 0.
    if (status === 0) return { ok: false, reason: 'offline' };
    if (__DEV__) console.warn('[den] fetchMySuite failed:', error.code, error.message);
    return { ok: false, reason: 'unknown' };
  }
  await writeCache(CACHE_KEY, userId, data);
  return { ok: true, suite: data };
}
