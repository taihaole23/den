// Deleting your own account (Profile phase 2).
//
// The app can't delete a login itself: that needs the project's secret key, which must
// never be in the app. So it asks our `delete-account` Edge Function to do it
// (supabase/functions/delete-account/index.ts). supabase.functions.invoke sends my
// sign-in token along by itself, and the function deletes whoever that token belongs to:
// my photos first, then my login, and the database cascades the rest.
//
// Then we sign out on this phone. That fires SIGNED_OUT, which wipes den.'s saved data
// on this device (src/state/Session.tsx), and the app goes back to Welcome by itself.

import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';

import { supabase } from './supabase';

export type DeleteProblem = 'offline' | 'signedOut' | 'unknown';
export type DeleteResult = { ok: true } | { ok: false; reason: DeleteProblem };

export async function deleteMyAccount(): Promise<DeleteResult> {
  const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });

  if (error) {
    if (error instanceof FunctionsFetchError) return { ok: false, reason: 'offline' };
    if (error instanceof FunctionsHttpError && error.context?.status === 401) {
      return { ok: false, reason: 'signedOut' };
    }
    if (__DEV__) console.warn('[den] delete account failed:', error.message);
    return { ok: false, reason: 'unknown' };
  }

  // The account is gone. Signing out only clears this phone's copy of the session now;
  // if the server says "no such session" (it's gone too), supabase-js still clears it.
  await supabase.auth.signOut({ scope: 'local' });
  return { ok: true };
}
