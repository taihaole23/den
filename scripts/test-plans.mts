// Tests for plans.
//   src/lib/plans/time.ts: the words on a ticket ("tonight", "2 of 3 in"), which are coming up
//   src/lib/plans/pick.ts: picking a time (half-hour steps, who's busy, "Sam has Chem lab until 8:00.")
//
// Run it:  node scripts/test-plans.mts
//   → every line should say PASS.

import type { CalendarEventRow } from '../src/lib/calendar/types.ts';
import { busySlots, clashLines, defaultStart, hasRoom, isClear, moveTime, snapLength, snapStart } from '../src/lib/plans/pick.ts';
import type { PersonDay, Slot } from '../src/lib/plans/pick.ts';
import { ampm, clock, dayWord, inLine, stubState, upcoming } from '../src/lib/plans/time.ts';
import type { Answer, Plan } from '../src/lib/plans/types.ts';

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  const ok = a === e;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${ok ? '' : ` (got ${a}, wanted ${e})`}`);
}

// "now" = Tuesday 22 December 2026, 15:42 local.
const now = new Date(2026, 11, 22, 15, 42);
const dec = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m);

// A plan hosted by "host", with one guest per answer given.
let n = 0;
function plan(start: Date, end: Date, guests: Answer[] = [null, null]): Plan {
  n++;
  return {
    id: `p${n}`,
    hostId: 'host',
    title: `Plan ${n}`,
    start,
    end,
    people: [{ userId: 'host', answer: 'in' }, ...guests.map((answer, i) => ({ userId: `g${i + 1}`, answer }))],
  };
}
const dinner = (...guests: Answer[]) => plan(dec(22, 19), dec(22, 21), guests);

// ─── dayWord ───
check('16:30 the same day is "today"', dayWord(dec(22, 16, 30), now), 'today');
check('17:00 the same day is "tonight"', dayWord(dec(22, 17), now), 'tonight');
check('tomorrow morning is "tomorrow"', dayWord(dec(23, 9), now), 'tomorrow');
check('three days ahead is the weekday', dayWord(dec(25, 19), now), 'Fri');
check('tomorrow across a month and year', dayWord(new Date(2027, 0, 1, 9), new Date(2026, 11, 31, 23)), 'tomorrow');
// The night the clocks go forward is 23 hours long: "24 hours later" would land on the wrong day.
check('tomorrow when the clocks change', dayWord(new Date(2027, 2, 14, 23, 30), new Date(2027, 2, 13, 23, 45)), 'tomorrow');

// ─── clock and ampm ───
check('7 pm', [clock(dec(22, 19)), ampm(dec(22, 19))], ['7:00', 'pm']);
check('noon', [clock(dec(22, 12, 30)), ampm(dec(22, 12, 30))], ['12:30', 'pm']);
check('midnight', [clock(dec(23, 0)), ampm(dec(23, 0))], ['12:00', 'am']);
check('9:05 am', [clock(dec(22, 9, 5)), ampm(dec(22, 9, 5))], ['9:05', 'am']);

// ─── stubState ───
check("haven't answered → ask", stubState(dinner(null, 'in'), 'g1'), 'ask');
check('the host is in', stubState(dinner(null, null), 'host'), 'in');
check("said I can't make it → no", stubState(dinner('no', null), 'g1'), 'no');
check("said I'm in → in", stubState(dinner('in', null), 'g1'), 'in');

// ─── inLine ───
check('host, nobody answered yet', inLine(dinner(null, null), 'host'), 'just you so far');
check('host, one of two guests in', inLine(dinner('in', null), 'host'), '2 of 3 in');
check('host, both guests in', inLine(dinner('in', 'in'), 'host'), "everyone's in");
check('a "no" still counts in the total', inLine(dinner('in', 'no'), 'host'), '2 of 3 in');
check("a guest doesn't read \"just you\"", inLine(dinner(null, null), 'g1'), '1 of 3 in');

// ─── upcoming ───
{
  const running = plan(dec(22, 14, 42), dec(22, 16));
  const over = plan(dec(22, 13), now);
  const later = plan(dec(24, 19), dec(24, 21));
  const tonight = plan(dec(22, 19), dec(22, 21));
  const given = [later, over, tonight, running];
  check('keeps running ones, drops ended ones, soonest first', upcoming(given, now).map((p) => p.id), [running.id, tonight.id, later.id]);
  check("doesn't reorder the list it was given", given.map((p) => p.id), [later.id, over.id, tonight.id, running.id]);
}

// ─── Picking a time ───
const text = (d: Date) =>
  `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const today = dec(22, 0);

