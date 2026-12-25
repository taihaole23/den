// The website's stand-in for google.ts: Google's sign-in tool for phones doesn't run in a
// browser. (On the website, calendars are added by pasting a link: links.ts.)

import type { ConnectResult, GoogleAnswer } from './google';
import type { GoogleCalendar } from './googleRead';
import type { GoogleListed } from './merge';

export async function connectGoogleCalendar(): Promise<ConnectResult> {
  return { ok: false, reason: 'notSetUp' };
}

export async function listGoogleCalendars(_email: string): Promise<GoogleAnswer<GoogleListed[]>> {
  return { ok: false, reason: 'unknown' };
}

export async function readGoogleEvents(
  _email: string,
  _keys: string[],
  _from: Date,
  _to: Date
): Promise<GoogleAnswer<GoogleCalendar[]>> {
  return { ok: false, reason: 'unknown' };
}
