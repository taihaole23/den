// =====================================================================
// den. — supabase/functions/send-pings/planPings.ts   (Plans, task 5)
//
// What a plan ping says, and how loud it is.
//
//   ┌──────────────────────────────────┐
//   │ den.                      [face] │
//   │ Dinner tonight?                  │
//   │ Eric's asking. 7:00 pm. You in?  │
//   └──────────────────────────────────┘
//
//   asked      you've been invited            → the guest
//   moved      it has a new time              → every guest
//   answered   someone said yes or no         → the host
//   cancelled  the host called it off         → guests who hadn't said no
//
// Days and times are said in the plan's own time zone (the host's phone, saved with the
// plan): the server's clock runs on UTC, where 7 pm in Toronto is already tomorrow.
//
// Changing a line only needs a redeploy of send-pings (no app update, no build).
// No Deno-only features here, so supabase/tests/plan_pings_check.mjs can test it in Node.
// =====================================================================

import type { ExpoMessage } from '../_shared/expo.ts';

// One row from public.claim_due_plan_pings (0030).
export type PlanPing = {
  kind: 'asked' | 'moved' | 'answered' | 'cancelled';
  plan_id: string;
  from_user: string; // who did it
  from_name: string;
  from_avatar: string | null; // their photo, null = none
  title: string;
  starts_at: string;
  time_zone: string;
  answer: 'in' | 'no' | null; // only for 'answered'
  quiet: boolean; // asleep or in quiet hours: deliver it silently
  tokens: string[] | null; // empty: muted, Plans switched off, or no phone
};

const PING_TTL_S = 30 * 60; // nobody received it within 30 min: let it expire (a plan is never shorter)
const EVENING = 17; // from 5 pm, today is "tonight" (same rule as the app: src/lib/plans/time.ts)

// What the clock on the wall says in that zone.
function wallClock(at: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'long',
      hour: 'numeric', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(at).map((p) => [p.type, p.value]),
  );
  const hour = Number(parts.hour);
  return {
    // Counted in whole calendar days, so a 23-hour day (clocks changing) is still one day.
    day: Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / 86_400_000,
    weekday: parts.weekday,
    hour,
    time: `${hour % 12 || 12}:${parts.minute} ${hour < 12 ? 'am' : 'pm'}`,
  };
}

// 'tonight' · 'today' · 'tomorrow' · 'Friday', and "7:00 pm".
function whenWords(row: PlanPing, now: Date) {
  const start = wallClock(new Date(row.starts_at), row.time_zone);
  const days = start.day - wallClock(now, row.time_zone).day;
  const near = days === 0 ? (start.hour >= EVENING ? 'tonight' : 'today') : days === 1 ? 'tomorrow' : null;
  return { day: near ?? start.weekday, ask: near ?? `on ${start.weekday}`, time: start.time };
}

export function planLines(row: PlanPing, now: Date): { title: string; body: string } {
  const { title, from_name: name } = row;
  if (row.kind === 'cancelled') return { title: `${title}'s off.`, body: `${name} cancelled it.` };

  const { day, ask, time } = whenWords(row, now);
  switch (row.kind) {
    case 'asked':
      return { title: `${title} ${ask}?`, body: `${name}'s asking. ${time}. You in?` };
    case 'moved':
      return { title: `${title} moved.`, body: `Now ${day} at ${time}. Still in?` };
    case 'answered':
      return {
        title: row.answer === 'in' ? `${name}'s in.` : `${name} can't make it.`,
        body: `${title}, ${day} at ${time}.`,
      };
  }
}

// One message per phone. Loud: the "plans" channel (sound + pop-up) at high priority.
// Quiet: the silent "pokes-quiet" channel, at normal priority. Shared with pokes on purpose:
// a phone whose den. hasn't been opened since plans arrived has no newer channel, and Android's
// fallback for a missing one is loud. That would wake exactly the people who are asleep.
export function buildPlanMessages(row: PlanPing, image: string | null, now: Date): ExpoMessage[] {
  const tokens = row.tokens ?? [];
  if (tokens.length === 0) return [];
  // Postgres accepts a few time zone names JavaScript doesn't. The app never saves one, but if
  // it happened: skip this ping rather than say a wrong time, or stop everyone else's.
  let lines: { title: string; body: string };
  try {
    lines = planLines(row, now);
  } catch {
    return [];
  }
  return tokens.map((to) => ({
    to,
    ...lines,
    channelId: row.quiet ? 'pokes-quiet' : 'plans',
    data: { type: 'plan', planId: row.plan_id, userId: row.from_user },
    priority: row.quiet ? 'normal' : 'high',
    ttl: PING_TTL_S,
    ...(image ? { richContent: { image } } : {}),
  }));
}
