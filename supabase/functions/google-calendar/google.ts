// =====================================================================
// den. — supabase/functions/google-calendar/google.ts
//
// The three things den.'s server asks Google. It never asks for a calendar or an event: the
// browser does that itself, with the short pass.
//   exchange  the one-time code from Google's "Allow" page → the lasting permission + a first pass
//   refresh   the lasting permission → a new pass (about an hour)
//   revoke    cancel the permission. Google cancels it for the whole den-app project, so the
//             Android app loses its calendar access to that account too.
//
// "notAllowed" makes the website ask people to connect again, so it's only used when Google
// really says the permission is gone. Any other trouble is "retry".
//
// Docs: developers.google.com/identity/protocols/oauth2/web-server
// =====================================================================

// The same two read-only permissions as the Android app (src/lib/calendar/google.ts).
const SCOPES = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events.readonly',
];
const TIMEOUT = 10_000;

export type Swap = { code: string; verifier: string; redirect: string };
export type Pass = { accessToken: string; expiresIn: number };
export type Exchanged =
  | ({ ok: true; refreshToken: string; email: string } & Pass)
  | { ok: false; reason: 'notAllowed' | 'expired' | 'retry' };
export type Refreshed = ({ ok: true } & Pass) | { ok: false; reason: 'notAllowed' | 'retry' };

type Setup = {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  clientId: string;
  clientSecret: string;
  log: (code: string) => void; // gets codes only: safe to write down
};
type Json = Record<string, unknown>;

export function makeGoogle({ fetch, clientId, clientSecret, log }: Setup) {
  // status 0 = Google couldn't be reached.
  async function post(what: string, url: string, fields: Record<string, string>): Promise<{ status: number; body: Json }> {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(fields).toString(),
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT),
      });
      const parsed: unknown = await res.json().catch(() => null);
      const body = parsed && typeof parsed === 'object' ? (parsed as Json) : {};
      if (!res.ok) log(`${what} ${res.status} ${errorCode(body)}`);
      return { status: res.status, body };
    } catch {
      log(`${what} unreachable`); // never the error itself: it could hold the request
      return { status: 0, body: {} };
    }
  }

  const askForToken = (what: string, fields: Record<string, string>) =>
    post(what, 'https://oauth2.googleapis.com/token', { ...fields, client_id: clientId, client_secret: clientSecret });

  return {
    async exchange({ code, verifier, redirect }: Swap): Promise<Exchanged> {
      const { status, body } = await askForToken('exchange', {
        grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect,
      });
      if (body.error === 'invalid_grant') return { ok: false, reason: 'expired' };
      if (status !== 200) return { ok: false, reason: 'retry' };
      if (!allowsCalendar(body)) return { ok: false, reason: 'notAllowed' }; // people can untick permissions

      const pass = readPass(body);
      const email = readEmail(body.id_token, clientId);
      const refreshToken = body.refresh_token;
      if (!pass || !email || typeof refreshToken !== 'string' || !refreshToken) {
        log(`exchange incomplete: ${!pass ? 'pass' : !email ? 'email' : 'refresh_token'}`);
        return { ok: false, reason: 'retry' };
      }
      return { ok: true, refreshToken, ...pass, email };
    },

    async refresh(refreshToken: string): Promise<Refreshed> {
      const { status, body } = await askForToken('refresh', { grant_type: 'refresh_token', refresh_token: refreshToken });
      // Taken back, unused for six months, or refused by the school or company that runs the account.
      if (body.error === 'invalid_grant' || body.error === 'admin_policy_enforced') return { ok: false, reason: 'notAllowed' };
      if (status !== 200) return { ok: false, reason: 'retry' };
      if (!allowsCalendar(body)) return { ok: false, reason: 'notAllowed' };
      const pass = readPass(body);
      return pass ? { ok: true, ...pass } : { ok: false, reason: 'retry' };
    },

    // true = the permission no longer works, also when it already didn't.
    async revoke(refreshToken: string): Promise<boolean> {
      const { status, body } = await post('revoke', 'https://oauth2.googleapis.com/revoke', { token: refreshToken });
      return status === 200 || body.error === 'invalid_token';
    },
  };
}

// Google's error codes look like invalid_grant. Anything else might be free text: not for logs.
const errorCode = ({ error }: Json) => (typeof error === 'string' && /^[a-z_]{1,40}$/.test(error) ? error : 'no code');

const allowsCalendar = ({ scope }: Json) =>
  typeof scope === 'string' && SCOPES.every((s) => scope.split(' ').includes(s));

function readPass({ access_token, expires_in }: Json): Pass | null {
  if (typeof access_token !== 'string' || !access_token || typeof expires_in !== 'number') return null;
  return { accessToken: access_token, expiresIn: expires_in };
}

// Whose account: from Google's ID token. Its signature isn't checked, which Google says is fine
// here: it came straight from Google over https, in answer to our own secret.
function readEmail(idToken: unknown, clientId: string): string | null {
  try {
    const middle = String(idToken).split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
    const bytes = Uint8Array.from(atob(middle), (c) => c.charCodeAt(0));
    const { aud, email } = JSON.parse(new TextDecoder().decode(bytes)) as Json;
    return aud === clientId && typeof email === 'string' && email ? email.toLowerCase() : null;
  } catch {
    return null;
  }
}
