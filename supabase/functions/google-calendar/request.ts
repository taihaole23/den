// =====================================================================
// den. — supabase/functions/google-calendar/request.ts
//
// What the website may ask, and what it gets back. Kept apart from the server code (index.ts), so
// supabase/tests/google_calendar_check.mjs can test it in Node with a pretend Google and database.
//   connect     swap Google's one-time code for the lasting permission, save it locked, and
//               answer with a first pass
//   access      a new pass for one of MY connected accounts
//   disconnect  forget my permission for one account (or all: email null), then ask Google to cancel it
// Who's asking? Never in the request: that only comes from the caller's login (index.ts).
// The lasting permission never goes into an answer, not even to the person it belongs to.
// =====================================================================

import type { Exchanged, Pass, Refreshed, Swap } from './google.ts';

export type GoogleRequest = ({ action: 'connect' } & Swap) | { action: 'access'; email: string } | { action: 'disconnect'; email: string | null };

const FIELDS: Record<string, string[]> = {
  connect: ['action', 'code', 'verifier', 'redirect'],
  access: ['action', 'email'],
  disconnect: ['action', 'email'],
};

// Where Google may send people back to. The same two are listed in Google Cloud (Authorized
// redirect URIs of the Web client); Google refuses any other as well.
const REDIRECTS = ['https://den.ericzhong.ca/app/calendar', 'http://localhost:8081/calendar'];

// The website's request, or null when anything about it is off.
export function parseRequest(body: unknown): GoogleRequest | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const { action, code, verifier, redirect, email } = body as Record<string, unknown>;
  const fields = typeof action === 'string' && Object.hasOwn(FIELDS, action) ? FIELDS[action] : null;
  if (!fields || !Object.keys(body).every((key) => fields.includes(key))) return null;
  if (action === 'disconnect' && email === null) return { action, email }; // all of them, said on purpose
  if (action === 'access' || action === 'disconnect') {
    return typeof email === 'string' && email.length >= 3 && email.length <= 320 ? { action, email } : null;
  }

  if (typeof code !== 'string' || code.length < 1 || code.length > 2000) return null;
  // PKCE: the proof that this is the browser that started connecting. Its shape is a web standard.
  if (typeof verifier !== 'string' || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return null;
  if (typeof redirect !== 'string' || !REDIRECTS.includes(redirect)) return null;
  return { action: 'connect', code, verifier, redirect };
}

// ---------------------------------------------------------------------
//   notAllowed   → connect again: a permission was unticked, taken back, or can't be unlocked
//   expired      → Google's one-time code was too old or already used: start connecting again
//   full         → too many accounts already (0033)
//   notConnected → nothing saved for that account · noSuite → join a suite first · retry → try again later
type FailReason = 'notAllowed' | 'expired' | 'notConnected' | 'noSuite' | 'full' | 'retry';
export type Answer =
  | ({ ok: true; email: string } & Pass)
  | { ok: true; revoked: boolean } // false = den. forgot, but Google couldn't be told
  | { ok: false; reason: FailReason };

// Everything outside this file, already tied to the person who's asking.
export type Server = {
  exchange: (swap: Swap) => Promise<Exchanged>;
  refresh: (refreshToken: string) => Promise<Refreshed>;
  revoke: (refreshToken: string) => Promise<boolean>;
  seal: (text: string) => Promise<string>;
  unseal: (sealed: string) => Promise<string | null>;
  save: (email: string, sealed: string) => Promise<'ok' | 'no_suite' | 'full'>;
  load: (email: string) => Promise<string | null>;
  forget: (email: string | null) => Promise<string[]>; // what was saved for them
};

export async function answer(request: GoogleRequest, server: Server): Promise<Answer> {
  if (request.action === 'connect') {
    const { code, verifier, redirect } = request;
    const got = await server.exchange({ code, verifier, redirect });
    if (!got.ok) return got;
    // A permission that isn't kept (no suite, too many) or gets replaced is only dropped, not cancelled at
    // Google: that would cancel the new one and the Android app's too.
    const saved = await server.save(got.email, await server.seal(got.refreshToken));
    if (saved !== 'ok') return { ok: false, reason: saved === 'full' ? 'full' : 'noSuite' };
    return { ok: true, email: got.email, accessToken: got.accessToken, expiresIn: got.expiresIn };
  }

  if (request.action === 'access') {
    const sealed = await server.load(request.email);
    if (!sealed) return { ok: false, reason: 'notConnected' };
    const refreshToken = await server.unseal(sealed);
    if (!refreshToken) return { ok: false, reason: 'notAllowed' };
    const pass = await server.refresh(refreshToken);
    return pass.ok ? { ok: true, email: request.email, accessToken: pass.accessToken, expiresIn: pass.expiresIn } : pass;
  }

  // Forget first: whatever happens at Google, den. can't use it any more.
  const revoked = await Promise.all(
    (await server.forget(request.email)).map(async (sealed) => {
      const refreshToken = await server.unseal(sealed);
      return refreshToken ? await server.revoke(refreshToken) : false;
    }),
  );
  return { ok: true, revoked: revoked.every(Boolean) };
}
