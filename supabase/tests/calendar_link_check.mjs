// =====================================================================
// den. — supabase/tests/calendar_link_check.mjs
//
// Tests the calendar-link function's own logic without the internet or the database:
//   A. opening a link safely (functions/calendar-link/safeOpen.ts), with a pretend internet
//   B. reading a calendar file (readCalendar.ts), with the made-up files in ./calendars/
//   C. what the app may ask for, and what it gets back (request.ts)
// Who may save or open which links is the database's job (0028): see rls_check 523–553.
//
// Run from the project folder (Node 24+ reads the .ts files by itself):
//   node supabase/tests/calendar_link_check.mjs
// Every line should say PASS.
// =====================================================================

import { readFileSync } from 'node:fs';
import ICAL from 'ical.js';
import { readCalendar } from '../functions/calendar-link/readCalendar.ts';
import { answer, parseRequest } from '../functions/calendar-link/request.ts';
import { isPublicAddress, normalizeLink, openLink } from '../functions/calendar-link/safeOpen.ts';

const results = [];
async function check(label, fn) {
  const n = results.length + 1;
  try {
    const why = await fn();
    results.push({ n, verdict: why === true ? 'PASS' : 'FAIL', label, details: why === true ? '' : String(why) });
  } catch (e) {
    results.push({ n, verdict: 'FAIL', label, details: `crashed: ${e?.stack ?? e}` });
  }
}
// true when equal, otherwise both sides (which `check` prints).
const same = (got, want) =>
  JSON.stringify(got) === JSON.stringify(want) || `got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`;

// ---------------------------------------------------------------------
// A. Opening links
// ---------------------------------------------------------------------
await check('webcal:// (any case, spaces around it) becomes https://', () =>
  same(normalizeLink(' WEBCAL://x.com/a.ics '), 'https://x.com/a.ics'));
await check('a normal https link stays as it is, "?" part included', () =>
  same(normalizeLink('https://x.com/a.ics?key=1&b=2'), 'https://x.com/a.ics?key=1&b=2'));
for (const [what, link] of [
  ['http:', 'http://x.com/a.ics'],
  ['ftp:', 'ftp://x.com/a.ics'],
  ['a password inside the link', 'https://u:p@x.com/a.ics'],
  ['an unusual port', 'https://x.com:8443/a.ics'],
  ['over 2,000 characters', `https://x.com/${'a'.repeat(2000)}`],
  ['just a word', 'hello'],
  ['nothing', '  '],
  ['a name with no dot (localhost)', 'https://localhost/a.ics'],
]) {
  await check(`not a link: ${what}`, () => same(normalizeLink(link), null));
}

for (const ip of [
  '127.0.0.1', '10.0.0.1', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1',
  '0.0.0.0', '224.0.0.1', '255.255.255.255', '::', '::1', 'fe80::1', 'fc00::1', 'fd12:3456::1', 'ff02::1',
  '::ffff:10.0.0.1', '::ffff:a00:1', '64:ff9b::a00:1', '2002:a00:1::', '2001:db8::1', 'nonsense', '1.2.3', '',
]) {
  await check(`refused address: ${ip || '(empty)'}`, () => same(isPublicAddress(ip), false));
}
for (const ip of ['142.250.80.46', '172.32.0.1', '100.128.0.1', '2607:f8b0::1', '2a00:1450:4001:80b::200e']) {
  await check(`allowed address: ${ip}`, () => same(isPublicAddress(ip), true));
}

// A pretend internet. `sites`: address → what it answers. `dns`: name → its addresses.
// `opened` lists every address really asked for.
function internet(sites, dns = {}) {
  const opened = [];
  return {
    opened,
    fetch: async (url, init) => {
      opened.push(String(url));
      if (init?.redirect !== 'manual') throw new Error('must follow redirects by hand');
      const site = sites[String(url)];
      if (!site) throw new TypeError('no such site');
      return typeof site === 'function' ? site(init) : site;
    },
    lookup: async (host) => {
      if (host in dns) return dns[host];
      return ['142.250.80.46'];
    },
  };
}
const page = (body, status = 200) => () => new Response(body, { status });
const goTo = (location) => () => new Response(null, { status: 302, headers: { Location: location } });
const START = 'https://x.com/a.ics';

await check('opens a link and hands back the text', async () =>
  same(await openLink(START, internet({ [START]: page('hi ✓') })), { ok: true, text: 'hi ✓' }));
