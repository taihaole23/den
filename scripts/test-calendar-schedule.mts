// Tests for the roommate page's schedule maths (src/lib/calendar/schedule.ts):
// the Tomorrow list and the Free-this-week grid.
//
// Run it:  node scripts/test-calendar-schedule.mts
//   → every line should say PASS.

import { buildTomorrow, buildWeekGrid, effective } from '../src/lib/calendar/schedule.ts';
import type { CalendarEventRow, EventKind } from '../src/lib/calendar/types.ts';

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  const ok = a === e;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${ok ? '' : ` (got ${a}, wanted ${e})`}`);
}

// A row starting at a local date/time, lasting `mins` minutes.
let n = 0;
function ev(
  start: Date,
  mins: number,
  extra: Partial<CalendarEventRow> = {},
): CalendarEventRow {
  n++;
  return {
    id: `id${n}`,
    user_id: 'u1',
    calendar_key: 'cal1',
    source_key: `src${n}`,
    starts_at: start.toISOString(),
    ends_at: new Date(start.getTime() + mins * 60_000).toISOString(),
    title: `Event ${n}`,
    kind: 'busy' as EventKind,
    title_override: null,
    kind_override: null,
    removed: false,
    ...extra,
  };
}

// "now" = Tuesday 2027-01-12, 15:00 local. Tomorrow = Wed 13th. Week = Mon 11th → Sun 17th.
const now = new Date(2027, 0, 12, 15, 0);
const tmr = (h: number, m = 0) => new Date(2027, 0, 13, h, m);

// ─── effective(): overrides win ───
check('null title shows as Busy', effective(ev(tmr(10), 60, { title: null })).title, 'Busy');
check('title_override beats title', effective(ev(tmr(10), 60, { title: 'Class', title_override: 'Gym' })).title, 'Gym');
check('kind_override beats kind', effective(ev(tmr(10), 60, { kind_override: 'team' })).kind, 'team');

// ─── Tomorrow ───
check(
  'two events → Open rows between and after',
  buildTomorrow([ev(tmr(13), 60, { title: 'Y' }), ev(tmr(10), 60, { title: 'X' })], now),
  [
    { time: '10:00', title: 'X', kind: 'busy' },
    { time: '11:00', title: 'Open', kind: 'free' },
    { time: '1:00', title: 'Y', kind: 'busy' },
    { time: '2:00', title: 'Open', kind: 'free' },
  ],
);
check(
  '30-minute gap gives no Open row; event ending 22:30 gives none after',
  buildTomorrow([ev(tmr(20), 60, { title: 'A' }), ev(tmr(21, 30), 60, { title: 'B' })], now).map((b) => b.title),
  ['A', 'B'],
);
check(
  'nothing before 08:00 becomes Open (gap 7:00–9:00 → Open from 8:00)',
  buildTomorrow([ev(tmr(6), 60, { title: 'Run' }), ev(tmr(9), 840, { title: 'Day' })], now),
  [
    { time: '6:00', title: 'Run', kind: 'busy' },
    { time: '8:00', title: 'Open', kind: 'free' },
    { time: '9:00', title: 'Day', kind: 'busy' },
  ],
);
check(
  'gap 6:00–8:30 only counts from 8:00 (30 min) → no Open',
  buildTomorrow([ev(tmr(5), 60, { title: 'Run' }), ev(tmr(8, 30), 870, { title: 'Day' })], now).map((b) => b.title),
  ['Run', 'Day'],
);
check(
  'removed rows never appear in tomorrow',
  buildTomorrow([ev(tmr(10), 60, { removed: true })], now),
  [],
);
check('events today or later than tomorrow are left out', buildTomorrow([ev(new Date(2027, 0, 12, 18), 60), ev(new Date(2027, 0, 14, 10), 60)], now), []);
check('minutes shown with two digits', buildTomorrow([ev(tmr(8, 5), 60, { title: 'Z' })], now)[0].time, '8:05');

// ─── Week grid ───
const allFree = [true, true, true, true, true, true, true];
check('no events → all free', buildWeekGrid([], now), { am: allFree, pm: allFree, eve: allFree });

const wed = buildWeekGrid([ev(new Date(2027, 0, 13, 11, 30), 60)], now);
check('11:30–12:30 Wednesday blocks AM', wed.am[2], false);
check('11:30–12:30 Wednesday blocks PM', wed.pm[2], false);
check('11:30–12:30 Wednesday leaves Eve free', wed.eve[2], true);

check('free-kind event never blocks', buildWeekGrid([ev(new Date(2027, 0, 11, 9), 60, { kind: 'free' })], now).am[0], true);
check('kind_override free unblocks a busy event', buildWeekGrid([ev(new Date(2027, 0, 11, 9), 60, { kind_override: 'free' })], now).am[0], true);
check('team event blocks', buildWeekGrid([ev(new Date(2027, 0, 11, 9), 60, { kind: 'team' })], now).am[0], false);
check('removed rows never block', buildWeekGrid([ev(new Date(2027, 0, 11, 9), 60, { removed: true })], now).am[0], true);
check('event ending exactly at 12:00 leaves PM free', buildWeekGrid([ev(new Date(2027, 0, 11, 11), 60)], now).pm[0], true);
check('late event 23:00–23:59 blocks nothing', buildWeekGrid([ev(new Date(2027, 0, 11, 23), 59)], now), { am: allFree, pm: allFree, eve: allFree });

// now = Sunday 2027-01-17 → the week still starts Monday the 11th.
const sunday = new Date(2027, 0, 17, 12);
check('Sunday now: Monday 6 days earlier is column 0', buildWeekGrid([ev(new Date(2027, 0, 11, 9), 60)], sunday).am[0], false);
check('Sunday now: next Monday is outside the grid', buildWeekGrid([ev(new Date(2027, 0, 18, 9), 60)], sunday).am.every(Boolean), true);

// DST: (US/Canada) clocks jump on Sunday 2027-03-14. Week Mon 8th → Sun 14th.
const dstSunday = new Date(2027, 2, 14, 12);
check('DST week: Monday 09:00 lands in am[0]', buildWeekGrid([ev(new Date(2027, 2, 8, 9), 60)], dstSunday).am[0], false);
check('DST week: Sunday 18:00 lands in eve[6]', buildWeekGrid([ev(new Date(2027, 2, 14, 18), 60)], dstSunday).eve[6], false);

console.log(failed ? `\n${failed} FAILED` : '\nAll passed.');
process.exit(failed ? 1 : 0);
