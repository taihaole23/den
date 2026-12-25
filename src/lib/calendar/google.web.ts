// The website's stand-in for google.ts: Google's sign-in tool for phones doesn't run in a browser.
// The website connects by going to Google's page (googleReturn.web.ts), and reads with a pass from
// den.'s server (googleServer.ts), so these two are never asked.

import type { ConnectResult } from './google';
import type { GoogleAnswer, GoogleGet } from './googleRead';

export async function connectGoogleCalendar(): Promise<ConnectResult> {
  return { ok: false, reason: 'notSetUp' };
}

export async function askOnPhone<T>(_email: string, _question: (get: GoogleGet) => Promise<T>): Promise<GoogleAnswer<T>> {
  return { ok: false, reason: 'notConnected' };
}
