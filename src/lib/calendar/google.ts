// Reading Google Calendar straight from Google (Android app). The phone's own calendar storage
// (device.ts) can miss events that Google Calendar shows; this skips it.
//
//   connectGoogleCalendar()          → Google's "choose an account" and "allow den.?" screens
//   askOnPhone(email, question)      → ask Google something about the account connected on this phone
//                                      (listGoogle or readGoogle, googleRead.ts)
//
// askOnPhone never shows a screen: if Google wants to ask something, it answers 'notAllowed'
// and the Calendar page offers to reconnect. sync.ts calls it one at a time, because Google's
// tool refuses to do two things at once. Google's tool also holds one account at a time; other
// accounts are connected on the website, and read with a pass from den.'s server (googleServer.ts).
//
// The access token comes from Google Play services each time and lives about an hour. It goes to
// Google and nowhere else: never save it, log it, or send it to den.'s server.
//
// google.web.ts stands in for this file on the website.

import { GoogleSignin, isErrorWithCode, isSuccessResponse } from '@react-native-google-signin/google-signin';

import { configureGoogle, readGoogleError } from '../googleSignIn';
import { GOOGLE_SCOPES as SCOPES, GoogleReadError, googleGet, type GoogleAnswer, type GoogleGet } from './googleRead';

export type ConnectResult =
  | { ok: true; email: string }
  | { ok: false; reason: ReturnType<typeof readGoogleError> | 'notAllowed' };

export async function connectGoogleCalendar(): Promise<ConnectResult> {
  if (!configureGoogle(SCOPES)) return { ok: false, reason: 'notSetUp' };
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Let go of the last account first, or Google picks it again without asking. (Your calendar
    // may be on another account than the one you use for den. Your den. sign-in isn't touched.)
    await GoogleSignin.signOut().catch(() => {});
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return { ok: false, reason: 'cancelled' };
    // Google lets people untick permissions on its screen.
    const { scopes, user } = response.data;
    if (!SCOPES.every((s) => scopes.includes(s))) return { ok: false, reason: 'notAllowed' };
    return { ok: true, email: user.email.toLowerCase() }; // how den. keeps it everywhere
  } catch (error) {
    return { ok: false, reason: readGoogleError(error) };
  }
}

export async function askOnPhone<T>(email: string, question: (get: GoogleGet) => Promise<T>): Promise<GoogleAnswer<T>> {
  try {
    if (!configureGoogle(SCOPES)) return { ok: false, reason: 'unknown' };
    // Still the same account, and still allowed? (Checked without showing anything.)
    const who = await GoogleSignin.signInSilently();
    if (who.type !== 'success' || who.data.user.email.toLowerCase() !== email || !SCOPES.every((s) => who.data.scopes.includes(s))) {
      return { ok: false, reason: 'notAllowed' };
    }
    const { accessToken } = await GoogleSignin.getTokens();
    try {
      return { ok: true, data: await question(googleGet(accessToken)) };
    } catch (error) {
      if (!(error instanceof GoogleReadError) || error.problem !== 'notAllowed') throw error;
      // The phone may have kept an old token: drop it and try once with a new one.
      await GoogleSignin.clearCachedAccessToken(accessToken);
      return { ok: true, data: await question(googleGet((await GoogleSignin.getTokens()).accessToken)) };
    }
  } catch (error) {
    if (error instanceof GoogleReadError) return { ok: false, reason: error.problem };
    if (readGoogleError(error) === 'offline') return { ok: false, reason: 'offline' };
    if (__DEV__) console.warn('[den] Google Calendar failed:', isErrorWithCode(error) ? error.code : 'unknown');
    return { ok: false, reason: 'unknown' };
  }
}
