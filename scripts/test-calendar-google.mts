// Tests for reading Google Calendar (src/lib/calendar/googleRead.ts), with pretend Google answers.
//
// Run it:  node scripts/test-calendar-google.mts
//   → every line should say PASS.

import { GoogleReadError, googleKey, listGoogle, problemFrom, readGoogle } from '../src/lib/calendar/googleRead.ts';

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) failed++;
  console.log(`${a === e ? 'PASS' : 'FAIL'}: ${label}${a === e ? '' : ` (got ${a}, wanted ${e})`}`);
}

const from = new Date(2027, 0, 10);
const to = new Date(2027, 0, 25);
const timed = (id: string, extra = {}) => ({
  id, status: 'confirmed', summary: ' Lab ',
  start: { dateTime: '2027-01-13T10:00:00-05:00' }, end: { dateTime: '2027-01-13T11:00:00-05:00' }, ...extra,
});

const asked: string[] = [];
const get = async (url: string) => {
  asked.push(url);
  if (url.includes('/calendarList')) {
    return url.includes('pageToken=two')
      ? { items: [{ id: 'broken', summary: 'Broken' }, { id: 'old', deleted: true }] }
      : { items: [{ id: 'me+x@gmail.com', summary: 'me', summaryOverride: 'Mine', backgroundColor: '#9fe1e7' }], nextPageToken: 'two' };
  }
  if (url.includes('/calendars/broken/')) throw new GoogleReadError('unknown');
  return url.includes('pageToken=p2')
    ? { items: [timed('d', { attendees: [{ self: true }, {}] }), timed('e', { attendees: [{ self: true }, { resource: true }] })] }
    : {
        items: [
          timed('a'),
          timed('b', { status: 'cancelled' }),
          timed('no', { attendees: [{ self: true, responseStatus: 'declined' }, {}] }),
          timed('home', { eventType: 'workingLocation' }),
          { id: 'c', start: { date: '2027-01-13' }, end: { date: '2027-01-14' } },
        ],
        nextPageToken: 'p2',
      };
};

const [mineListed, brokenListed, ...rest] = await listGoogle(get);
check('calendar: my own name for it wins', mineListed.name, 'Mine');
check('calendar: colour', mineListed.color, '#9FE1E7');
check('calendars: second page read, deleted one left out', [brokenListed.id, rest.length], ['broken', 0]);
const myKey = googleKey('me+x@gmail.com');
check('key: always the same, and no email in it', [myKey === mineListed.key, /^google:[0-9a-f]{14}$/.test(myKey)], [true, true]);
check('key: different calendars differ', myKey === googleKey('me+y@gmail.com'), false);

const [mine, broken] = await readGoogle(get, from, to, [myKey, googleKey('broken')]);
check('a calendar that fails says null, the others still work', broken.events, null);
asked.length = 0;
const onlyMine = await readGoogle(get, from, to, [myKey, 'google:gone']);
check('one not on the account is just missing', onlyMine.map((c) => c.key), [myKey]);
check('a calendar I do not share is never opened', asked.some((u) => u.includes('/calendars/broken/')), false);
check('events: both pages; cancelled, declined and working-from-home left out', mine.events?.length, 4);
check('event keys: all different, short, and belong to the calendar', [new Set(mine.events?.map((e) => e.sourceKey)).size, mine.events?.every((e) => e.sourceKey.startsWith(`${myKey}:`) && e.sourceKey.length < 200 && e.calendarKey === myKey)], [4, true]);
check('event: title tidied', mine.events?.[0].title, 'Lab');
check('event: the exact moment', mine.events?.[0].start.toISOString(), '2027-01-13T15:00:00.000Z');
check('all-day: midnight here', [mine.events?.[1].allDay, mine.events?.[1].start.getTime()], [true, new Date(2027, 0, 13).getTime()]);
check('no title → empty', mine.events?.[1].title, '');
check('guests: someone else counts, a room does not', mine.events?.map((e) => e.hasGuests), [false, false, true, false]);
const eventsUrl = asked.find((u) => u.includes('/events'))!;
check('asks: calendar id made safe for a web address', eventsUrl.includes('/calendars/me%2Bx%40gmail.com/events'), true);
check('asks: repeats written out, only these dates',
  [new URL(eventsUrl).searchParams.get('singleEvents'), new URL(eventsUrl).searchParams.get('timeMin'), new URL(eventsUrl).searchParams.get('timeMax')],
  ['true', from.toISOString(), to.toISOString()]);
const stuck = await readGoogle(async () => ({ items: [], nextPageToken: 'again' }), from, to, [myKey]).catch((e) => e.problem);
check('pages that never end → an error, not half a list', stuck, 'unknown');

check('problem: 401', problemFrom(401, null), 'notAllowed');
check('problem: API not switched on', problemFrom(403, { error: { errors: [{ reason: 'accessNotConfigured' }] } }), 'apiOff');
check('problem: permission missing', problemFrom(403, { error: { errors: [{ reason: 'insufficientPermissions' }] } }), 'notAllowed');
check('problem: too many requests', problemFrom(403, { error: { errors: [{ reason: 'rateLimitExceeded' }] } }), 'unknown');
check('problem: Google is down', problemFrom(503, null), 'unknown');

console.log(failed === 0 ? '\nAll passed.' : `\n${failed} FAILED.`);
process.exit(failed === 0 ? 0 : 1);
