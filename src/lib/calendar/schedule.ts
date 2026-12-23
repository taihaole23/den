// Turns someone's calendar rows into what their roommate page shows:
// the Tomorrow list and the Free-this-week grid. Pure maths, no screens, so it
// can be tested on its own (scripts/test-calendar-schedule.mts).
//
// Times are the viewer's local time. Day boundaries are built with
// new Date(year, month, day, hour), never by adding 24 hours, so weeks with a
// daylight-saving change still line up with the right days.
//
// den. plans join in through each function's last parameter, `plans` (planSlots in
// src/lib/plans/slots.ts). They count as busy, like any event.

import type { PlanSlot } from '../plans/slots.ts';
import type { BlockKind, CalendarEventRow, EventKind, TimeBlock, WeekDay, WeekGrid, WeekPlace } from './types.ts';

const MIN_OPEN_GAP = 60 * 60_000; // gaps this long (or longer) become "Open" rows
const OPEN_FROM = 8; // Open rows only between 8:00 …
const OPEN_UNTIL = 23; // … and 23:00

// Parts of the day in the week grid: [start hour, end hour).
const SLOTS = { am: [6, 12], pm: [12, 17], eve: [17, 23] } as const;

type Effective = { title: string; kind: EventKind; start: Date; end: Date };

// What an event really is once the user's edits in den. are applied.
export function effective(row: CalendarEventRow): Effective {
  return {
    title: row.title_override ?? row.title ?? 'Busy',
    kind: row.kind_override ?? row.kind,
    start: new Date(row.starts_at),
    end: new Date(row.ends_at),
  };
}

type Entry = { title: string; kind: BlockKind; start: Date; end: Date };

// A plan as an event. One I'm not invited to has no title, and looks like any busy time.
const planEntry = (p: PlanSlot): Entry => ({ title: p.title ?? 'Busy', kind: p.title === null ? 'busy' : 'plan', start: p.start, end: p.end });

// Everything roommates may see of someone's time: the calendar events they haven't hidden, plus plans.
const entries = (rows: CalendarEventRow[], plans: PlanSlot[]): Entry[] => [
  ...rows.filter((r) => !r.removed).map(effective),
  ...plans.map(planEntry),
];

