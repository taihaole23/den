// Tests for the roommate page's schedule maths (src/lib/calendar/schedule.ts):
// the Tomorrow list and the Free-this-week grid.
//
// Run it:  node scripts/test-calendar-schedule.mts
//   → every line should say PASS.

import { buildTomorrow, buildWeekDays, buildWeekGrid, effective, scrollToMiddle, timeRange, toSchedule, upcomingDays, weekPlace, weekStart } from '../src/lib/calendar/schedule.ts';
import type { CalendarEventRow, EventKind } from '../src/lib/calendar/types.ts';
import { planSlots } from '../src/lib/plans/slots.ts';
import type { PlanSlot } from '../src/lib/plans/slots.ts';
import type { Plan } from '../src/lib/plans/types.ts';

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

// Weeks run Sunday → Saturday: the week of Tue 2027-01-12 is Sun 10th → Sat 16th.
const wed = buildWeekGrid([ev(new Date(2027, 0, 13, 11, 30), 60)], now);
check('11:30–12:30 Wednesday blocks AM', wed.am[3], false);
check('11:30–12:30 Wednesday blocks PM', wed.pm[3], false);
check('11:30–12:30 Wednesday leaves Eve free', wed.eve[3], true);

check('free-kind event never blocks', buildWeekGrid([ev(new Date(2027, 0, 11, 9), 60, { kind: 'free' })], now).am[1], true);
check('kind_override free unblocks a busy event', buildWeekGrid([ev(new Date(2027, 0, 11, 9), 60, { kind_override: 'free' })], now).am[1], true);
check('team event blocks', buildWeekGrid([ev(new Date(2027, 0, 11, 9), 60, { kind: 'team' })], now).am[1], false);
check('removed rows never block', buildWeekGrid([ev(new Date(2027, 0, 11, 9), 60, { removed: true })], now).am[1], true);
check('event ending exactly at 12:00 leaves PM free', buildWeekGrid([ev(new Date(2027, 0, 11, 11), 60)], now).pm[1], true);
check('late event 23:00–23:59 blocks nothing', buildWeekGrid([ev(new Date(2027, 0, 11, 23), 59)], now), { am: allFree, pm: allFree, eve: allFree });

// now = Sunday 2027-01-17 → a new week: Sunday the 17th is column 0.
const sunday = new Date(2027, 0, 17, 12);
check('Sunday now: today is column 0', buildWeekGrid([ev(new Date(2027, 0, 17, 9), 60)], sunday).am[0], false);
check('Sunday now: last week is outside the grid', buildWeekGrid([ev(new Date(2027, 0, 16, 9), 60)], sunday).am.every(Boolean), true);
check('Saturday now: Saturday is column 6', buildWeekGrid([ev(new Date(2027, 0, 16, 18), 60)], new Date(2027, 0, 16, 12)).eve[6], false);
check('weekStart: Tuesday → Sunday before, midnight', [weekStart(now).getDate(), weekStart(now).getDay(), weekStart(now).getHours()], [10, 0, 0]);

// DST: (US/Canada) clocks jump on Sunday 2027-03-14. That week is Sun 14th → Sat 20th.
const dstTuesday = new Date(2027, 2, 16, 12);
check('DST week: Sunday 09:00 lands in am[0]', buildWeekGrid([ev(new Date(2027, 2, 14, 9), 60)], dstTuesday).am[0], false);
check('DST week: Saturday 18:00 lands in eve[6]', buildWeekGrid([ev(new Date(2027, 2, 20, 18), 60)], dstTuesday).eve[6], false);

// ─── Where "now" is on the grid ───
check('weekPlace: Tue 9:00 → AM, halfway', weekPlace(new Date(2027, 0, 12, 9)), { day: 2, part: 'am', at: 0.5 });
check('weekPlace: 14:30 → PM, halfway', weekPlace(new Date(2027, 0, 12, 14, 30)).at, 0.5);
check('weekPlace: 3:00 → top of AM', weekPlace(new Date(2027, 0, 12, 3)), { day: 2, part: 'am', at: 0 });
check('weekPlace: 23:30 → bottom of Eve', weekPlace(new Date(2027, 0, 12, 23, 30)), { day: 2, part: 'eve', at: 1 });