// defaultStart: 7 pm, or the next half hour if that's gone, or tomorrow when tonight is nearly over
check('default: afternoon → tonight at 7', text(defaultStart(now)), '12/22 19:00');
check('default: 7:00 exactly is still fine', text(defaultStart(dec(22, 19))), '12/22 19:00');
check('default: 7:10 pm → 7:30', text(defaultStart(dec(22, 19, 10))), '12/22 19:30');
check('default: 11:00 pm still has an hour', text(defaultStart(dec(22, 23))), '12/22 23:00');
check('default: 11:15 pm → tomorrow at 7', text(defaultStart(dec(22, 23, 15))), '12/23 19:00');
check('default: New Year\'s Eve, late', text(defaultStart(new Date(2026, 11, 31, 23, 40))), '1/1 19:00');

// snapStart
check('start: 18.2 → 18:00', text(snapStart(dec(24, 0), 18.2, 120, now)), '12/24 18:00');
check('start: 6 in the morning is fine', text(snapStart(dec(24, 0), 6, 120, now)), '12/24 06:00');
check('start: dragged above midnight → midnight', text(snapStart(dec(24, 0), -1, 120, now)), '12/24 00:00');
check('start: a 2-hour plan ends by midnight', text(snapStart(dec(24, 0), 23.5, 120, now)), '12/24 22:00');
check('start: today, already gone → next half hour', text(snapStart(today, 9, 120, now)), '12/22 16:00');
check('start: late today, never in the past', text(snapStart(today, 20, 120, dec(22, 22, 50))), '12/22 23:00');
for (const hour of [0, 6, 8, 12.5, 19]) {
  // 14 March 2027: Toronto's clocks go forward at 2 am, so 8:00 is only 7 hours after midnight.
  const day = new Date(2027, 2, 14);
  const want = `3/14 ${String(Math.floor(hour)).padStart(2, '0')}:${hour % 1 ? '30' : '00'}`;
  check(`start: ${hour} when the clocks change`, text(snapStart(day, hour, 60, now)), want);
}

// snapLength
check('length: at least 30 min', snapLength(dec(24, 19), 10), 30);
check('length: rounds to half hours', snapLength(dec(24, 12), 100), 90);
check('length: at most 6 hours', snapLength(dec(24, 12), 500), 360);
check('length: stops at midnight', snapLength(dec(24, 23), 120), 60);

// moveTime: what a tap, a drag or another day does to start and length together
{
  const show = (t: { start: Date; length: number }) => [text(t.start), t.length];
  check('move: keeps the length', show(moveTime(dec(24, 0), 10, 120, now)), ['12/24 10:00', 120]);
  check('move: late tonight, shortened to fit', show(moveTime(today, 19, 120, dec(22, 22, 50))), ['12/22 23:00', 60]);
}
check('today has room at 11:30 pm', hasRoom(today, dec(22, 23, 30)), true);
check('today has no room at 11:31 pm', hasRoom(today, dec(22, 23, 31)), false);
check('tomorrow has room', hasRoom(dec(23, 0), dec(22, 23, 31)), true);

// busySlots
let rowId = 0;
const row = (start: Date, end: Date, title: string | null, extra: Partial<CalendarEventRow> = {}): CalendarEventRow => ({
  id: `r${++rowId}`, user_id: 'sam', calendar_key: 'c', source_key: `s${rowId}`,
  starts_at: start.toISOString(), ends_at: end.toISOString(), title, kind: 'busy',
  title_override: null, kind_override: null, removed: false, ...extra,
});
const lines = (slots: Slot[]) => slots.map((s) => `${text(s.start)}-${text(s.end)} ${s.title}`);
check(
  'busy: skips free and removed, uses the rename, only that day, in order',
  lines(busySlots('sam', [
    row(dec(22, 18), dec(22, 20), 'Chem lab'),
    row(dec(22, 9), dec(22, 10), 'Class', { title_override: 'Math' }),
    row(dec(22, 11), dec(22, 12), 'Maybe', { kind: 'free' }),
    row(dec(22, 11), dec(22, 12), 'Marked free', { kind_override: 'free' }),
    row(dec(22, 12), dec(22, 13), 'Hidden', { removed: true }),
    row(dec(22, 13), dec(22, 14), null),
    row(dec(23, 9), dec(23, 10), 'Tomorrow'),
  ], [], [], today)),
  ['12/22 09:00-12/22 10:00 Math', '12/22 13:00-12/22 14:00 null', '12/22 18:00-12/22 20:00 Chem lab'],
);
{
  const mine = plan(dec(22, 19), dec(22, 21), ['in', 'no', null]); // g1 in, g2 out, g3 no answer
  const secret = [{ userId: 'g1', start: dec(22, 16), end: dec(22, 17) }, { userId: 'g2', start: dec(22, 16), end: dec(22, 17) }];
  check('busy: plans they are in, and ones I am not invited to', lines(busySlots('g1', [], [mine], secret, today)), [
    '12/22 16:00-12/22 17:00 null', `12/22 19:00-12/22 21:00 ${mine.title}`,
  ]);
  check('busy: the host too', lines(busySlots('host', [], [mine], [], today)).length, 1);
  check("busy: not a plan they said no to", lines(busySlots('g2', [], [mine], [], today)), []);
  check("busy: not a plan they haven't answered", lines(busySlots('g3', [], [mine], [], today)), []);
  check('busy: leaves out the plan being changed', lines(busySlots('g1', [], [mine], [], today, mine.id)), []);
}
check('busy: one that ran past midnight counts the next day', busySlots('sam', [row(dec(22, 22), dec(23, 9), 'Trip')], [], [], dec(23, 0)).length, 1);

