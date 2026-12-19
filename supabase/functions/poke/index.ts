// =====================================================================
// den. — supabase/functions/poke/index.ts   (Poke, 2026-12-18)
//
// One roommate pokes another: "Erin poked you." / "Boop." Called by the app
// (src/lib/poke.ts) when you tap Poke on a roommate's page. Sent straight away, not
// through the status-ping queue, so it feels instant.
//
// What it does, in order:
//   1. Who's asking? Two locks, like delete-account: Supabase's gateway refuses a request
//      without a valid sign-in token before this code runs (JWT verification ON), then
//      admin.auth.getUser(token) checks it again and gives us the caller's id. That id is
//      the sender. Nothing in the request can change it.
//   2. What do they want? The body must be exactly { to: "<id>" } (message.ts). Anything
//      else → 400.
//   3. May they? public.poke_targets(sender, target) (0025) answers: same suite only, not
//      yourself, and no phones if the target muted the sender. It also says whether the
//      target is quiet right now (private.is_quiet_now: asleep or quiet hours), which picks
//      the loud or the silent channel.
//   4. Sends one message per phone through _shared/expo.ts (same rescue as send-pings if a
//      bad address is mixed in), with the sender's photo if they have one (1-hour link).
//   5. Forgets phones Expo says are gone (forget_dead_push_tokens, 0019).
//
// The answer is { ok: true } whether it was sent, the target muted you, or they have no
// phone saved: the sender can't tell which. Refused (not your suite / yourself) → 403/400.
//
// No cooldown, on purpose (owner's decision 2026-12-18). Mute is the stop.
// Logs: counts and codes only. Never a token, a name or an id.
//
// Deploy (from the project folder; JWT verification stays ON, the default):
//   npx supabase@3.5.0 functions deploy poke --use-api --remote=<project ref>
// (Bundles this folder, index.ts + copy.ts + message.ts, and ../_shared/expo.ts.)
// Needs 0025 first.
// =====================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import { makeExpoPost, photoLink, sendPing } from '../_shared/expo.ts';
import { pickBody } from './copy.ts';
import { buildPokeMessages, parsePokeRequest } from './message.ts';

// The browser version of den. calls this from another address (CORS), like delete-account.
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

// The secret key, from Supabase's own default secrets (same as delete-account).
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

type Target = {
  refusal: 'self' | 'not_same_suite' | null;
  sender_name: string | null;
  sender_avatar: string | null;
  quiet: boolean;
  tokens: string[] | null;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== 'POST') return reply(req, 405, { error: 'use_post' });
  try {
    return await poke(req);
  } catch (e) {
    console.error('poke failed:', e instanceof Error ? e.message : 'unknown');
    return reply(req, 500, { error: 'unexpected' });
  }
});

async function poke(req: Request): Promise<Response> {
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
  const senderId = who.user.id;

  // 2. What do they want? (Only "to".)
  const request = parsePokeRequest(await req.json().catch(() => null));
  if (!request) return reply(req, 400, { error: 'bad_request' });

  // 3. May they, and how loud?
  const { data, error } = await admin.rpc('poke_targets', { sender: senderId, target: request.to });
  if (error) {
    console.error('poke_targets failed:', error.code ?? 'no code');
    return reply(req, 500, { error: 'unexpected' });
  }
  const target = ((data ?? []) as Target[])[0];
  if (!target) return reply(req, 500, { error: 'unexpected' });
  if (target.refusal === 'self') return reply(req, 400, { error: 'self' });
  if (target.refusal) return reply(req, 403, { error: 'not_in_your_suite' });

  const tokens = target.tokens ?? [];
  if (tokens.length === 0) return reply(req, 200, { ok: true }); // muted, or no phone: same answer

  // 4. Send.
  const checkedBefore = new Date().toISOString(); // see send-pings: a phone re-saved after this stays
  const image = await photoLink(admin, target.sender_avatar);
  const messages = buildPokeMessages(
    { sender_name: target.sender_name ?? 'Someone', quiet: target.quiet, tokens },
    senderId,
    image,
    pickBody(),
  );
  const result = await sendPing(messages, makeExpoPost(Deno.env.get('EXPO_ACCESS_TOKEN')));
  console.log('poke', JSON.stringify({ quiet: target.quiet, photo: image !== null, phones: tokens.length,
    accepted: result.accepted, rejected: result.rejected, lost: result.lost }));

  // 5. Forget phones that are gone (and other projects' addresses).
  const dead = [...result.dead, ...result.refused];
  if (dead.length > 0) {
    const { error: forgetError } = await admin.rpc('forget_dead_push_tokens', { dead, checked_before: checkedBefore });
    if (forgetError) console.error('forget_dead_push_tokens failed:', forgetError.code ?? 'no code');
  }

  // Expo couldn't take it at all? Tell the app, so it says "Couldn't boop".
  if (result.accepted === 0 && result.lost > 0) return reply(req, 502, { error: 'not_sent' });
  return reply(req, 200, { ok: true });
}