await check('follows a redirect, also a relative one', async () => {
  const net = internet({ [START]: goTo('/b.ics'), 'https://x.com/b.ics': page('hi') });
  return same(await openLink(START, net), { ok: true, text: 'hi' });
});
await check('3 redirects are fine, a 4th is refused', async () => {
  const chain = { [START]: goTo('/1'), 'https://x.com/1': goTo('/2'), 'https://x.com/2': goTo('/3') };
  const three = await openLink(START, internet({ ...chain, 'https://x.com/3': page('hi') }));
  const four = await openLink(START, internet({ ...chain, 'https://x.com/3': goTo('/4'), 'https://x.com/4': page('hi') }));
  return same([three, four], [{ ok: true, text: 'hi' }, { ok: false, reason: 'retry' }]);
});
await check('one private address among several: refused, never opened', async () => {
  const net = internet({ [START]: page('hi') }, { 'x.com': ['142.250.80.46', '10.0.0.1'] });
  return same([await openLink(START, net), net.opened], [{ ok: false, reason: 'retry' }, []]);
});
await check('a redirect to a private address: refused, never opened', async () => {
  const net = internet({ [START]: goTo('https://inside.com/x'), 'https://inside.com/x': page('secret') }, { 'inside.com': ['169.254.169.254'] });
  return same([await openLink(START, net), net.opened], [{ ok: false, reason: 'retry' }, [START]]);
});
await check('a private address typed as numbers (also [::1], 0x7f.1): refused, never opened', async () => {
  const out = [];
  for (const url of ['https://127.0.0.1/a', 'https://[::1]/a', 'https://0x7f.1/a']) {
    const net = internet({ [url]: page('secret') });
    out.push((await openLink(url, net)).ok, net.opened.length);
  }
  return same(out, [false, 0, false, 0, false, 0]);
});
await check('a redirect to http:, or to a link with a password: refused, never opened', async () => {
  const out = [];
  for (const to of ['http://x.com/b', 'https://u:p@x.com/b', 'file:///etc/passwd']) {
    const net = internet({ [START]: goTo(to), [to]: page('hi') });
    out.push((await openLink(START, net)).ok, net.opened.length);
  }
  return same(out, [false, 1, false, 1, false, 1]);
});
await check('the address lookup fails, or finds nothing: refused, never opened', async () => {
  const net = internet({ [START]: page('hi') }, { 'x.com': [] });
  const broken = { ...internet({ [START]: page('hi') }), lookup: async () => { throw new Error('dns'); } };
  return same([await openLink(START, net), await openLink(START, broken), net.opened],
    [{ ok: false, reason: 'retry' }, { ok: false, reason: 'retry' }, []]);
});
for (const status of [400, 401, 403, 404, 410]) { // 400 is what Apple says to a bad link
  await check(`answers ${status}: gone`, async () =>
    same(await openLink(START, internet({ [START]: page('no', status) })), { ok: false, reason: 'gone' }));
}
await check('Outlook\'s way of saying 404 (a redirect to its error page): gone; the same page for a 500: retry', async () => {
  const dead = (code) => {
    const to = `https://outlook.office365.com/owa/auth/errorFE.aspx?httpCode=${code}`;
    return internet({ [START]: goTo(to), [to]: page('oops', 500) });
  };
  return same([(await openLink(START, dead(404))).reason, (await openLink(START, dead(500))).reason], ['gone', 'retry']);
});
for (const status of [500, 503, 429]) {
  await check(`answers ${status}: retry`, async () =>
    same(await openLink(START, internet({ [START]: page('no', status) })), { ok: false, reason: 'retry' }));
}
await check('the site can\'t be reached: retry', async () =>
  same(await openLink(START, internet({})), { ok: false, reason: 'retry' }));

const MB = 1024 * 1024;
const stream = (chunks) => () => {
  let i = 0;
  const body = new ReadableStream({
    pull(c) {
      if (i++ < chunks) c.enqueue(new Uint8Array(MB).fill(97));
      else c.close();
    },
  });
  // A lie about the size: it must be counted, not believed.
  return new Response(body, { headers: { 'Content-Length': '10' } });
};
await check('exactly 5 MB is fine, more is refused (even if the site says it\'s small)', async () => {
  const five = await openLink(START, internet({ [START]: stream(5) }));
  const six = await openLink(START, internet({ [START]: stream(6) }));
  return same([five.ok && five.text.length, six], [5 * MB, { ok: false, reason: 'retry' }]);
});

