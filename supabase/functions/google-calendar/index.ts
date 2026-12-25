// =====================================================================
// den. — supabase/functions/google-calendar/index.ts   (Google Calendar on the website, step 2, 2026-12-25)
//
// A browser's permission to read Google Calendar lasts about an hour. So this function keeps the
// long-lasting one (locked) and hands the browser a short pass each time. The browser then asks
// Google itself: this function never sees a calendar or an event.
//
// What it does, in order:
//   1. Who's asking? Two locks, like calendar-link: Supabase's gateway refuses a request without
//      a valid sign-in token (JWT verification ON), then admin.auth.getUser(token) checks it
//      again and gives us the caller's id. Nothing in the request can change whose calendar it is.
//   2. What do they want? connect, access or disconnect, with exactly the expected fields
//      (request.ts). Anything else → 400.
//   3. Asks Google (google.ts), and locks or unlocks the lasting permission (seal.ts).
//   4. The database keeps one per Google account (0032 + 0033), through three server-only functions.
//
// Something Google or the person said no to is a normal answer: status 200, { ok: false, reason }.
//
// LOGS HOLD CODES ONLY: never a token, a code from Google, an email or an error's message.
//
// Needs 0032 and 0033, and three secrets (Edge Functions → Secrets):
//   GOOGLE_WEB_CLIENT_ID      the Web client's ID (the same as EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID)
//   GOOGLE_WEB_CLIENT_SECRET  its secret, from Google Cloud
//   GOOGLE_CALENDAR_KEY       32 random bytes as base64; a different one for each project
//
// Deploy (from the project folder; JWT verification stays ON, the default):
//   npx supabase@3.5.0 functions deploy google-calendar --use-api --remote=<project ref>
// (Bundles this folder.) Tests: node supabase/tests/google_calendar_check.mjs
// =====================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import { makeGoogle } from './google.ts';
import { answer, parseRequest, type Server } from './request.ts';
import { readKey, seal, unseal } from './seal.ts';

// The website calls this from another address (CORS), like calendar-link.
function corsHeaders(req: Request): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers':
      req.headers.get('Access-Control-Request-Headers') ?? 'authorization, apikey, content-type, x-client-info',
    Vary: 'Access-Control-Request-Headers',
  };
}

function reply(req: Request, status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    // no-store: an answer can hold a pass, so nothing on the way may keep a copy.
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

// The secret key, from Supabase's own default secrets (same as poke).
function secretKey(): string | null {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys) {
    try {
      const parsed = JSON.parse(keys) as Record<string, string>;
      if (parsed.default) return parsed.default;
    } catch {
      // not JSON: fall through to the legacy key
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? null;
}

// An error that's safe to log: only a code.
class DatabaseError extends Error {}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== 'POST') return reply(req, 405, { error: 'use_post' });
  try {
    return await googleCalendar(req);
  } catch (e) {
    console.error('google-calendar failed:', e instanceof DatabaseError ? e.message : e instanceof Error ? e.name : 'unknown');
    return reply(req, 500, { error: 'unexpected' });
  }
});

async function googleCalendar(req: Request): Promise<Response> {
  const url = Deno.env.get('SUPABASE_URL');
  const key = secretKey();
  const clientId = Deno.env.get('GOOGLE_WEB_CLIENT_ID')?.trim();
  const clientSecret = Deno.env.get('GOOGLE_WEB_CLIENT_SECRET')?.trim();
  const lockKey = await readKey(Deno.env.get('GOOGLE_CALENDAR_KEY'));
  if (!url || !key || !clientId || !clientSecret || !lockKey) {
    const missing = Object.entries({ url, key, GOOGLE_WEB_CLIENT_ID: clientId, GOOGLE_WEB_CLIENT_SECRET: clientSecret, GOOGLE_CALENDAR_KEY: lockKey })
      .filter(([, value]) => !value)
      .map(([name]) => name);
    console.error('missing or unusable:', missing.join(', ')); // names, never values
    return reply(req, 500, { error: 'server_setup' });
  }

  // 1. Who's asking?
  const token = req.headers.get('Authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return reply(req, 401, { error: 'not_signed_in' });
  const admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: who, error: whoError } = await admin.auth.getUser(token);
  if (whoError || !who.user) return reply(req, 401, { error: 'not_signed_in' });
  const owner = who.user.id;

  // 2. What do they want?
  const request = parseRequest(await req.json().catch(() => null));
  if (!request) return reply(req, 400, { error: 'bad_request' });

  // 3 + 4. Do it. The database functions get the caller's own id, never one from the request.
  const call = async (name: string, args: Record<string, unknown>) => {
    const { data, error } = await admin.rpc(name, args);
    if (error) throw new DatabaseError(`${name} ${error.code ?? 'no code'}`);
    return data;
  };
  const server: Server = {
    ...makeGoogle({ fetch, clientId, clientSecret, log: (code) => console.error('google:', code) }),
    seal: (text) => seal(lockKey, owner, text),
    unseal: (sealed) => unseal(lockKey, owner, sealed),
    save: (email, sealed) => call('save_google_access', { owner, new_email: email, new_sealed: sealed }),
    load: async (email) => (await call('google_access', { owner, for_email: email }))?.[0]?.sealed ?? null,
    forget: async (email) =>
      ((await call('forget_google_access', { owner, for_email: email })) ?? []).map((row: { sealed: string }) => row.sealed),
  };
  const result = await answer(request, server);

  console.log('google-calendar', JSON.stringify({
    action: request.action,
    result: result.ok ? 'ok' : result.reason,
    ...('revoked' in result ? { revoked: result.revoked } : {}),
  }));
  return reply(req, 200, result);
}
