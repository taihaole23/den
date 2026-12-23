// =====================================================================
// den. — supabase/functions/send-pings/index.ts   (Push notifications, step B3b)
//
// Sends the pings that are due: status pings ("Jordan's asleep." / "Tiptoe mode.") and
// plan pings ("Dinner tonight?" / "Eric's asking. 7:00 pm. You in?").
// Nobody in the app calls this. Supabase Cron does, every 5 s (0022), but only when
// ping_queue or plan_pings has something due (0020_send_pings_cron.sql, now 0030).
//
// What it does, in order:
//   1. The door: the request must carry our own random secret in the
//      `x-den-secret` header (Edge Function secret SEND_PINGS_SECRET, the same
//      value cron reads from Vault). Anything else → 401, nothing happens.
//      Not Supabase's secret API key: see 0020 for why.
//   2. Claims the due pings with public.claim_due_pings() (0019, now 0025). That marks
//      them handled in the same step, so two overlapping runs can't send one twice, and
//      it already applied every "who gets it" rule (same suite, not the sender, has
//      a phone, not quiet: private.is_quiet_now, 0025) and skipped people who left
//      their suite or whose status already ran out.
//      Then the due plan pings with public.claim_due_plan_pings() (0030). Claiming those
//      deletes them, and it has already applied their rules (still invited, not muted, the
//      Plans switch, quiet = silent channel). Words: planPings.ts.
//      One kind failing doesn't stop the other (gather.ts).
//      Sender has a photo? One 1-hour signed link per ping (photoLink, _shared/expo.ts),
//      sent as the notification's picture. No photo, or no link → text only.
//   3. Sends to Expo's push service: ONE request per ping (one person's change →
//      their suitemates' phones), 4 pings at a time. Never mixes suites in one
//      request, so a bad address can't sink other suites' pings (B7 fix #1, see
//      _shared/expo.ts). One message per phone. The EXPO_ACCESS_TOKEN secret is sent as
//      "Authorization: Bearer ..." (Enhanced Security for Push, B6).
//   4. Deletes, with public.forget_dead_push_tokens() (0019):
//      - phones Expo calls DeviceNotRegistered (app uninstalled)
//      - addresses Expo refused because they belong to ANOTHER Expo project
//        (PUSH_TOO_MANY_EXPERIENCE_IDS, B7 fix #1), so they can't keep failing.
//
// Logs: counts only. Never a token, a name, a status or a plan.
//
// Not done yet: checking receipts (Expo's second answer, ~15 min later, which can
// also say DeviceNotRegistered). See docs/TECH-NOTES.md, step B3b.
//
// Deploy (from the project folder; JWT check off, because cron sends our secret,
// not a sign-in token):
//   npx supabase@3.5.0 functions deploy send-pings --no-verify-jwt --use-api --remote=<project ref>
// (Bundles this folder and ../_shared/expo.ts.)
// Since 0025 it reads claim_due_pings' avatar_path column: run 0025 BEFORE deploying.
// Plan pings need 0030: run it BEFORE deploying (without it, status pings still go out).
// =====================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { isStatusKey, pingLines } from './copy.ts';
import { gather } from './gather.ts';
import { buildPlanMessages } from './planPings.ts';
import type { PlanPing } from './planPings.ts';
import { eachLimited, makeExpoPost, photoLink, sendPing } from '../_shared/expo.ts';
import type { ExpoMessage } from '../_shared/expo.ts';

const PARALLEL = 4; // pings sent at the same time (a tick normally has 0–3)
const CLAIM_SIZE = 50; // rows per claim; a tick normally has 0–3
const MAX_ROUNDS = 5; // claim at most 5 × 50 rows per run; the rest waits for the next tick
const PING_TTL_S = 30 * 60; // a status ping older than 30 min is stale: let it expire

type Claimed = {
  user_id: string;
  name: string;
  status: string;
  skip_reason: string | null;
  tokens: string[] | null;
  avatar_path: string | null; // 0025: their photo, null = none
};

