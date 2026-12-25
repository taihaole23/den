// Connecting Google Calendar in a browser: the page goes to Google's "Allow" page and comes back.
//
//   1. leaveForGoogle: makes two secrets, keeps them in this tab, and opens Google.
//        state    → comes back in the address. Doesn't match? Then this browser didn't ask for it.
//        verifier → never leaves this browser until the end. Google only gave us its hash, so a code
//                   someone copied out of the address is useless without it (PKCE).
//   2. Google sends you back to /calendar?code=…&state=…
//   3. This file reads that as den. starts, BEFORE anything else looks at the address, and wipes it.
//      supabase-js watches the address too: it would take ?code= or ?error= for its own sign-in.
//      That's why src/lib/supabase.ts imports this file.
//   4. The Calendar page asks for it once (takeGoogleReturn), and den.'s server finishes (googleServer.ts).
//
// The address to come back to must be on two lists: Google Cloud's "Authorized redirect URIs" and
// REDIRECTS in supabase/functions/google-calendar/request.ts.

import { GOOGLE_SCOPES } from './googleRead';
import type { GoogleReturn } from './googleReturn';

const PENDING_KEY = 'den.googleCalendarPending';
const CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

type Pending = { state: string; verifier: string; redirect: string; userId: string };

let waiting = readAddress();

// What Google said, once. null = we didn't just come back from Google.
export function takeGoogleReturn(userId: string): GoogleReturn | null {
  const back = waiting;
  waiting = null;
  if (!back) return null;
  if (!back.ok) return back;
  // Someone else signed in to den. in the meantime? Then it isn't theirs to connect.
  return back.userId === userId ? { ok: true, swap: back.swap } : { ok: false, reason: 'unknown' };
}

// email = the account to connect again (Google picks it for you). false = couldn't leave.
export async function leaveForGoogle(userId: string, email?: string): Promise<boolean> {
  if (!CLIENT_ID) return false;
  try {
    const pending: Pending = {
      state: random(),
      verifier: random(),
      redirect: window.location.origin + window.location.pathname.replace(/\/$/, ''),
      userId,
    };
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier));
    const params = new URLSearchParams({
      client_id: CLIENT_ID,
      redirect_uri: pending.redirect,
      response_type: 'code',
      scope: ['openid', 'email', ...GOOGLE_SCOPES].join(' '), // email = whose calendars these are
      access_type: 'offline', // a lasting permission, for den.'s server…
      prompt: email ? 'consent' : 'consent select_account', // …which Google only gives when it asks you
      state: pending.state,
      code_challenge: base64url(new Uint8Array(hash)),
      code_challenge_method: 'S256',
      ...(email ? { login_hint: email } : {}),
    });
    window.sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending)); // this tab only
    window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
    return true;
  } catch {
    return false; // storage blocked, or an address without https
  }
}

function readAddress(): (Extract<GoogleReturn, { ok: true }> & { userId: string }) | Extract<GoogleReturn, { ok: false }> | null {
  if (typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  const state = url.searchParams.get('state');
  if (!state || !/\/calendar\/?$/.test(url.pathname)) return null;
  window.history.replaceState(window.history.state, '', url.pathname);

  const pending = takePending();
  if (!pending || pending.state !== state) return { ok: false, reason: 'unknown' };
  const code = url.searchParams.get('code');
  if (code) return { ok: true, userId: pending.userId, swap: { code, verifier: pending.verifier, redirect: pending.redirect } };
  return { ok: false, reason: url.searchParams.get('error') === 'access_denied' ? 'cancelled' : 'unknown' };
}

function takePending(): Pending | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_KEY);
    window.sessionStorage.removeItem(PENDING_KEY);
    return raw ? (JSON.parse(raw) as Pending) : null;
  } catch {
    return null;
  }
}

const random = () => base64url(crypto.getRandomValues(new Uint8Array(32))); // 43 characters

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
