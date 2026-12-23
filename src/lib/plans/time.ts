// What a plan's ticket says about time and answers. Pure functions (nothing from the app is
// needed to run them), tested by scripts/test-plans.mts.
//
//   dayWord(d, now)     → 'today' · 'tonight' (from 5 pm) · 'tomorrow' · 'Fri'
//   clock(d), ampm(d)   → '7:00', 'pm'
//   stubState(plan, me) → the stub's colour: 'ask' (coral) · 'in' (black) · 'no' (grey)
//   inLine(plan, me)    → 'just you so far' · '2 of 3 in' · "everyone's in"
//   upcoming(plans,now) → the ones that haven't ended, soonest first

import type { Plan } from './types.ts';

const EVENING = 17; // "tonight" starts at 5 pm

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function dayWord(d: Date, now: Date): string {
  if (sameDay(d, now)) return d.getHours() >= EVENING ? 'tonight' : 'today';
  // The next calendar day, not "24 hours from now": when the clocks change, a day is 23 or 25 hours.
  if (sameDay(d, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))) return 'tomorrow';
  return d.toLocaleDateString('en', { weekday: 'short' });
}

export const clock = (d: Date): string => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
export const ampm = (d: Date): 'am' | 'pm' => (d.getHours() < 12 ? 'am' : 'pm');

export function stubState(plan: Plan, me: string): 'ask' | 'in' | 'no' {
  if (plan.hostId === me) return 'in';
  return plan.people.find((p) => p.userId === me)?.answer ?? 'ask';
}

export function inLine(plan: Plan, me: string): string {
  const coming = plan.people.filter((p) => p.answer === 'in');
  if (coming.length === plan.people.length) return "everyone's in";
  if (coming.length === 1 && coming[0].userId === me) return 'just you so far';
  return `${coming.length} of ${plan.people.length} in`;
}

export function upcoming(plans: Plan[], now: Date): Plan[] {
  return plans.filter((p) => p.end > now).sort((a, b) => +a.start - +b.start || a.id.localeCompare(b.id));
}