// Slow sites, with a short limit instead of 10 s.
const never = () => new Promise(() => {});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await check('a site that never answers, never finishes, or whose lookup hangs: retry when time\'s up', async () => {
  const stuck = () => new Response(new ReadableStream({ start: (c) => c.enqueue(new Uint8Array([97])) }));
  const began = Date.now();
  const out = await Promise.all([
    openLink(START, { ...internet({ [START]: never }), timeoutMs: 80 }),
    openLink(START, { ...internet({ [START]: stuck }), timeoutMs: 80 }),
    openLink(START, { ...internet({ [START]: page('hi') }), lookup: never, timeoutMs: 80 }),
  ]);
  const took = Date.now() - began;
  return took < 1000 ? same(out.map((o) => o.reason), ['retry', 'retry', 'retry']) : `took ${took} ms`;
});
await check('the time limit covers all redirects together, not each one', async () => {
  const slow = (to) => async () => { await wait(60); return goTo(to)(); };
  const net = internet({ [START]: slow('/1'), 'https://x.com/1': slow('/2'), 'https://x.com/2': page('hi') });
  return same(await openLink(START, { ...net, timeoutMs: 90 }), { ok: false, reason: 'retry' });
});

// ---------------------------------------------------------------------
// B. Reading calendars
//    The window is Sunday March 7 → Monday March 22, 2027, Toronto time. Clocks go forward
//    on March 14, so 10:00 is 15:00 UTC before it and 14:00 UTC after it.
// ---------------------------------------------------------------------
const KEY = 'link:test';
const WINDOW = { from: new Date('2027-03-07T05:00:00Z'), to: new Date('2027-03-22T04:00:00Z'), timeZone: 'America/Toronto', calendarKey: KEY };
const sample = (name) => readFileSync(new URL(`./calendars/${name}.ics`, import.meta.url), 'utf8');
const read = (text, more = {}) => readCalendar(ICAL, text, { ...WINDOW, ...more });
const cal = (...lines) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR', ''].join('\r\n');
const event = (...lines) => ['BEGIN:VEVENT', 'UID:e1', 'SUMMARY:Thing', ...lines, 'END:VEVENT'].join('\r\n');
// "Gym 03-08T23:00" for each event: easy to compare.
const brief = (r) => (r.ok ? r.events.map((e) => `${e.title} ${e.start.slice(5, 16)}`) : r.reason);
// "2027-03-16#0": the end of a repeat's key.
const tail = (e) => e.sourceKey.split('@')[1];

await check('Google: repeats keep their local time when the clocks change; the moved one shows once, at its new time; the cancelled one and the EXDATE don\'t show', async () =>
  same(brief(await read(sample('google'))), [
    'Gym 03-08T23:00', 'Chem lab 03-09T15:00', 'Lunch, maybe 03-10T17:00', 'Gym 03-15T22:00', 'Chem lab (moved) 03-17T19:00',
  ]));
