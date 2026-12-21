// Turns someone's calendar rows into what their roommate page shows:
// the Tomorrow list and the Free-this-week grid. Pure maths, no screens, so it
// can be tested on its own (scripts/test-calendar-schedule.mts).
//
// Times are the viewer's local time. Day boundaries are built with
// new Date(year, month, day, hour), never by adding 24 hours, so weeks with a
// daylight-saving change still line up with the right days.

import type { CalendarEventRow, EventKind, TimeBlock, WeekGrid } from './types.ts';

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

// "13:05" → "1:05", like the design (no am/pm).
function clock(d: Date): string {
  const h = d.getHours() % 12 || 12;
  return `${h}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// Midnight at the start of a day, `offset` days from `d` (local).
function dayStart(d: Date, offset = 0, hour = 0): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset, hour);
}

// Tomorrow's events in time order, with "Open" rows for free gaps of an hour or more.
// Open rows only follow an event (the list starts at the first event, as in the design).
export function buildTomorrow(rows: CalendarEventRow[], now: Date): TimeBlock[] {
  const from = dayStart(now, 1);
  const to = dayStart(now, 2);
  const events = rows
    .filter((r) => !r.removed)
    .map(effective)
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

// This week (Monday → Sunday) as free/busy slots. A slot is free unless a
// Busy or Team event overlaps it; Free events never block.
export function buildWeekGrid(rows: CalendarEventRow[], now: Date): WeekGrid {
  const monday = dayStart(now, -((now.getDay() + 6) % 7)); // getDay(): Sunday = 0
  const blocking = rows
    .filter((r) => !r.removed)
    .map(effective)
    .filter((e) => e.kind !== 'free');

  const column = (slot: keyof typeof SLOTS) =>
    Array.from({ length: 7 }, (_, day) => {
      const start = dayStart(monday, day, SLOTS[slot][0]);
      const end = dayStart(monday, day, SLOTS[slot][1]);
      return !blocking.some((e) => e.start < end && e.end > start);
    });

  return { am: column('am'), pm: column('pm'), eve: column('eve') };
}
