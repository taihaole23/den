// Tests for the words and rules on a plan's ticket (src/lib/plans/time.ts):
// "tonight", "2 of 3 in", and which plans are still coming up.
//
// Run it:  node scripts/test-plans.mts
//   → every line should say PASS.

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

console.log(failed === 0 ? '\nAll passed.' : `\n${failed} FAILED.`);
process.exit(failed === 0 ? 0 : 1);