await check('the moved repeat keeps the key of its original day', async () => {
  const { events } = await read(sample('google'));
  const [normal, moved] = [events[1], events[4]];
  return same([tail(moved), moved.sourceKey.split('@')[0] === normal.sourceKey.split('@')[0]], ['2027-03-16#0', true]);
});
await check('keys look like link:<calendar>:<32 hex>, plus @day#n for repeats only', async () => {
  const { events } = await read(sample('google'));
  return (/^link:test:[0-9a-f]{32}@2027-03-08#0$/.test(events[0].sourceKey) && /^link:test:[0-9a-f]{32}$/.test(events[2].sourceKey)) ||
    `${events[0].sourceKey} / ${events[2].sourceKey}`;
});
await check('ends are right too (90 minutes, also for the moved one)', async () => {
  const { events } = await read(sample('google'));
  return same([events[1].end, events[4].end], ['2027-03-09T16:30:00.000Z', '2027-03-17T20:30:00.000Z']);
});
await check('Google name; no colour in the file → grey', async () => {
  const r = await read(sample('google'));
  return same([r.name, r.color], ['Classes', '#9A9DA5']);
});
await check('Apple: name (with a comma), colour (the last pair is see-through-ness), all-day marked, duration instead of an end', async () => {
  const r = await read(sample('apple'));
  return same([r.name, r.color, r.events.map((e) => [e.allDay, e.start, e.end])], ['Home, mostly', '#1BADF8', [
    [true, '2027-03-10T05:00:00.000Z', '2027-03-11T05:00:00.000Z'],
    [false, '2027-03-12T19:00:00.000Z', '2027-03-12T20:30:00.000Z'],
    [false, '2027-03-19T13:00:00.000Z', '2027-03-19T13:30:00.000Z'],
  ]]);
});
await check('2+ attendees → has guests; 1 or none → not', async () =>
  same((await read(sample('apple'))).events.map((e) => e.hasGuests), [false, true, false]));
await check('Outlook: "Eastern Standard Time" is Toronto/New York time, a time with no zone is read in the person\'s, STATUS:CANCELLED is left out', async () =>
  same(brief(await read(sample('outlook'))), ['Seminar 03-09T14:00', 'Study hall 03-12T01:00', 'Seminar (late) 03-16T16:00']));
await check('Outlook: a moved repeat whose original time is written in UTC still replaces the right one', async () =>
  same((await read(sample('outlook'))).events.filter((e) => e.title.startsWith('Sem')).map(tail), ['2027-03-09#0', '2027-03-16#0']));
await check('a time with no zone, read in Tokyo', async () =>
  same(brief(await read(sample('outlook'), { timeZone: 'Asia/Tokyo' }))[1], 'Study hall 03-11T11:00'));
await check('the same file read in Toronto and in Tokyo: exactly the same keys', async () => {
  const keys = async (name, timeZone) => (await read(sample(name), { timeZone })).events.map((e) => e.sourceKey).sort();
  for (const name of ['google', 'apple', 'outlook']) {
    const [a, b] = [await keys(name, 'America/Toronto'), await keys(name, 'Asia/Tokyo')];
    if (a.length === 0 || JSON.stringify(a) !== JSON.stringify(b)) return `${name}: ${a} / ${b}`;
  }
  return true;
});

await check('cut off halfway (no END:VCALENDAR): retry, never "fewer events"', async () => {
  const whole = sample('google');
  const cuts = [0.3, 0.6, 0.9].map((part) => whole.slice(0, Math.floor(whole.length * part)));
  cuts.push(whole.trimEnd().slice(0, -1), whole.replace(/END:VCALENDAR\s*$/, ''));
  return same((await Promise.all(cuts.map((c) => read(c)))).map((r) => r.reason), cuts.map(() => 'retry'));
});
await check('a web page, a PDF, an empty answer: not a calendar', async () =>
  same((await Promise.all(['<!doctype html><html>BEGIN:VCALENDAR</html>', '%PDF-1.7', '', '{"a":1}'].map((t) => read(t)))).map((r) => r.reason),
    ['notCalendar', 'notCalendar', 'notCalendar', 'notCalendar']));
await check('an empty but complete calendar: fine, no events, "My calendar"', async () =>
  same(await read(cal()), { ok: true, name: 'My calendar', color: '#9A9DA5', events: [] }));
await check('a name that\'s an email address isn\'t used; a long one is cut to 80', async () =>
  same([(await read(cal('X-WR-CALNAME:sam@example.com'))).name, (await read(cal(`X-WR-CALNAME:${'🦊'.repeat(90)}`))).name],
    ['My calendar', '🦊'.repeat(80)]));
await check('a line that makes no sense: retry (never quietly skipped)', async () =>
  same((await read(cal(event('DTSTART:20270310T100000Z', 'DTEND:20270310T110000Z'), 'what is this'))).reason, 'retry'));

const HOUR = ['DTSTART;TZID=America/Toronto:20270309T100000', 'DTEND;TZID=America/Toronto:20270309T110000'];
await check('several EXDATEs in one line, and one written as a whole day', async () =>
  same(brief(await read(cal(event(...HOUR, 'RRULE:FREQ=DAILY;COUNT=6', 'EXDATE;TZID=America/Toronto:20270310T100000,20270312T100000', 'EXDATE;VALUE=DATE:20270313')))),
    ['Thing 03-09T15:00', 'Thing 03-11T15:00', 'Thing 03-14T14:00']));
await check('extra dates (RDATE) are repeats too', async () =>
  same(brief(await read(cal(event(...HOUR, 'RDATE;TZID=America/Toronto:20270318T120000')))), ['Thing 03-09T15:00', 'Thing 03-18T16:00']));
await check('every other week, started years ago: the right weeks', async () =>
  // 2020-01-07 is a Tuesday; 374 weeks later is 2027-03-09.
  same(brief(await read(cal(event('DTSTART;TZID=America/Toronto:20200107T100000', 'DTEND;TZID=America/Toronto:20200107T110000', 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=TU')))),
    ['Thing 03-09T15:00']));
await check('monthly and yearly repeats that began long ago: the right days (2nd Tuesday; March 10)', async () =>
  same(brief(await read(cal(
    event('DTSTART:20010109T100000Z', 'DTEND:20010109T110000Z', 'RRULE:FREQ=MONTHLY;INTERVAL=2;BYDAY=2TU'),
    event('DTSTART:19030310T100000Z', 'DTEND:19030310T110000Z', 'RRULE:FREQ=YEARLY'),
    event('DTSTART:20010213T100000Z', 'DTEND:20010213T110000Z', 'RRULE:FREQ=MONTHLY;INTERVAL=2;BYDAY=2TU'),
  ))), ['Thing 03-09T10:00', 'Thing 03-10T10:00']));
await check('the last repeat isn\'t lost when UNTIL is in UTC and the zone is ahead of it (Tokyo)', async () =>
  same(brief(await read(cal(event('DTSTART;TZID=Asia/Tokyo:20270309T080000', 'DTEND;TZID=Asia/Tokyo:20270309T090000', 'RRULE:FREQ=DAILY;UNTIL=20270310T230000Z')))),
    ['Thing 03-08T23:00', 'Thing 03-09T23:00', 'Thing 03-10T23:00']));
await check('a repeat moved in from outside the window shows; one moved out doesn\'t', async () => {
  const series = event('DTSTART;TZID=America/Toronto:20270105T100000', 'DTEND;TZID=America/Toronto:20270105T110000', 'RRULE:FREQ=WEEKLY');
  const move = (from, to) => event(`RECURRENCE-ID;TZID=America/Toronto:${from}T100000`, `DTSTART;TZID=America/Toronto:${to}T100000`, `DTEND;TZID=America/Toronto:${to}T110000`);
  const r = await read(cal(series, move('20270406', '20270310'), move('20270309', '20270501')));
  return same([brief(r), r.events.map(tail)], [['Thing 03-10T15:00', 'Thing 03-16T14:00'], ['2027-04-06#0', '2027-03-16#0']]);
});
await check('the same changed repeat listed twice shows once, as the last one says', async () => {
  const series = event(...HOUR, 'RRULE:FREQ=WEEKLY;COUNT=1');
  const to = (hour) => event('RECURRENCE-ID;TZID=America/Toronto:20270309T100000', `DTSTART:20270309T${hour}0000Z`, `DTEND:20270309T${hour}3000Z`);
  return same([brief(await read(cal(series, to(17), to(18)))), brief(await read(cal(to(17), to(18))))], [['Thing 03-09T18:00'], ['Thing 03-09T18:00']]);
});
await check('one repeat you were invited to, without its series', async () => {
  const r = await read(cal(event('RECURRENCE-ID;TZID=America/Toronto:20270309T100000', ...HOUR)));
  return same([brief(r), r.events.map(tail)], [['Thing 03-09T15:00'], ['2027-03-09#0']]);
});
await check('twice a day: #0 and #1; excluding the first doesn\'t rename the second', async () => {
  const twice = [...HOUR, 'RRULE:FREQ=DAILY;COUNT=2;BYHOUR=10,15'];
  const all = await read(cal(event(...twice)));
  const one = await read(cal(event(...twice, 'EXDATE;TZID=America/Toronto:20270309T100000')));
  return same([all.events.map(tail), one.events.map(tail)], [['2027-03-09#0', '2027-03-09#1'], ['2027-03-09#1']]);
});
await check('a zone the file defines itself (UTC+3, an unknown name)', async () =>
  same(brief(await read(cal('BEGIN:VTIMEZONE', 'TZID:Customized Time Zone', 'BEGIN:STANDARD', 'DTSTART:16010101T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0300', 'END:STANDARD', 'END:VTIMEZONE',
    event('DTSTART;TZID=Customized Time Zone:20270310T100000', 'DTEND;TZID=Customized Time Zone:20270310T110000')))), ['Thing 03-10T07:00']));
await check('a zone the file names but leaves empty: read by its name', async () =>
  same(brief(await read(cal('BEGIN:VTIMEZONE', 'TZID:Asia/Tokyo', 'END:VTIMEZONE',
    event('DTSTART;TZID=Asia/Tokyo:20270310T100000', 'DTEND;TZID=Asia/Tokyo:20270310T110000')))), ['Thing 03-10T01:00']));
await check('two different events sharing one UID: both show, with different keys', async () => {
  const r = await read(cal(event(...HOUR), event('DTSTART:20270310T100000Z', 'DTEND:20270310T110000Z')));
  return same([r.events.length, new Set(r.events.map((e) => e.sourceKey)).size], [2, 2]);
});
await check('no end, or an end before the start: left out (Android does the same)', async () =>
  same(brief(await read(cal(event('DTSTART:20270310T100000Z'), event('DTSTART:20270310T100000Z', 'DTEND:20270310T090000Z')))), []));
await check('an event that began before the window and is still going shows; one that ended exactly at its start doesn\'t', async () =>
  same(brief(await read(cal(event('DTSTART:20270307T040000Z', 'DTEND:20270307T060000Z'), event('DTSTART:20270307T040000Z', 'DTEND:20270307T050000Z')))), ['Thing 03-07T04:00']));
await check('at most 500 events, the soonest ones, and all-day ones don\'t use up the room', async () => {
  const days = Array.from({ length: 300 }, (_, i) => ['BEGIN:VEVENT', `UID:d${i}`, 'DTSTART;VALUE=DATE:20270308', 'END:VEVENT'].join('\r\n'));
  const r = await read(cal(...days, event('DTSTART:20270308T000000Z', 'DTEND:20270308T000500Z', 'RRULE:FREQ=MINUTELY;INTERVAL=10;COUNT=600')));
  return same([r.events.length, r.events.filter((e) => e.allDay).length, r.events.at(-1).start], [500, 0, '2027-03-11T11:10:00.000Z']);
});

// Files made to keep the server busy forever.
const hostile = {
  'every second since 1990': cal(event('DTSTART:19900101T000000Z', 'DTEND:19900101T000001Z', 'RRULE:FREQ=SECONDLY')),
  'every second, but only on February 30': cal(event('DTSTART:20270101T000000Z', 'DTEND:20270101T000001Z', 'RRULE:FREQ=SECONDLY;BYMONTH=2;BYMONTHDAY=30')),
  'every 2 billion days': cal(event('DTSTART:20270101T000000Z', 'DTEND:20270101T010000Z', 'RRULE:FREQ=DAILY;COUNT=9;INTERVAL=2000000000')),
  '300 yearly events on a day that never comes (the first Monday of April, if it\'s the 15th)': cal(...Array.from({ length: 300 }, () => event('DTSTART:20270101T000000Z', 'DTEND:20270101T010000Z', 'RRULE:FREQ=YEARLY;BYMONTH=4;BYDAY=1MO;BYMONTHDAY=15'))),
  'a time zone that changes every second': cal('BEGIN:VTIMEZONE', 'TZID:Bad', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0300', 'RRULE:FREQ=SECONDLY', 'END:STANDARD', 'END:VTIMEZONE',
    event('DTSTART;TZID=Bad:20270310T100000', 'DTEND;TZID=Bad:20270310T110000')),
};
for (const [what, text] of Object.entries(hostile)) {
  await check(`${what}: retry within 2 seconds`, async () => {
    const began = Date.now();
    const r = await read(text);
    const took = Date.now() - began;
    return took < 2000 ? same(r.reason, 'retry') : `took ${took} ms`;
  });
}
const many = (n, make) => cal(...Array.from({ length: n }, (_, i) => make(i)));
const slowOnes = {
  '20,000 events in a zone the file never explains': many(20000, (i) => event(...HOUR).replace('UID:e1', `UID:z${i}`)),
  '8,000 events that each bring their own zone': many(8000, (i) =>
    ['BEGIN:VTIMEZONE', `TZID:Z${i}`, 'BEGIN:STANDARD', 'DTSTART:20000101T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0300', 'END:STANDARD', 'END:VTIMEZONE',
      event(`DTSTART;TZID=Z${i}:20270310T100000`, `DTEND;TZID=Z${i}:20270310T110000`).replace('UID:e1', `UID:z${i}`)].join('\r\n')),
  '3,000 changed repeats, all from one day': many(3000, (i) =>
    event(`RECURRENCE-ID:20270309T${new Date(i * 1000).toISOString().slice(11, 19).replaceAll(':', '')}Z`, ...HOUR)),
};
for (const [what, text] of Object.entries(slowOnes)) {
  await check(`${what}: read in under a second`, async () => {
    const began = Date.now();
    const r = await read(text);
    const took = Date.now() - began;
    return (r.ok && r.events.length === 500 && took < 1000) || `${r.reason ?? r.events.length}, ${took} ms`;
  });
}
await check('a big but honest calendar isn\'t mistaken for one (400 weekly and daily repeats since 2010, 5,000 old events), under a second', async () => {
  const lots = [];
  for (let i = 0; i < 400; i++) {
    lots.push(['BEGIN:VEVENT', `UID:r${i}`, 'DTSTART;TZID=America/Toronto:20100104T100000', 'DTEND;TZID=America/Toronto:20100104T110000',
      i % 2 ? 'RRULE:FREQ=DAILY' : 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE', 'END:VEVENT'].join('\r\n'));
  }
  for (let i = 0; i < 5000; i++) lots.push(['BEGIN:VEVENT', `UID:o${i}`, 'DTSTART:20150104T100000Z', 'DTEND:20150104T110000Z', 'END:VEVENT'].join('\r\n'));
  const began = Date.now();
  const r = await read(cal(...lots));
  const took = Date.now() - began;
  return r.ok && r.events.length === 500 && took < 1000 ? true : `${r.reason ?? r.events.length}, ${took} ms`;
});

// ---------------------------------------------------------------------
// C. What the app may ask, and what it gets back
// ---------------------------------------------------------------------
const NOW = new Date('2027-03-10T12:00:00Z');
const DATES = { timeZone: 'America/Toronto', from: '2027-03-07T05:00:00.000Z', to: '2027-03-22T04:00:00.000Z' };
const LINK = 'https://x.com/secret-abc.ics';
const parse = (body) => parseRequest(body, NOW);

await check('accepts check, add (with or without a name) and read', () => {
  const all = [{ action: 'check', link: LINK, ...DATES }, { action: 'add', link: LINK, ...DATES }, { action: 'add', link: LINK, name: 'Mine', ...DATES }, { action: 'read', ...DATES }];
  return same(all.map((b) => parse(b)?.action), ['check', 'add', 'add', 'read']);
});
for (const [what, body] of Object.entries({
  'no body': null,
  'a list': [],
  'an unknown action': { action: 'delete', ...DATES },
  'an extra field (someone else\'s id)': { action: 'read', userId: 'x', ...DATES },
  'a link when reading (saved links only)': { action: 'read', link: LINK, ...DATES },
  'a name when checking': { action: 'check', link: LINK, name: 'x', ...DATES },
  'no link': { action: 'check', ...DATES },
  'a link that isn\'t text': { action: 'check', link: 5, ...DATES },
  'a made-up time zone': { action: 'read', ...DATES, timeZone: 'Mars/Base' },
  'a date that isn\'t one': { action: 'read', ...DATES, from: 'soon' },
  'an end before the start': { action: 'read', ...DATES, from: DATES.to, to: DATES.from },
  'over 16 days': { action: 'read', ...DATES, to: '2027-03-24T05:00:00.000Z' },
  'starting over 8 days from now': { action: 'read', ...DATES, from: '2027-03-19T00:00:00.000Z' },
  'starting over 8 days ago': { action: 'read', ...DATES, from: '2027-03-01T00:00:00.000Z', to: '2027-03-10T00:00:00.000Z' },
})) await check(`refuses ${what}`, () => same(parse(body), null));

// A pretend server: `files` is what each link holds, `saved` what's in the database.
function server({ files = {}, saved = [], dbSays = 'ok' } = {}) {
  const added = [];
  const opened = [];
  return {
    added,
    opened,
    open: async (link) => { opened.push(link); return files[link] ?? { ok: false, reason: 'retry' }; },
    readFile: (text, options) => readCalendar(ICAL, text, options),
    addLink: async (row) => { added.push(row); return dbSays; },
    savedLinks: async () => saved,
    newId: () => 'ID',
  };
}
const good = { ok: true, text: sample('google') };
const ask = (body, srv) => answer(parse({ ...DATES, ...body }), srv);

await check('check: name, colour and how many events will show (all-day ones aren\'t counted); saves nothing', async () => {
  const srv = server({ files: { [LINK]: { ok: true, text: sample('apple') } } });
  return same([await ask({ action: 'check', link: LINK }, srv), srv.added], [{ ok: true, name: 'Home, mostly', color: '#1BADF8', count: 2 }, []]);
});
await check('check: not a link → badLink, and nothing gets opened', async () => {
  const srv = server();
  return same([await ask({ action: 'check', link: 'hello' }, srv), srv.opened], [{ ok: false, reason: 'badLink' }, []]);
});
await check('check: gone, retry and notCalendar are passed on', async () => {
  const out = [];
  for (const file of [{ ok: false, reason: 'gone' }, { ok: false, reason: 'retry' }, { ok: true, text: '<html>' }]) {
    out.push((await ask({ action: 'check', link: LINK }, server({ files: { [LINK]: file } }))).reason);
  }
  return same(out, ['gone', 'retry', 'notCalendar']);
});
await check('add: saves the tidied link with the file\'s name and colour, answers only the key', async () => {
  const srv = server({ files: { [LINK]: good } });
  return same([await ask({ action: 'add', link: ' webcal://x.com/secret-abc.ics' }, srv), srv.added],
    [{ ok: true, key: 'link:ID' }, [{ key: 'link:ID', name: 'Classes', color: '#9A9DA5', url: LINK }]]);
});
await check('add: your own name wins, tidied and cut to 80; an empty one doesn\'t', async () => {
  const names = [];
  for (const name of ['  My\nclasses ', 'x'.repeat(100), '   ']) {
    const srv = server({ files: { [LINK]: good } });
    await ask({ action: 'add', link: LINK, name }, srv);
    names.push(srv.added[0].name);
  }
  return same(names, ['My classes', 'x'.repeat(80), 'Classes']);
});
await check('add: iCloud links are marked "apple"; a site only pretending to be iCloud isn\'t', async () => {
  const keys = [];
  for (const host of ['p12-caldav.icloud.com', 'icloud.com', 'icloud.com.evil.net', 'noticloud.com']) {
    const link = `https://${host}/a`;
    keys.push((await ask({ action: 'add', link }, server({ files: { [link]: good } }))).key);
  }
  return same(keys, ['link:apple-ID', 'link:apple-ID', 'link:ID', 'link:ID']);
});
await check('add: a broken link is never saved', async () => {
  const srv = server({ files: { [LINK]: { ok: true, text: '<html>' } } });
  return same([await ask({ action: 'add', link: LINK }, srv), srv.added], [{ ok: false, reason: 'notCalendar' }, []]);
});
await check('add: the database\'s "duplicate", "full" and "no_suite"', async () => {
  const out = [];
  for (const dbSays of ['duplicate', 'full', 'no_suite']) out.push(await ask({ action: 'add', link: LINK }, server({ files: { [LINK]: good }, dbSays })));
  return same(out.map((o) => o.reason), ['duplicate', 'full', 'noSuite']);
});
const saved = ['a', 'b', 'c', 'd', 'e'].map((x) => ({ calendar_key: `link:${x}`, url: `https://x.com/secret-${x}` }));
const mixed = () => server({ saved, files: {
  'https://x.com/secret-a': good,
  'https://x.com/secret-b': { ok: false, reason: 'gone' },
  'https://x.com/secret-c': { ok: true, text: '<html>' },
  'https://x.com/secret-d': { ok: false, reason: 'retry' },
  'https://x.com/secret-e': { ok: true, text: cal() },
} });
await check('read: each link on its own: ok, stopped (gone / not a calendar), retry, and an empty one is ok', async () => {
  const r = await ask({ action: 'read' }, mixed());
  return same(r.calendars.map((c) => [c.key, c.status, c.events.length]),
    [['link:a', 'ok', 5], ['link:b', 'stopped', 0], ['link:c', 'stopped', 0], ['link:d', 'retry', 0], ['link:e', 'ok', 0]]);
});
await check('read: keys start with their own calendar\'s key', async () => {
  const r = await ask({ action: 'read' }, mixed());
  return r.calendars[0].events.every((e) => e.sourceKey.startsWith('link:a:')) || r.calendars[0].events[0].sourceKey;
});
await check('read: one link crashing doesn\'t take the others down', async () => {
  const srv = mixed();
  const open = srv.open;
  srv.open = async (link) => { if (link.endsWith('b')) throw new Error('boom'); return open(link); };
  return same((await ask({ action: 'read' }, srv)).calendars.map((c) => c.status), ['ok', 'retry', 'stopped', 'retry', 'ok']);
});
await check('read: no saved links → an empty list', async () => same(await ask({ action: 'read' }, server()), { ok: true, calendars: [] }));
await check('no answer ever contains a link', async () => {
  const answers = [await ask({ action: 'read' }, mixed())];
  for (const action of ['check', 'add']) {
    for (const file of [good, { ok: false, reason: 'gone' }, { ok: true, text: '<html>' }]) {
      answers.push(await ask({ action, link: LINK }, server({ files: { [LINK]: file } })));
    }
  }
  return (answers.length === 7 && answers.every((a) => typeof a.ok === 'boolean') && !JSON.stringify(answers).includes('secret')) || JSON.stringify(answers);
});

// ---------------------------------------------------------------------
const fails = results.filter((r) => r.verdict === 'FAIL').length;
for (const r of results) console.log(`${r.verdict}  ${String(r.n).padStart(3)}  ${r.label}${r.details ? `\n          → ${r.details}` : ''}`);
console.log(fails === 0 ? `\nPASS  all ${results.length} checks` : `\nFAIL  ${fails} of ${results.length} checks failed`);
process.exit(fails === 0 ? 0 : 1);