// clashLines, for a plan 19:00–21:00
const day = (name: string, slots: [number, number, string | null][], calendar: PersonDay['calendar'] = 'shared'): PersonDay => ({
  userId: name, name, me: name === 'Eric', calendar,
  slots: slots.map(([from, to, title]) => ({ start: new Date(2026, 11, 22, 0, from * 60), end: new Date(2026, 11, 22, 0, to * 60), title })),
});
const clashes = (...people: PersonDay[]) => clashLines(people, dec(22, 19), dec(22, 21));
const eric = day('Eric', []);
check('clash: with a name', clashes(eric, day('Sam', [[18, 20, 'Chem lab']])), ['Sam has Chem lab until 8:00.']);
check('clash: just busy', clashes(eric, day('Sam', [[18, 20, null]])), ["Sam's busy until 8:00."]);
check('clash: me', clashLines([day('Eric', [[16, 17.5, 'Gym']])], dec(22, 17), dec(22, 18)), ['You have Gym until 5:30.']);
check('clash: me, just busy', clashes(day('Eric', [[18, 20, null]])), ["You're busy until 8:00."]);
check('clash: past midnight', clashes(eric, day('Sam', [[18, 27, 'Trip']])), ['Sam has Trip past midnight.']);
check('clash: began last night', clashLines([eric, day('Sam', [[-2, 9, 'Trip']])], dec(22, 8), dec(22, 10)), ['Sam has Trip until 9:00.']);
check('clash: until midnight', clashes(eric, day('Sam', [[18, 24, 'Trip']])), ['Sam has Trip until 12:00.']);
check('clash: a very long name is shortened', clashes(eric, day('Sam', [[18, 20, 'MATH 138 final exam review session with TA']])), ['Sam has MATH 138 final exam revi… until 8:00.']);
check('clash: ends as the plan starts, starts as it ends', clashes(eric, day('Sam', [[18, 19, 'Lab'], [21, 22, 'Choir']])), ['Everyone looks free.']);
check('clash: nobody', clashes(eric, day('Sam', [])), ['Everyone looks free.']);
check('no calendar', clashes(eric, day('Sam', []), day('Alex', [], 'none')), ['Everyone else looks free. No calendar for Alex.']);
check('no calendar for two', clashes(eric, day('Sam', []), day('Alex', [], 'none'), day('Jo', [], 'none')), ['Everyone else looks free. No calendar for Alex or Jo.']);
check('no calendar for the only guest', clashes(eric, day('Alex', [], 'none')), ['You look free. No calendar for Alex.']);
check('no calendars at all', clashes(day('Eric', [], 'none'), day('Alex', [], 'none')), ['No calendars to check.']);
check('no calendar, but busy with a plan', clashes(eric, day('Alex', [[18, 20, null]], 'none')), ["Alex's busy until 8:00."]);
check("couldn't load: never \"free\"", clashes(eric, day('Sam', [], 'failed')), ["Couldn't check Sam's calendar."]);
check("couldn't load mine", clashes(day('Eric', [], 'failed'), day('Sam', [])), ["Couldn't check your calendar."]);
check('a clash and a failure both show', clashes(eric, day('Jo', [[19, 20, 'Gym']]), day('Sam', [], 'failed')), ['Jo has Gym until 8:00.', "Couldn't check Sam's calendar."]);
{
  const clear = (...people: PersonDay[]) => isClear(people, dec(22, 19), dec(22, 21));
  check('the green dot: free, clash, failed, nobody to check', [
    clear(eric, day('Sam', [])), clear(eric, day('Sam', [[18, 20, null]])), clear(eric, day('Sam', [], 'failed')), clear(day('Eric', [], 'none')),
  ], [true, false, false, false]);
}

console.log(failed === 0 ? '\nAll passed.' : `\n${failed} FAILED.`);
process.exit(failed === 0 ? 0 : 1);