// ─── The detailed week ───
const week = buildWeekDays(
  [
    ev(new Date(2027, 0, 11, 9), 80, { title: 'CS' }), // Mon 9:00–10:20
    ev(new Date(2027, 0, 11, 9, 30), 60, { title: 'Overlap' }), // Mon 9:30–10:30, beside it
    ev(new Date(2027, 0, 11, 13), 60, { title: 'Later' }), // Mon 13:00, alone again
    ev(new Date(2027, 0, 13, 23), 120, { title: 'Late' }), // Wed 23:00 → Thu 1:00
    ev(new Date(2027, 0, 14, 9), 60, { removed: true }),
  ],
  now,
);
check('week days: Sunday first, 7 days', [week.length, week[0].date.getDay(), week[0].date.getDate()], [7, 0, 10]);
check('week days: Monday minutes', week[1].events.map((e) => [e.title, e.start, e.end]), [['CS', 540, 620], ['Overlap', 570, 630], ['Later', 780, 840]]);
check('week days: overlaps side by side', week[1].events.map((e) => [e.lane, e.lanes]), [[0, 2], [1, 2], [0, 1]]);
check('week days: past midnight shows on both days', [week[3].events[0].end, week[4].events[0].start, week[4].events[0].end], [1440, 0, 60]);
check('week days: removed left out', week[4].events.length, 1);

// ─── Calendar screen: my events, grouped by day ───────────────────────────────
// now = Wednesday 2027-01-13 15:00. The list covers today + the next 6 days (13th → 19th).
const wedNow = new Date(2027, 0, 13, 15);
const morningToday = ev(new Date(2027, 0, 13, 9), 60);
const hiddenFri = ev(new Date(2027, 0, 15, 10), 90, { removed: true });
const friLate = ev(new Date(2027, 0, 15, 18), 30);
const friEarly = ev(new Date(2027, 0, 15, 8), 30);
const yesterday = ev(new Date(2027, 0, 12, 9), 60);
const eighthDay = ev(new Date(2027, 0, 20, 9), 60);
const days = upcomingDays([friLate, eighthDay, morningToday, hiddenFri, yesterday, friEarly], wedNow);
check('upcoming: only days with events, in order', days.map((d) => d.day.getDate()), [13, 15]);
check('upcoming: earlier today still listed', days[0].rows.map((r) => r.id), [morningToday.id]);
check('upcoming: removed rows kept (shown faded), sorted by start', days[1].rows.map((r) => r.id), [friEarly.id, hiddenFri.id, friLate.id]);
check('upcoming: yesterday and day 8 left out', days.flatMap((d) => d.rows).some((r) => r.id === yesterday.id || r.id === eighthDay.id), false);
check('timeRange: 13:00–14:30 → 1:00–2:30', timeRange(ev(new Date(2027, 0, 13, 13), 90)), '1:00–2:30');

// ─── den. plans in someone's schedule ─────────────────────────────────────────
// Back to now = Tuesday 2027-01-12, 15:00. The plan is tomorrow (Wednesday), 7 to 9 pm.
const dinner: PlanSlot = { id: 'p1', title: 'Dinner', start: tmr(19), end: tmr(21) };
const secret: PlanSlot = { ...dinner, title: null }; // a plan I'm not invited to

check('plan: a titled one is a Plan row', buildTomorrow([], now, [dinner])[0], { time: '7:00', title: 'Dinner', kind: 'plan' });
check('plan: one I may not know about is just Busy', buildTomorrow([], now, [secret])[0], { time: '7:00', title: 'Busy', kind: 'busy' });
check(
  'plan: splits an Open gap, in time order with calendar events',
  buildTomorrow([ev(tmr(10), 60, { title: 'X' })], now, [dinner]).map((b) => [b.time, b.title]),
  [['10:00', 'X'], ['11:00', 'Open'], ['7:00', 'Dinner'], ['9:00', 'Open']],
);
check('plan: today or later than tomorrow is left out', buildTomorrow([], now, [{ ...dinner, start: new Date(2027, 0, 12, 19), end: new Date(2027, 0, 12, 21) }]), []);
check('plan: that evening is not free', buildWeekGrid([], now, [dinner]).eve, [true, true, true, false, true, true, true]);
check('plan: a Busy one blocks the evening too', buildWeekGrid([], now, [secret]).eve[3], false);

