// Google sign-in on a PHONE. (The browser uses googleSignIn.web.ts instead; the bundler picks.)
// Screens don't import this file: they call signInWithGoogle() in auth.ts.
//
//   1. Android's own "choose an account" sheet (the free "Original" API of
//      @react-native-google-signin/google-signin) gives us a Google ID token: a short-lived,
//      Google-signed note saying "this is so-and-so@gmail.com, and it's meant for den.".
//   2. supabase.auth.signInWithIdToken checks Google's signature and that the note is meant
//      for OUR web client ID, then signs us in (making the account the first time).
//
// The client ID used here is the *Web* one, on purpose: Google writes it into the token, and
// it's the ID Supabase is told to accept. The Android client ID never appears in code; it only
// tells Google "an app with this package name and signing key may ask". It isn't a secret
// either, so it lives in .env.local / EAS like the Supabase URL.
//
// Nonce: the free library can't send one on Android (only the paid "Universal" one can), so the
// token has none, and we don't send one. Supabase's rule is "both or neither", so this passes
// with its nonce check still ON. See "Google sign-in" in docs/TECH-NOTES.md for what that means.

import {
  GoogleSignin,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { isAuthApiError, isAuthRetryableFetchError } from '@supabase/supabase-js';

import type { GoogleResult } from './auth';
import { supabase } from './supabase';

const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

// Google Play services' own numbers for two errors the library passes straight through.
const NETWORK_ERROR = '7';
const DEVELOPER_ERROR = '10'; // Google Cloud doesn't know this app (package name / SHA-1 / client ID)

// Google's tool has one setup for the whole app, so it's set again whenever what we ask for changes:
// signing in asks for nothing extra (just email + profile); connecting a calendar
// (calendar/google.ts) adds the calendar permissions.
let configuredFor: string | null = null;
export function configureGoogle(scopes: string[] = []): boolean {
  if (!WEB_CLIENT_ID) return false;
  const wanted = scopes.join(' ');
  if (configuredFor !== wanted) {
    GoogleSignin.configure({ webClientId: WEB_CLIENT_ID, scopes });
    configuredFor = wanted;
  }
  return true;
}

export async function startGoogleSignIn(): Promise<GoogleResult> {
  if (!configureGoogle()) {
    if (__DEV__) console.warn('[den] Google sign-in: EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is missing.');
    return { ok: false, reason: 'notSetUp' };
  }

  let idToken: string | null;
  let firstName: string | null;
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    // Closing the picker isn't an error: the library answers { type: 'cancelled' }.
    if (!isSuccessResponse(response)) return { ok: false, reason: 'cancelled' };
    idToken = response.data.idToken;
    firstName = response.data.user.givenName;
  } catch (error) {
    return { ok: false, reason: readGoogleError(error) };
  }

  if (!idToken) {
    // Only happens if webClientId is wrong/missing; a correct setup always returns one.
    if (__DEV__) console.warn('[den] Google sign-in: no ID token came back.');
    await forgetGoogleAccount();
    return { ok: false, reason: 'notSetUp' };
  }

  const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: idToken });
  if (!error) return { ok: true, via: 'here', firstName: firstName?.trim() || null };

  // Supabase said no. Let go of the Google account too, so the next try shows the picker again.
  await forgetGoogleAccount();
  if (isAuthRetryableFetchError(error)) return { ok: false, reason: 'offline' };
  if (__DEV__) console.warn('[den] Google → Supabase failed:', isAuthApiError(error) ? error.code : '', error.message);
  // "Unacceptable audience" / "provider not enabled" = the Supabase dashboard isn't set up.
  if (isAuthApiError(error) && /audience|provider/i.test(error.message)) return { ok: false, reason: 'notSetUp' };
  return { ok: false, reason: 'unknown' };
}

export function readGoogleError(error: unknown): Exclude<GoogleResult, { ok: true }>['reason'] {
  if (isErrorWithCode(error)) {
    switch (error.code) {
      case statusCodes.SIGN_IN_CANCELLED:
        return 'cancelled';
      case statusCodes.IN_PROGRESS:
        return 'busy';
      case statusCodes.PLAY_SERVICES_NOT_AVAILABLE:
        return 'noPlayServices';
      case NETWORK_ERROR:
        return 'offline';
      case DEVELOPER_ERROR:
        if (__DEV__) console.warn('[den] Google DEVELOPER_ERROR: check the Android client ID\'s package name + SHA-1.');
        return 'notSetUp';
    }
    if (__DEV__) console.warn('[den] Google sign-in failed:', error.code, error.message);
  } else if (__DEV__) {
    console.warn('[den] Google sign-in failed:', error);
  }
  return 'unknown';
}

// Lets go of the Google account on this phone, so next time Google asks "which account?"
// instead of quietly picking the last one. Never throws: signing out of den. must not get
// stuck on this.
async function forgetGoogleAccount() {
  try {
    if (configureGoogle()) await GoogleSignin.signOut();
  } catch {
    // nothing signed in with Google, or Play services missing: nothing to forget
  }
}

// Called by Session.tsx whenever a den. session ends (sign out, sign out everywhere,
// account deleted, session revoked).
export const signOutOfGoogle = forgetGoogleAccount;

// Only the web comes back from a redirect. On a phone there's nothing to finish.
export async function finishGoogleRedirect(): Promise<GoogleResult | null> {
  return null;
}
