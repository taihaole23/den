// Google sign-in in a BROWSER. (Phones use googleSignIn.ts; the bundler picks.)
// Screens don't import this file: they call signInWithGoogle() in auth.ts.
//
// The phone library doesn't run on the web (its web part is paid), so here we use Supabase's
// own redirect sign-in:
//
//   1. startGoogleSignIn: the page goes to Google (via Supabase), with a note in this tab's
//      sessionStorage saying "a Google sign-in is under way".
//   2. Google sends you to Supabase, which sends you BACK to the page you started on, with a
//      one-time `?code=` in the address (the PKCE flow, see src/lib/supabase.ts).
//   3. When the page loads, supabase-js swaps that code for a session by itself
//      (detectSessionInUrl, web only) and wipes it from the address bar.
//   4. finishGoogleRedirect (called by Welcome) sees the note and reports how it went, so
//      Welcome can move you on, or stay put if you backed out.
//
// Where it may come back to is limited by Supabase's "Redirect URLs" list (Authentication →
// URL Configuration). A page that isn't on it gets sent to the Site URL instead.

import { isAuthRetryableFetchError } from '@supabase/supabase-js';

import type { GoogleResult } from './auth';
import { supabase } from './supabase';

const PENDING_KEY = 'den.googlePending';

export async function startGoogleSignIn(): Promise<GoogleResult> {
  const here = window.location.origin + window.location.pathname; // the page you started on
  remember(true);
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: here,
      // Always show "choose an account", so signing out of den. and back in can pick a
      // different Gmail. (On a phone, signOutOfGoogle does this job.)
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error) {
    remember(false);
    if (__DEV__) console.warn('[den] Google redirect failed to start:', error.message);
    return { ok: false, reason: 'unknown' };
  }
  return { ok: true, via: 'redirect' }; // the browser is already on its way to Google
}

// Back from Google? Returns null if no Google sign-in was under way in this tab.
export async function finishGoogleRedirect(): Promise<GoogleResult | null> {
  if (!recall()) return null;
  remember(false);

  // supabase-js has already tried the code swap when it started; this waits for it and
  // hands back its error, if any. (A second call just returns the first one's result.)
  const { error } = await supabase.auth.initialize();
  const urlError = readUrlError();

  if (error || urlError) {
    // "access_denied" = you pressed Cancel / back on Google's page. Not an error.
    if (urlError === 'access_denied') return { ok: false, reason: 'cancelled' };
    if (error && isAuthRetryableFetchError(error)) return { ok: false, reason: 'offline' };
    if (__DEV__) console.warn('[den] Google redirect came back with:', urlError ?? error?.message);
    return { ok: false, reason: 'unknown' };
  }

  const { data } = await supabase.auth.getSession();
  // No session and no error = you came back with the browser's back button. Also not an error.
  if (!data.session) return { ok: false, reason: 'cancelled' };
  return { ok: true, via: 'here', firstName: null }; // the name comes from the account (auth.ts)
}

// Nothing to do on the web: Supabase's sign-out clears the session, and `prompt:
// 'select_account'` above makes Google ask which account next time.
export async function signOutOfGoogle() {}

// Supabase puts a failed sign-in's reason in the address (`?error=…&error_description=…`,
// or after `#` on older flows). Welcome tidies the address bar afterwards, through the router:
// expo-router keeps the address in step with its own state, so changing it behind the
// router's back here doesn't stick.
function readUrlError(): string | null {
  const url = new URL(window.location.href);
  return url.searchParams.get('error') ?? new URLSearchParams(url.hash.replace(/^#/, '')).get('error');
}

// sessionStorage = this tab only, gone when the tab closes. Wrapped because some private
// browsing modes refuse storage; then we just can't tell "came back" from "opened fresh".
function remember(pending: boolean) {
  try {
    if (pending) window.sessionStorage.setItem(PENDING_KEY, '1');
    else window.sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // storage blocked: harmless
  }
}

function recall(): boolean {
  try {
    return window.sessionStorage.getItem(PENDING_KEY) === '1';
  } catch {
    return false;
  }
}
