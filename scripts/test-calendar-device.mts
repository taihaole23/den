// Tests for turning the phone's raw calendar events into den.'s PhoneEvent list
// (src/lib/calendar/phoneRead.ts): the keys that let an import find "the same event"
// again, the events we skip, and the dates we read.
//
// Run it:  node scripts/test-calendar-device.mts
//   → every line should say PASS.

import { importWindow, normalizeColor, toPhoneEvents } from '../src/lib/calendar/phoneRead.ts';
import type { RawEvent } from '../src/lib/calendar/phoneRead.ts';

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  const ok = a === e;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${ok ? '' : ` (got ${a}, wanted ${e})`}`);
}

// Wednesday 13 Jan 2027, local time.
const at = (day: number, h: number, m = 0) => new Date(2027, 0, day, h, m);

function raw(id: string, extra: Partial<RawEvent> = {}): RawEvent {
  return {
    id,
    calendarId: '7',
    title: 'Lecture',
    startDate: at(13, 10).toISOString(),
    endDate: at(13, 11).toISOString(),
    allDay: false,
    recurring: false,
    status: 'confirmed',
    hasGuests: false,
    ...extra,
  };
}
const keys = (list: RawEvent[]) => toPhoneEvents(list).map((e) => e.sourceKey);

// ── keys ──
check('one-off event: key is its id, so moving it keeps the key', keys([raw('42')]), ['42']);
check(
  'one-off event moved to another day: same key',
  keys([raw('42', { startDate: at(15, 9).toISOString(), endDate: at(15, 10).toISOString() })]),
  ['42'],
);
check(
  'repeating event: one key per day',
  keys([
    raw('9', { recurring: true }),
    raw('9', { recurring: true, startDate: at(20, 10).toISOString(), endDate: at(20, 11).toISOString() }),
  ]),
  ['9@2027-01-13#0', '9@2027-01-20#0'],
);
check(
  'repeating event moved to a later time, same day: same key',
  keys([raw('9', { recurring: true, startDate: at(13, 15).toISOString(), endDate: at(13, 16).toISOString() })]),
  ['9@2027-01-13#0'],
);
check(
  'repeating event twice on one day: numbered in time order',
  keys([
    raw('9', { recurring: true, startDate: at(13, 15).toISOString(), endDate: at(13, 16).toISOString() }),
    raw('9', { recurring: true }),
  ]),
  ['9@2027-01-13#1', '9@2027-01-13#0'],
);
check(
  'late-night repeat keyed by its local day, not the UTC day',
  keys([raw('9', { recurring: true, startDate: at(13, 23).toISOString(), endDate: at(13, 23, 30).toISOString() })]),
  ['9@2027-01-13#0'],
);

// ── what gets skipped ──
check('cancelled event skipped', keys([raw('1', { status: 'canceled' })]), []);
check(
  'zero-length event skipped (the database needs end after start)',
  keys([raw('1', { endDate: at(13, 10).toISOString() })]),
  [],
);
check('all-day events kept here (merge.ts drops them)', toPhoneEvents([raw('1', { allDay: true })])[0]?.allDay, true);

// ── fields ──
const one = toPhoneEvents([raw('1', { title: '  Gym  ', hasGuests: true })])[0];
check('title trimmed', one?.title, 'Gym');
check('guests carried over', one?.hasGuests, true);
check('calendar key is the calendar id', one?.calendarKey, '7');
check('start is a Date at the right moment', one?.start.getTime(), at(13, 10).getTime());
check('missing title → empty (shows as Busy later)', toPhoneEvents([raw('1', { title: null })])[0]?.title, '');
check(
  'long title cut to 80 characters',
  toPhoneEvents([raw('1', { title: 'x'.repeat(120) })])[0]?.title.length,
  80,
);

// ── colours ──
check('#RRGGBB kept (upper-cased)', normalizeColor('#3dbe6a'), '#3DBE6A');
check('#AARRGGBB → #RRGGBB', normalizeColor('#FF3DBE6A'), '#3DBE6A');
check('junk → grey', normalizeColor('blue'), '#9A9DA5');
check('missing → grey', normalizeColor(undefined), '#9A9DA5');

// ── window ──
const w = importWindow(at(13, 15)); // a Wednesday
check('window starts Sunday 00:00 this week', [w.from.getDay(), w.from.getDate(), w.from.getHours()], [0, 10, 0]);
check('window ends 15 days later at 00:00', [w.to.getDate(), w.to.getHours()], [25, 0]);
const sunday = importWindow(at(17, 20));
check('on a Sunday it starts that same day', sunday.from.getDate(), 17);
const saturday = importWindow(at(16, 20));
check('on a Saturday it starts the Sunday before', saturday.from.getDate(), 10);
const dst = importWindow(new Date(2027, 2, 16, 12)); // DST started that Sunday (14th)
check('DST week: window still starts at midnight', [dst.from.getDate(), dst.from.getHours()], [14, 0]);

console.log(failed ? `\n${failed} FAILED` : '\nAll passed.');
process.exit(failed ? 1 : 0);
