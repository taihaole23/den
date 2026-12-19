// =====================================================================
// den. — supabase/functions/poke/message.ts
//
// The two decisions the poke function makes on its own, kept apart from the server code
// so supabase/tests/poke_check.mjs can test them in Node:
//   - parsePokeRequest: what the app may send. ONLY { to: "<roommate's id>" }. Anything
//     else (a "from", extra fields, a non-id) is refused, so the app can never choose who
//     the poke is from: that only ever comes from the caller's login.
//   - buildPokeMessages: one Expo message per phone, loud or quiet.
//
// No Deno-only features in this file (same rule as _shared/expo.ts).
// =====================================================================

import type { ExpoMessage } from '../_shared/expo.ts';
import { pokeTitle } from './copy.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const POKE_TTL_S = 30 * 60; // a poke nobody received within 30 min is old news: let it expire

export function parsePokeRequest(body: unknown): { to: string } | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== 'to') return null;
  const to = (body as { to: unknown }).to;
  if (typeof to !== 'string' || !UUID.test(to)) return null;
  return { to: to.toLowerCase() };
}

// What public.poke_targets (0025) said, minus the parts the message doesn't need.
export type PokeTarget = { sender_name: string; quiet: boolean; tokens: string[] };

// Loud: the "pokes" channel (pops up, plays a sound) at high priority, so it arrives now.
// Quiet (asleep or quiet hours): the silent "pokes-quiet" channel, at normal priority: no
// reason to wake a sleeping phone for something that won't make a sound anyway.
// Android takes the sound from the channel, not the message, hence two channels.
export function buildPokeMessages(
  target: PokeTarget,
  senderId: string,
  image: string | null,
  body: string,
): ExpoMessage[] {
  return target.tokens.map((to) => ({
    to,
    title: pokeTitle(target.sender_name),
    body,
    channelId: target.quiet ? 'pokes-quiet' : 'pokes',
    data: { type: 'poke', userId: senderId },
    priority: target.quiet ? 'normal' : 'high',
    ttl: POKE_TTL_S,
    ...(image ? { richContent: { image } } : {}),
  }));
}
