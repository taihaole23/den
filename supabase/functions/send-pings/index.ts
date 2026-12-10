// =====================================================================
// den. — supabase/functions/send-pings/index.ts   (Push notifications, step B3b)
//
// Sends the status pings that are due ("Jordan's asleep." / "Tiptoe mode.").
// Nobody in the app calls this. Supabase Cron does, every 5 s (0022), but only when
// ping_queue has something due (0020_send_pings_cron.sql).
//
// What it does, in order:
//   1. The door: the request must carry our own random secret in the
//      `x-den-secret` header (Edge Function secret SEND_PINGS_SECRET, the same
//      value cron reads from Vault). Anything else → 401, nothing happens.
//      Not Supabase's secret API key: see 0020 for why.
//   2. Claims the due pings with public.claim_due_pings() (0019). That marks them
//      handled in the same step, so two overlapping runs can't send one twice, and
//      it already applied every "who gets it" rule (same suite, not the sender, has
//      a phone, not asleep) and skipped people who left their suite or whose status
//      already ran out.
//   3. Sends to Expo's push service, at most 100 messages per request (Expo's
//      limit). One message per phone. If the EXPO_ACCESS_TOKEN secret exists, it's
//      sent as "Authorization: Bearer ..." (needed once Enhanced Security for Push
//      is on: step B6 is then only flipping that switch on expo.dev).
//   4. Phones Expo calls DeviceNotRegistered (app uninstalled) are deleted with
//      public.forget_dead_push_tokens() (0019).
//
// Logs: counts only. Never a token, a name or a status.
//
// Not done yet: checking receipts (Expo's second answer, ~15 min later, which can
// also say DeviceNotRegistered). See docs/TECH-NOTES.md, step B3b.
//
// Deploy (from the project folder; JWT check off, because cron sends our secret,
// not a sign-in token):
//   npx supabase@3.5.0 functions deploy send-pings --no-verify-jwt --use-api --remote=<project ref>
// =====================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { isStatusKey, pingLines } from './copy.ts';

const EXPO_SEND_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_BATCH = 100; // Expo: "an array of up to 100 message objects"
const CLAIM_SIZE = 50; // rows per claim; a tick normally has 0–3
const MAX_ROUNDS = 5; // claim at most 5 × 50 rows per run; the rest waits for the next tick
const PING_TTL_S = 30 * 60; // a status ping older than 30 min is stale: let it expire

type Claimed = {
  user_id: string;
  name: string;
  status: string;
  skip_reason: string | null;
  tokens: string[] | null;
};

type ExpoMessage = {
  to: string;
  title: string;
  body: string;
  channelId: 'status';
  data: { type: 'status'; userId: string };
  priority: 'high';
  ttl: number;
};

type Ticket = { status: 'ok'; id: string } | { status: 'error'; message?: string; details?: { error?: string } };

type Counts = {
  claimed: number;
  skipped: number;
  messages: number;
  accepted: number;
  rejected: number;
  failedBatches: number;
  deadTokensDeleted: number;
};

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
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

// "Is the secret they sent the right one?", compared in constant time: both sides are
// hashed first (same length), then every byte is checked, so the answer takes the same
// time however much of a guess was right.
async function sameSecret(given: string, expected: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(given)),
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'use_post' });

  // 1. The door.
  const expected = Deno.env.get('SEND_PINGS_SECRET');
  if (!expected || expected.length < 32) {
    console.error('SEND_PINGS_SECRET is not set (or too short)');
    return reply(500, { error: 'server_setup' });
  }
  if (!(await sameSecret(req.headers.get('x-den-secret') ?? '', expected))) {
    return reply(401, { error: 'not_allowed' });
  }

  try {
    const counts = await sendDuePings();
    console.log('send-pings', JSON.stringify(counts)); // numbers only
    return reply(200, counts);
  } catch (e) {
    // Only our own fixed messages end up here (see `fail`), never data.
    console.error('send-pings failed:', e instanceof Error ? e.message : 'unknown');
    return reply(500, { error: 'unexpected' });
  }
});

// Errors from supabase-js can quote values from the request, so only the code is kept.
function fail(step: string, error: { code?: string } | null): never {
  throw new Error(`${step} (${error?.code ?? 'no code'})`);
}

