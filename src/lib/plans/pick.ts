// Picking a time for a plan: the rules behind the "when's good?" calendar. Pure functions,
// tested by scripts/test-plans.mts.
//
//   defaultStart(now)                 → 7 pm today, or the next good moment after that
//   snapStart(day, hour, length, now) → a start on the half hour: 8:00 or later, never in the
//                                       past, ending by midnight
//   snapLength(start, minutes)        → 30 min to 6 h in half hours, not past midnight
//   moveTime(day, hour, length, now)  → both of the above together
//   hasRoom(day, now)                 → is there still a half hour left that day?
//   busySlots(…)                      → when one person is taken that day
//   clashLines(people, start, end)    → "Sam has Chem lab until 8:00." · "Everyone looks free."
//   isClear(people, start, end)       → is that last one true?
//
// Hours are clock hours (18.5 = 6:30 pm). Times are built with new Date(y, m, d, h, min), never by
// adding hours to midnight: the day the clocks change, that would be an hour off.

import { effective } from '../calendar/schedule.ts';
import type { CalendarEventRow } from '../calendar/types.ts';
import { clock } from './time.ts';
import type { BusySlot, Plan } from './types.ts';

export const FIRST_HOUR = 8;
export const LAST_HOUR = 24;
export const DEFAULT_LENGTH = 120;
const EVENING_START = 19;
const STEP = 30; // minutes
const LONGEST = 360;

export const dayStart = (d: Date, offset = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);
export const isSameDay = (a: Date, b: Date) => +dayStart(a) === +dayStart(b);
export const hourOf = (d: Date) => d.getHours() + d.getMinutes() / 60;
export const endOf = (start: Date, length: number) => new Date(+start + length * 60_000);
const atHour = (day: Date, hour: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, Math.round(hour * 60));

// The first half hour of `day` that isn't over: 8 on another day, 16 at 3:42 pm today. 24 = none left.
function firstHour(day: Date, now: Date): number {
  if (!isSameDay(day, now)) return FIRST_HOUR;
  const minutes = now.getHours() * 60 + now.getMinutes() + (now.getSeconds() > 0 || now.getMilliseconds() > 0 ? 1 : 0);
  return Math.max(FIRST_HOUR, Math.ceil(minutes / STEP) / 2);
}

export const hasRoom = (day: Date, now: Date) => firstHour(day, now) < LAST_HOUR;

export function defaultStart(now: Date): Date {
  const hour = Math.max(EVENING_START, firstHour(now, now));
  // Less than an hour of tonight left? Tomorrow makes more sense.
  return hour > LAST_HOUR - 1 ? atHour(dayStart(now, 1), EVENING_START) : atHour(now, hour);
}

export function snapStart(day: Date, hour: number, lengthMin: number, now: Date): Date {
  const latest = LAST_HOUR - lengthMin / 60;
  // Not in the past beats ending by midnight: snapLength then shortens it.
  return atHour(day, Math.max(firstHour(day, now), Math.min(latest, Math.round(hour * 2) / 2)));
}

export function snapLength(start: Date, lengthMin: number): number {
  const untilMidnight = (LAST_HOUR - hourOf(start)) * 60;
  return Math.max(STEP, Math.min(LONGEST, untilMidnight, Math.round(lengthMin / STEP) * STEP));
}

export function moveTime(day: Date, hour: number, lengthMin: number, now: Date) {
  const start = snapStart(day, hour, lengthMin, now);
  return { start, length: snapLength(start, lengthMin) };
}

// ─── Who's busy ──────────────────────────────────────────────────────────────

export type Slot = { start: Date; end: Date; title: string | null }; // null = just "Busy"

// calendar: 'none' = they don't share one, 'failed' = couldn't load it. Either way `slots` can
// still hold den. plans, and the rest of their day is unknown, never "free".
export type PersonDay = {
  userId: string;
  name: string;
  me: boolean;
  slots: Slot[];
  calendar: 'shared' | 'none' | 'failed';
};

// skipPlan: the plan being changed. Its own old time isn't a clash.
export function busySlots(
  userId: string,
  rows: CalendarEventRow[],
  plans: Plan[],
  busy: BusySlot[],
  day: Date,
  skipPlan?: string,
): Slot[] {
  const from = dayStart(day);
  const to = dayStart(day, 1);
  const events = rows
    .filter((r) => !r.removed)
    .map((r) => ({ ...effective(r), title: r.title_override ?? r.title }))
    .filter((e) => e.kind !== 'free');
  const theirPlans = plans.filter((p) => p.id !== skipPlan && p.people.some((x) => x.userId === userId && x.answer === 'in'));
  const others = busy.filter((b) => b.userId === userId).map((b) => ({ ...b, title: null }));

  return [...events, ...theirPlans, ...others]
    .filter((s) => s.start < to && s.end > from)
    .sort((a, b) => +a.start - +b.start)
    .map(({ start, end, title }) => ({ start, end, title }));
}

const overlaps = (s: Slot, start: Date, end: Date) => s.start < end && s.end > start;
const TITLE_MAX = 24;
const short = (title: string) => (title.length > TITLE_MAX ? `${title.slice(0, TITLE_MAX).trimEnd()}…` : title);

// midnight: the end of the plan's day.
function clashLine(p: PersonDay, slot: Slot, midnight: Date): string {
  const what = slot.title ? `${p.me ? 'You have' : `${p.name} has`} ${short(slot.title)}` : `${p.me ? "You're" : `${p.name}'s`} busy`;
  return `${what} ${slot.end > midnight ? 'past midnight' : `until ${clock(slot.end)}`}.`;
}

const anyClash = (people: PersonDay[], start: Date, end: Date) => people.some((p) => p.slots.some((s) => overlaps(s, start, end)));

export const isClear = (people: PersonDay[], start: Date, end: Date) =>
  !anyClash(people, start, end) && !people.some((p) => p.calendar === 'failed') && people.some((p) => p.calendar === 'shared');

// One line per clash, then anyone we couldn't check. No clash and nobody failed: one "free" line.
export function clashLines(people: PersonDay[], start: Date, end: Date): string[] {
  const lines = people.flatMap((p) => p.slots.filter((s) => overlaps(s, start, end)).map((s) => clashLine(p, s, dayStart(start, 1))));
  for (const p of people) {
    if (p.calendar === 'failed') lines.push(`Couldn't check ${p.me ? 'your' : `${p.name}'s`} calendar.`);
  }
  if (lines.length > 0) return lines;

  const known = people.filter((p) => p.calendar === 'shared');
  const unknown = people.filter((p) => p.calendar === 'none').map((p) => (p.me ? 'you' : p.name));
  if (known.length === 0) return ['No calendars to check.'];
  if (unknown.length === 0) return ['Everyone looks free.'];
  const who = known.every((p) => p.me) ? 'You look free.' : 'Everyone else looks free.';
  return [`${who} No calendar for ${unknown.join(', ').replace(/, ([^,]*)$/, ' or $1')}.`];
}