const planWeek = buildWeekDays([ev(tmr(20), 60, { title: 'Call' })], now, false, [dinner]);
check(
  'plan: in the detailed week, beside what it overlaps',
  planWeek[3].events.map((e) => [e.id === 'p1', e.title, e.kind, e.removed, e.start, e.end, e.lane, e.lanes]),
  [[true, 'Dinner', 'plan', false, 1140, 1260, 0, 2], [false, 'Call', 'busy', false, 1200, 1260, 1, 2]],
);
check('plan: detailed week shows Busy for one I may not know about', buildWeekDays([], now, false, [secret])[3].events.map((e) => [e.title, e.kind]), [['Busy', 'busy']]);

check('toSchedule: still loading, even with a plan', toSchedule(null, now, [dinner]), null);
check('toSchedule: no calendar, no plans', toSchedule([], now), 'none');
// No calendar shared: we know about the plan and nothing else, so nothing may say "free".
check('toSchedule: no calendar but a plan tomorrow → only the plan, no free grid', toSchedule([], now, [dinner]), {
  tomorrow: [{ time: '7:00', title: 'Dinner', kind: 'plan' }],
  week: null,
});
check('toSchedule: no calendar, plan on another day → none', toSchedule([], now, [{ ...dinner, start: new Date(2027, 0, 15, 19), end: new Date(2027, 0, 15, 21) }]), 'none');
const withCalendar = toSchedule([ev(tmr(10), 60, { title: 'X' })], now, [dinner]);
check(
  'toSchedule: calendar and plan → both, with the free grid',
  withCalendar && withCalendar !== 'none' && [withCalendar.tomorrow.map((b) => b.title), withCalendar.week?.eve[3], withCalendar.week?.am[3], withCalendar.week?.pm[3]],
  [['X', 'Open', 'Dinner', 'Open'], false, false, true],
);

// Who's taken by what: only plans they said yes to.
const planOf = (id: string, answer: 'in' | 'no' | null): Plan => ({
  id, hostId: 'host', title: 'Dinner', start: tmr(19), end: tmr(21), people: [{ userId: 'host', answer: 'in' }, { userId: 'sam', answer }],
});
check('planSlots: in → there, no / unanswered / not in it → not', planSlots('sam', [planOf('a', 'in'), planOf('b', 'no'), planOf('c', null)], []).map((s) => s.id), ['a']);
check('planSlots: someone who isn\'t in the plan', planSlots('alex', [planOf('a', 'in')], []), []);
const busyTwice = planSlots('sam', [], [
  { userId: 'sam', start: tmr(19), end: tmr(21) },
  { userId: 'sam', start: tmr(19), end: tmr(21) },
  { userId: 'alex', start: tmr(19), end: tmr(21) },
]);
check('planSlots: plans I\'m not invited to have no title, only theirs', busyTwice.map((s) => s.title), [null, null]);
check('planSlots: every slot has its own id', new Set(busyTwice.map((s) => s.id)).size, 2);

// scrollToMiddle: a 1000px day seen through a 400px window
check('scroll: the middle of the day sits in the middle', scrollToMiddle(500, 400, 1000), 300);
check('scroll: early → the top', scrollToMiddle(100, 400, 1000), 0);
check('scroll: late → the bottom', scrollToMiddle(950, 400, 1000), 600);
check('scroll: everything fits → the top', scrollToMiddle(500, 1200, 1000), 0);

console.log(failed ? `\n${failed} FAILED` : '\nAll passed.');
process.exit(failed ? 1 : 0);