type Counts = {
  claimed: number;
  plansClaimed: number; // plan pings, out of `claimed`
  skipped: number;
  pings: number; // pings with at least one phone to go to
  withPhoto: number; // ...of which carry the sender's photo
  messages: number; // phones, over all pings
  requests: number; // requests made to Expo
  accepted: number;
  rejected: number;
  lost: number; // messages that never got a ticket (refused request / Expo down)
  splitPings: number; // pings split up after PUSH_TOO_MANY_EXPERIENCE_IDS
  foreignTokens: number; // addresses refused as another project's (deleted below)
  deadTokensDeleted: number; // rows actually deleted (dead + foreign)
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
    plansClaimed: 0,
    skipped: 0,
    pings: 0,
    withPhoto: 0,
    messages: 0,
    requests: 0,
    accepted: 0,
    rejected: 0,
    lost: 0,
    splitPings: 0,
    foreignTokens: 0,
    deadTokensDeleted: 0,
  };

  // Taken BEFORE claiming: a phone re-saved after this moment is alive again, so a
  // DeviceNotRegistered from this run mustn't delete it.
  const checkedBefore = new Date().toISOString();

  // Only ask for a photo link when someone will actually get this ping.
  const faceFor = async (path: string | null, tokens: string[]) => {
    const image = tokens.length > 0 ? await photoLink(admin, path) : null;
    if (image) counts.withPhoto++;
    return image;
  };

  // 2. Claim, in rounds of 50, until a round comes back short. Each claimed row is one
  //    ping: its messages are kept together and never mixed with another suite's.
  const pings: ExpoMessage[][] = [];
  const failed = await gather(pings, {
    status: async (add) => {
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
          const tokens = row.tokens ?? [];
          const image = await faceFor(row.avatar_path, tokens);
          add(tokens.map((to): ExpoMessage => ({
            to,
            title: line.title(row.name),
            body: line.body,
            channelId: 'status',
            data: { type: 'status', userId: row.user_id },
            priority: 'high', // Expo: high "may wake sleeping devices"; normal may be delayed
            ttl: PING_TTL_S,
            ...(image ? { richContent: { image } } : {}),
          })));
        }
        if (rows.length < CLAIM_SIZE) break;
      }
    },
    plans: async (add) => {
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const { data, error } = await admin.rpc('claim_due_plan_pings', { max_rows: CLAIM_SIZE });
        if (error) fail('claim_due_plan_pings', error);
        const rows = (data ?? []) as PlanPing[];
        counts.claimed += rows.length;
        counts.plansClaimed += rows.length;

        for (const row of rows) {
          const image = await faceFor(row.from_avatar, row.tokens ?? []);
          add(buildPlanMessages(row, image, new Date()));
        }
        if (rows.length < CLAIM_SIZE) break; // any left are picked up next tick
      }
    },
  });
  // Only our own fixed messages (see `fail`), never data.
  for (const why of failed) console.error('send-pings, part failed:', why);
  counts.pings = pings.length;
  counts.messages = pings.reduce((n, p) => n + p.length, 0);

  // 3. Send: one ping per request, a few at a time. Already marked handled, so a
  //    ping Expo refuses is lost, not retried later (at most once).
  const post = makeExpoPost(Deno.env.get('EXPO_ACCESS_TOKEN'));
  const dead: string[] = [];
  await eachLimited(pings, PARALLEL, async (messages) => {
    const r = await sendPing(messages, post);
    counts.requests += r.requests;
    counts.accepted += r.accepted;
    counts.rejected += r.rejected;
    counts.lost += r.lost;
    if (r.split) counts.splitPings++;
    counts.foreignTokens += r.refused.length;
    dead.push(...r.dead, ...r.refused);
  });

  // 4. Forget dead phones and other projects' addresses (same door: "Expo won't
  //    deliver to these"). Re-saved since checkedBefore = kept.
  if (dead.length > 0) {
    const { data, error } = await admin.rpc('forget_dead_push_tokens', {
      dead,
      checked_before: checkedBefore,
    });
    if (error) fail('forget_dead_push_tokens', error);
    counts.deadTokensDeleted = (data as number | null) ?? 0;
  }

  // Nothing could be claimed at all: say so, instead of looking like a quiet run.
  if (failed.length === 2 && pings.length === 0) throw new Error('nothing could be claimed');
  return counts;
}
