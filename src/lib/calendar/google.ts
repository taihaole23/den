// Reading Google Calendar straight from Google (Android app). The phone's own calendar storage
// (device.ts) can miss events that Google Calendar shows; this skips it.
//
//   connectGoogleCalendar()          → Google's "choose an account" and "allow den.?" screens
//   listGoogleCalendars(email)       → that account's calendars
//   readGoogleEvents(email, keys, …) → the events of these calendars (googleRead.ts)
//
// The last two never show a screen: if Google wants to ask something, they answer 'notAllowed'
// and the Calendar page offers to reconnect. sync.ts calls them one at a time, because Google's
// tool refuses to do two things at once.
//
// Read only: den. asks for two "readonly" permissions, so it can't change anything.
// The access token comes from Google Play services each time and lives about an hour. It goes to
// Google and nowhere else: never save it, log it, or send it to den.'s server.
//
// google.web.ts stands in for this file on the website.

import { GoogleSignin, isErrorWithCode, isSuccessResponse } from '@react-native-google-signin/google-signin';

import { configureGoogle, readGoogleError } from '../googleSignIn';
import { GoogleReadError, listGoogle, problemFrom, readGoogle, type GoogleCalendar, type GoogleGet, type GoogleProblem } from './googleRead';
import type { GoogleListed } from './merge';

const SCOPES = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly', // which calendars there are
  'https://www.googleapis.com/auth/calendar.events.readonly', // their events
];

export type ConnectResult =
  | { ok: true; email: string }
  | { ok: false; reason: ReturnType<typeof readGoogleError> | 'notAllowed' };
export type GoogleAnswer<T> = { ok: true; data: T } | { ok: false; reason: GoogleProblem };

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
    return { ok: true, email: user.email };
  } catch (error) {
    return { ok: false, reason: readGoogleError(error) };
  }
}

export const listGoogleCalendars = (email: string): Promise<GoogleAnswer<GoogleListed[]>> => ask(email, listGoogle);

export const readGoogleEvents = (
  email: string,
  keys: string[],
  from: Date,
  to: Date
): Promise<GoogleAnswer<GoogleCalendar[]>> => ask(email, (get) => readGoogle(get, from, to, keys));

async function ask<T>(email: string, question: (get: GoogleGet) => Promise<T>): Promise<GoogleAnswer<T>> {
  try {
    if (!configureGoogle(SCOPES)) return { ok: false, reason: 'unknown' };
    // Still the same account, and still allowed? (Checked without showing anything.)
    const who = await GoogleSignin.signInSilently();
    if (who.type !== 'success' || who.data.user.email !== email || !SCOPES.every((s) => who.data.scopes.includes(s))) {
      return { ok: false, reason: 'notAllowed' };
    }
    let { accessToken } = await GoogleSignin.getTokens();
    const get: GoogleGet = async (url) => {
      // no-cache: always a fresh answer, never one Android kept from last time. (Not fetch's own
      // `cache` option: React Native adds a made-up parameter to the address for it.)
      const headers = { Authorization: `Bearer ${accessToken}`, 'Cache-Control': 'no-cache' };
      const res = await fetch(url, { headers }).catch(() => {
        throw new GoogleReadError('offline');
      });
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok) throw new GoogleReadError(problemFrom(res.status, body));
      return body;
    };
    try {
      return { ok: true, data: await question(get) };
    } catch (error) {
      if (!(error instanceof GoogleReadError) || error.problem !== 'notAllowed') throw error;
      // The phone may have kept an old token: drop it and try once with a new one.
      await GoogleSignin.clearCachedAccessToken(accessToken);
      ({ accessToken } = await GoogleSignin.getTokens());
      return { ok: true, data: await question(get) };
    }
  } catch (error) {
    if (error instanceof GoogleReadError) return { ok: false, reason: error.problem };
    if (readGoogleError(error) === 'offline') return { ok: false, reason: 'offline' };
    if (__DEV__) console.warn('[den] Google Calendar failed:', isErrorWithCode(error) ? error.code : 'unknown');
    return { ok: false, reason: 'unknown' };
  }
}
