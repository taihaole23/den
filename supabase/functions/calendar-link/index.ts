// =====================================================================
// den. — supabase/functions/calendar-link/index.ts   (Calendar by link, step 3, 2026-12-22)
//
// iPhone roommates paste a calendar link on the website. A web page can't open other sites'
// files, so this function does it for them and answers with the events. It never saves events:
// the app compares them with what's saved and does that itself, as the signed-in person.
//
// What it does, in order:
//   1. Who's asking? Two locks, like poke: Supabase's gateway refuses a request without a
//      valid sign-in token (JWT verification ON), then admin.auth.getUser(token) checks it
//      again and gives us the caller's id. Nothing in the request can change whose links these are.
//   2. What do they want? check, add or read, with exactly the expected fields (request.ts).
//      Anything else → 400.
//   3. Opens the link carefully (safeOpen.ts) and reads the calendar (readCalendar.ts).
//   4. add / read: the database keeps the links (0028), through its two server-only functions.
//
// Something wrong with the link itself is a normal answer: status 200, { ok: false, reason }.
//
// Links are treated like passwords. LOGS HOLD COUNTS AND CODES ONLY: never an error's message,
// because fetch puts the link in it, and ical.js puts lines of the calendar in it.
//
// Deploy (from the project folder; JWT verification stays ON, the default):
//   npx supabase@3.5.0 functions deploy calendar-link --use-api --remote=<project ref>
// (Bundles this folder.) Needs 0028 first. Tests: node supabase/tests/calendar_link_check.mjs
// =====================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import ICAL from 'npm:ical.js@2.2.1'; // the same version as package.json, which the tests use
import { readCalendar } from './readCalendar.ts';
import { answer, parseRequest, type Server } from './request.ts';
import { openLink } from './safeOpen.ts';

// The browser version of den. calls this from another address (CORS), like poke.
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
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json' },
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

// A site's addresses, old style (A) and new style (AAAA). Having only one kind is normal and
// answers NotFound for the other. Any other trouble is an error, so the link isn't opened.
async function lookup(host: string): Promise<string[]> {
  const find = (type: 'A' | 'AAAA') =>
    Deno.resolveDns(host, type).catch((e: unknown) => {
      if (e instanceof Deno.errors.NotFound) return [] as string[];
      console.error('address lookup failed:', type, e instanceof Error ? e.name : 'unknown');
      throw e;
    });
  return (await Promise.all([find('A'), find('AAAA')])).flat();
}

// An error that's safe to log: only a code.
class DatabaseError extends Error {}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== 'POST') return reply(req, 405, { error: 'use_post' });
  try {
    return await calendarLink(req);
  } catch (e) {
    console.error('calendar-link failed:', e instanceof DatabaseError ? e.message : e instanceof Error ? e.name : 'unknown');
    return reply(req, 500, { error: 'unexpected' });
  }
});

async function calendarLink(req: Request): Promise<Response> {
  const url = Deno.env.get('SUPABASE_URL');
  const key = secretKey();
  if (!url || !key) {
    console.error('missing SUPABASE_URL or secret key');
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
  const request = parseRequest(await req.json().catch(() => null), new Date());
  if (!request) return reply(req, 400, { error: 'bad_request' });

  // 3 + 4. Do it. The database functions get the caller's own id, never one from the request.
  const server: Server = {
    open: (link) => openLink(link, { fetch, lookup }),
    readFile: (text, options) => readCalendar(ICAL, text, options),
    addLink: async (row) => {
      const { data, error } = await admin.rpc('add_calendar_link', {
        owner, new_key: row.key, new_name: row.name, new_color: row.color, new_url: row.url,
      });
      if (error) throw new DatabaseError(`add_calendar_link ${error.code ?? 'no code'}`);
      return data;
    },
    savedLinks: async () => {
      const { data, error } = await admin.rpc('calendar_links_to_read', { owner });
      if (error) throw new DatabaseError(`calendar_links_to_read ${error.code ?? 'no code'}`);
      return data ?? [];
    },
    newId: () => crypto.randomUUID(),
  };
  const result = await answer(request, server);

  const calendars = 'calendars' in result ? result.calendars : [];
  console.log('calendar-link', JSON.stringify({
    action: request.action,
    result: result.ok ? 'ok' : result.reason,
    ...(request.action === 'read'
      ? { links: calendars.length, stopped: calendars.filter((c) => c.status === 'stopped').length, retry: calendars.filter((c) => c.status === 'retry').length }
      : {}),
  }));
  return reply(req, 200, result);
}