async function sendDuePings(): Promise<Counts> {
  const url = Deno.env.get('SUPABASE_URL');
  const key = secretKey();
  if (!url || !key) throw new Error('missing SUPABASE_URL or secret key');
  const admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const counts: Counts = {
    claimed: 0,
    skipped: 0,
    messages: 0,
    accepted: 0,
    rejected: 0,
    failedBatches: 0,
    deadTokensDeleted: 0,
  };

  // Taken BEFORE claiming: a phone re-saved after this moment is alive again, so a
  // DeviceNotRegistered from this run mustn't delete it.
  const checkedBefore = new Date().toISOString();

  // 2. Claim, in rounds of 50, until a round comes back short.
  const messages: ExpoMessage[] = [];
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const { data, error } = await admin.rpc('claim_due_pings', { max_rows: CLAIM_SIZE });
    if (error) fail('claim_due_pings', error);
    const rows = (data ?? []) as Claimed[];
    counts.claimed += rows.length;

    for (const row of rows) {
      if (row.skip_reason || !isStatusKey(row.status)) {
        counts.skipped++;
        continue;
      }
      const line = pingLines[row.status];
      for (const to of row.tokens ?? []) {
        messages.push({
          to,
          title: line.title(row.name),
          body: line.body,
          channelId: 'status',
          data: { type: 'status', userId: row.user_id },
          priority: 'high', // Expo: high "may wake sleeping devices"; normal may be delayed
          ttl: PING_TTL_S,
        });
      }
    }
    if (rows.length < CLAIM_SIZE) break;
  }
  counts.messages = messages.length;

  // 3. Send, 100 at a time.
  const dead: string[] = [];
  for (let i = 0; i < messages.length; i += EXPO_BATCH) {
    const batch = messages.slice(i, i + EXPO_BATCH);
    const tickets = await sendBatch(batch);
    if (!tickets) {
      counts.failedBatches++;
      continue; // already marked handled: these pings are lost, not retried (at most once)
    }
    // Tickets come back "in the same order in which the messages were sent".
    tickets.forEach((ticket, j) => {
      if (ticket.status === 'ok') {
        counts.accepted++;
      } else {
        counts.rejected++;
        if (ticket.details?.error === 'DeviceNotRegistered' && batch[j]) dead.push(batch[j].to);
      }
    });
  }

  // 4. Forget dead phones.
  if (dead.length > 0) {
    const { data, error } = await admin.rpc('forget_dead_push_tokens', {
      dead,
      checked_before: checkedBefore,
    });
    if (error) fail('forget_dead_push_tokens', error);
    counts.deadTokensDeleted = (data as number | null) ?? 0;
  }

  return counts;
}

// One request to Expo. Retries twice on 429 (too many requests) or a 5xx (Expo's side),
// waiting 1 s, then 2 s (Expo: "use exponential backoff"). Returns the tickets, or null
// if the batch couldn't be sent. Other 4xx (a malformed request) aren't retried: they
// won't fix themselves.
async function sendBatch(batch: ExpoMessage[]): Promise<Ticket[] | null> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Encoding': 'gzip, deflate',
    'Content-Type': 'application/json',
  };
  const expoToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (expoToken) headers.Authorization = `Bearer ${expoToken}`;

  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await wait(1000 * 2 ** (attempt - 1));
    let res: Response;
    try {
      res = await fetch(EXPO_SEND_URL, { method: 'POST', headers, body: JSON.stringify(batch) });
    } catch {
      console.error('expo: network error');
      continue;
    }
    const body = (await res.json().catch(() => null)) as {
      data?: Ticket[];
      errors?: { code?: string }[];
    } | null;

    if (res.ok && Array.isArray(body?.data) && !body?.errors?.length) return body.data;

    // A whole-request failure: log Expo's error CODE only (e.g. UNAUTHORIZED,
    // TOO_MANY_REQUESTS, PUSH_TOO_MANY_NOTIFICATIONS).
    console.error('expo refused the batch:', res.status, body?.errors?.map((e) => e.code).join(',') ?? '');
    if (res.status !== 429 && res.status < 500) return null;
  }
  return null;
}