// "13:05" → "1:05", like the design (no am/pm).
function clock(d: Date): string {
  const h = d.getHours() % 12 || 12;
  return `${h}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// Midnight at the start of a day, `offset` days from `d` (local).
function dayStart(d: Date, offset = 0, hour = 0): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset, hour);
}

// Sunday 00:00 of the week `d` is in. den.'s weeks run Sunday → Saturday.
export function weekStart(d: Date): Date {
  return dayStart(d, -d.getDay()); // getDay(): Sunday = 0
}

// Tomorrow's events in time order, with "Open" rows for free gaps of an hour or more.
// Open rows only follow an event (the list starts at the first event, as in the design).
export function buildTomorrow(rows: CalendarEventRow[], now: Date, plans: PlanSlot[] = []): TimeBlock[] {
  const from = dayStart(now, 1);
  const to = dayStart(now, 2);
  const events = entries(rows, plans)
    .filter((e) => e.start >= from && e.start < to)
    .sort((a, b) => a.start.getTime() - b.start.getTime());

  const windowStart = dayStart(now, 1, OPEN_FROM).getTime();
  const windowEnd = dayStart(now, 1, OPEN_UNTIL).getTime();

  const blocks: TimeBlock[] = [];
  let busyUntil = 0; // latest end so far (events can overlap)
  const addOpen = (gapStart: number, gapEnd: number) => {
    const s = Math.max(gapStart, windowStart);
    const e = Math.min(gapEnd, windowEnd);
    if (e - s >= MIN_OPEN_GAP) blocks.push({ time: clock(new Date(s)), title: 'Open', kind: 'free' });
  };

  for (const e of events) {
    if (blocks.length > 0) addOpen(busyUntil, e.start.getTime());
    blocks.push({ time: clock(e.start), title: e.title, kind: e.kind });
    busyUntil = Math.max(busyUntil, e.end.getTime());
  }
  if (blocks.length > 0) addOpen(busyUntil, windowEnd);
  return blocks;
}

// This week (Sunday → Saturday) as free/busy slots. A slot is free unless a
// Busy or Team event, or a plan, overlaps it; Free events never block.
export function buildWeekGrid(rows: CalendarEventRow[], now: Date, plans: PlanSlot[] = []): WeekGrid {
  const sunday = weekStart(now);
  const blocking = entries(rows, plans).filter((e) => e.kind !== 'free');

  const column = (slot: keyof typeof SLOTS) =>
    Array.from({ length: 7 }, (_, day) => {
      const start = dayStart(sunday, day, SLOTS[slot][0]);
      const end = dayStart(sunday, day, SLOTS[slot][1]);
      return !blocking.some((e) => e.start < end && e.end > start);
    });

  return { am: column('am'), pm: column('pm'), eve: column('eve') };
}

// Where "now" sits in the week grid, for its >--- marker: today's column, the part of the
// day it's in, and how far through that part (0 = its top, 1 = its bottom). Before 6:00 it
// sits at the top of AM; from 23:00 on, at the bottom of Eve.
export function weekPlace(now: Date): WeekPlace {
  const hour = now.getHours() + now.getMinutes() / 60;
  const parts = ['am', 'pm', 'eve'] as const;
  for (const part of parts) {
    const [from, to] = SLOTS[part];
    if (hour < to) return { day: now.getDay(), part, at: Math.max(0, (hour - from) / (to - from)) };
  }
  return { day: now.getDay(), part: 'eve', at: 1 };
}

// The detailed week (the "See exact times" sheet): Sunday → Saturday, each day's events
// with their real minutes. An event running past midnight shows on both days. Events that
// overlap sit side by side: `lane` is which column it takes, `lanes` how many its group needs.
// withHidden: keep the ones I hid (my own week shows them faded, so they can be brought back).
export function buildWeekDays(rows: CalendarEventRow[], now: Date, withHidden = false, plans: PlanSlot[] = []): WeekDay[] {
  const sunday = weekStart(now);
  const shown = [
    ...rows.filter((r) => withHidden || !r.removed).map((r) => ({ ...effective(r), id: r.id, removed: r.removed })),
    ...plans.map((p) => ({ ...planEntry(p), id: p.id, removed: false })),
  ];
  return Array.from({ length: 7 }, (_, i) => {
    const from = dayStart(sunday, i);
    const to = dayStart(sunday, i + 1);
    const minutes = (d: Date) => Math.round((d.getTime() - from.getTime()) / 60_000);
    const dayLength = minutes(to); // 1440, or 1380 / 1500 on a daylight-saving day
    const events = shown
      .filter((e) => e.start < to && e.end > from)
      .map((e) => ({
        id: e.id,
        title: e.title,
        kind: e.kind,
        removed: e.removed,
        start: Math.max(0, minutes(e.start)),
        end: Math.min(dayLength, minutes(e.end)),
        lane: 0,
        lanes: 1,
      }))
      .sort((a, b) => a.start - b.start || b.end - a.end);

    // Side by side: walk through in start order; a group lasts while events keep overlapping.
    let group: typeof events = [];
    let groupEnd = -1;
    const closeGroup = () => {
      const lanes = Math.max(1, ...group.map((e) => e.lane + 1));
      for (const e of group) e.lanes = lanes;
      group = [];
    };
    for (const e of events) {
      if (e.start >= groupEnd) closeGroup();
      const laneEnds = new Map<number, number>();
      for (const g of group) laneEnds.set(g.lane, Math.max(laneEnds.get(g.lane) ?? 0, g.end));
      let lane = 0;
      while ((laneEnds.get(lane) ?? -1) > e.start) lane++;
      e.lane = lane;
      group.push(e);
      groupEnd = Math.max(groupEnd, e.end);
    }
    closeGroup();
    return { date: from, events };
  });
}

// How far to scroll so that `at` sits in the middle of what you can see. Near either end there's
// nothing more to scroll to, so it stops there. All in px: `view` is the part on screen,
// `content` everything there is.
export function scrollToMiddle(at: number, view: number, content: number): number {
  return Math.max(0, Math.min(at - view / 2, content - view));
}

// ─── For my own Calendar screen ───────────────────────────────────────────────

// "1:00–2:30": an event's start and end, like the Tomorrow list writes times.
export function timeRange(row: CalendarEventRow): string {
  return `${clock(new Date(row.starts_at))}–${clock(new Date(row.ends_at))}`;
}

// My events from today through the next 6 days, one group per day that has any, in time order.
// Removed ones stay in (the screen shows them faded, so they can be brought back).
export function upcomingDays(rows: CalendarEventRow[], now: Date, days = 7): { day: Date; rows: CalendarEventRow[] }[] {
  const groups: { day: Date; rows: CalendarEventRow[] }[] = [];
  for (let i = 0; i < days; i++) {
    const from = dayStart(now, i);
    const to = dayStart(now, i + 1);
    const inDay = rows
      .filter((r) => {
        const start = new Date(r.starts_at);
        return start >= from && start < to;
      })
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)); // as times: the text forms can differ
    if (inDay.length > 0) groups.push({ day: from, rows: inDay });
  }
  return groups;
}

// Everything someone's roommate page shows of their week, from their rows:
//   null   → still loading (draw nothing yet)
//   'none' → nothing to show: the "No calendar yet." card
//   else   → Tomorrow + the week grid
//            week: null = no calendar shared, but a plan tomorrow. The plan is all we know of their
//            time, so there are no Open rows and no grid (both would call the rest "free").
// Used by the roommate page and by my own previews (Profile, the calendar page), so what I
// see in a preview is exactly what roommates see.
export type Schedule = null | 'none' | { tomorrow: TimeBlock[]; week: WeekGrid | null };

export function toSchedule(rows: CalendarEventRow[] | null, now: Date, plans: PlanSlot[] = []): Schedule {
  if (rows === null) return null;
  const tomorrow = buildTomorrow(rows, now, plans);
  if (rows.some((r) => !r.removed)) return { tomorrow, week: buildWeekGrid(rows, now, plans) };
  const known = tomorrow.filter((b) => b.kind !== 'free');
  return known.length > 0 ? { tomorrow: known, week: null } : 'none';
}
