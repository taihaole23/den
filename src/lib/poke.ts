// Poking a roommate (2026-12-18).
//
// The app only says WHO to poke. Our `poke` Edge Function (supabase/functions/poke/index.ts)
// works out who's poking from my sign-in token (supabase.functions.invoke sends it by itself),
// checks we're in the same suite, and sends it: loud, or silent if they're asleep or in quiet
// hours. It answers "ok" even when they muted me or have no phone saved, on purpose.

import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';

import { supabase } from './supabase';

export type PokeProblem = 'offline' | 'signedOut' | 'unknown';
export type PokeResult = { ok: true } | { ok: false; reason: PokeProblem };

export async function pokeRoommate(id: string): Promise<PokeResult> {
  const { error } = await supabase.functions.invoke('poke', { method: 'POST', body: { to: id } });
  if (!error) return { ok: true };
  if (error instanceof FunctionsFetchError) return { ok: false, reason: 'offline' };
  if (error instanceof FunctionsHttpError && error.context?.status === 401) {
    return { ok: false, reason: 'signedOut' };
  }
  if (__DEV__) console.warn('[den] poke failed:', error.message);
  return { ok: false, reason: 'unknown' };
}
