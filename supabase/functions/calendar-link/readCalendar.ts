// =====================================================================
// den. — supabase/functions/calendar-link/readCalendar.ts
//
// Turns a calendar file (.ics) into the events inside a window of about two weeks.
//
// THE RULE THAT MATTERS: never quietly leave events out. The app deletes saved events that
// aren't in the answer, so a file that's cut off, broken or too much work answers "retry",
// and nothing changes.
//
// THE KEY (sourceKey) is how the next import recognises the same event, so a rename made in
// den. sticks:   link:<calendar id>:<32 letters made from the event's own id>
// and for each repeat of a series, also:   @<original day>#<n>
//   - The original day is the date written in the file. It's never converted to the person's
//     time zone, so a phone in Toronto and a laptop in Tokyo get the same key.
//   - A repeat that was moved keeps its original day, so it keeps its key.
//   - n counts the repeats on that day (0 for the first).
//
// ical.js reads the file and works out repeat rules. The rest (UNTIL, EXDATE, moved repeats,
// time zones) is done here. ICAL is handed in, because Node's tests and Supabase's servers
// import it differently. No Deno-only features in this file, and nothing in here logs:
// ical.js puts lines of the calendar in its error messages.
// =====================================================================

const MAX_EVENTS = 500; // the database's limit per person (0027)
const MAX_TEXT = 80; // for names and titles, also the database's
const MAX_STEPS = 50_000; // repeat steps per file
const NO_COLOR = '#9A9DA5'; // "out" grey, same as phoneRead.ts
const DAY = 86_400_000;

export type LinkEvent = {
  sourceKey: string;
  title: string;
  start: string; // ISO, like "2027-03-09T15:00:00.000Z"
  end: string;
  allDay: boolean;
  hasGuests: boolean;
};
export type ReadOptions = { from: Date; to: Date; timeZone: string; calendarKey: string };
export type CalendarRead =
  | { ok: true; name: string; color: string; events: LinkEvent[] }
  | { ok: false; reason: 'notCalendar' | 'retry' };

// deno-lint-ignore no-explicit-any
type Any = any; // ical.js objects

export async function readCalendar(ICAL: Any, text: string, options: ReadOptions): Promise<CalendarRead> {
  const file = text.replace(/^\uFEFF/, '').trim();
  if (!/^BEGIN:VCALENDAR\s/i.test(file)) return { ok: false, reason: 'notCalendar' };
  if (!/\nEND:VCALENDAR$/i.test(file)) return { ok: false, reason: 'retry' }; // cut off halfway
  try {
    return await readWhole(ICAL, file, options);
  } catch {
    return { ok: false, reason: 'retry' }; // broken, or too much work
  }
}

// An event found in the window. Its key is finished at the very end (hashing takes time).
type Found = { uid: string; suffix: string; title: string; start: number; end: number; allDay: boolean; hasGuests: boolean };

async function readWhole(ICAL: Any, file: string, options: ReadOptions): Promise<CalendarRead> {
  const parsed = ICAL.parse(file);
  // Usually one calendar; a file may hold several, one after the other.
  const calendars: Any[] = (typeof parsed[0] === 'string' ? [parsed] : parsed).map((c: Any) => new ICAL.Component(c));
  const Steps = countedIterator(ICAL, MAX_STEPS);

  const found: Found[] = [];
  for (const calendar of calendars) findEvents(ICAL, Steps, calendar, options, found);

  // Soonest first. All-day events only get the room that's left: den. doesn't show them.
  found.sort((a, b) => a.start - b.start || (a.uid + a.suffix < b.uid + b.suffix ? -1 : 1));
  const timed = found.filter((e) => !e.allDay).slice(0, MAX_EVENTS);
  const allDay = found.filter((e) => e.allDay).slice(0, MAX_EVENTS - timed.length);
  const kept = [...timed, ...allDay].sort((a, b) => a.start - b.start);

  const hashes = new Map<string, string>();
  for (const { uid } of kept) if (!hashes.has(uid)) hashes.set(uid, await shortHash(uid));

  return {
    ok: true,
    name: calendarName(calendars[0]?.getFirstPropertyValue('x-wr-calname')),
    color: calendarColor(calendars[0]?.getFirstPropertyValue('x-apple-calendar-color')),
    events: kept.map((e) => ({
      sourceKey: `${options.calendarKey}:${hashes.get(e.uid)}${e.suffix}`,
      title: e.title,
      start: new Date(e.start).toISOString(),
      end: new Date(e.end).toISOString(),
      allDay: e.allDay,
      hasGuests: e.hasGuests,
    })),
  };
}

// ---------------------------------------------------------------------
// Times. `wall` is what a clock on the wall says there, as a number (as if it were UTC).
// ---------------------------------------------------------------------
type Zone = (wall: number) => number; // how far that wall clock is ahead of UTC, in ms
type When = { wall: number; isDate: boolean; zone: Zone };

const utc: Zone = () => 0;
const instant = (when: When, wall = when.wall) => wall - when.zone(wall);
const wallOf = (t: Any) => Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second);
const dayOf = (wall: number) => new Date(wall).toISOString().slice(0, 10);

function timeFromWall(ICAL: Any, wall: number, isDate: boolean): Any {
  const d = new Date(wall);
  const date = { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
  const clock = { hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds() };
  return new ICAL.Time({ ...date, ...(isDate ? {} : clock), isDate }, ICAL.Timezone.localTimezone);
}

// A zone by its name ("America/Toronto"), or null if there's no such zone.
function namedZone(name: string): Zone | null {
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: name, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    });
  } catch {
    return null;
  }
  const known = new Map<number, number>(); // offsets only change on a quarter hour
  const offsetAt = (moment: number) => {
    const quarter = Math.floor(moment / 900_000);
    let offset = known.get(quarter);
    if (offset === undefined) {
      const p = Object.fromEntries(format.formatToParts(quarter * 900_000).map((x) => [x.type, Number(x.value)]));
      offset = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - quarter * 900_000;
      known.set(quarter, offset);
    }
    return offset;
  };
  return (wall) => offsetAt(wall - offsetAt(wall));
}

// Outlook has its own names. Its files nearly always explain them, this is for when they don't.
const WINDOWS_ZONES: Record<string, string> = {
  'Hawaiian Standard Time': 'Pacific/Honolulu',
  'Alaskan Standard Time': 'America/Anchorage',
  'Pacific Standard Time': 'America/Los_Angeles',
  'US Mountain Standard Time': 'America/Phoenix',
  'Mountain Standard Time': 'America/Denver',
  'Central Standard Time': 'America/Chicago',
  'Canada Central Standard Time': 'America/Regina',
  'Eastern Standard Time': 'America/New_York',
  'Atlantic Standard Time': 'America/Halifax',
  'Newfoundland Standard Time': 'America/St_Johns',
  'E. South America Standard Time': 'America/Sao_Paulo',
  'GMT Standard Time': 'Europe/London',
  'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'W. Europe Standard Time': 'Europe/Berlin',
  'Central Europe Standard Time': 'Europe/Budapest',
  'Central European Standard Time': 'Europe/Warsaw',
  'Romance Standard Time': 'Europe/Paris',
  'GTB Standard Time': 'Europe/Bucharest',
  'FLE Standard Time': 'Europe/Kiev',
  'Turkey Standard Time': 'Europe/Istanbul',
  'Israel Standard Time': 'Asia/Jerusalem',
  'Arab Standard Time': 'Asia/Riyadh',
  'Arabian Standard Time': 'Asia/Dubai',
  'India Standard Time': 'Asia/Kolkata',
  'SE Asia Standard Time': 'Asia/Bangkok',
  'China Standard Time': 'Asia/Shanghai',
  'Singapore Standard Time': 'Asia/Singapore',
  'Tokyo Standard Time': 'Asia/Tokyo',
  'Korea Standard Time': 'Asia/Seoul',
  'AUS Eastern Standard Time': 'Australia/Sydney',
  'New Zealand Standard Time': 'Pacific/Auckland',
};

// ---------------------------------------------------------------------
// Repeats, with a limit. One nasty rule ("every second, but only on February 30") can keep
// ical.js busy forever INSIDE a single step, so its inner loops are what gets counted.
// ---------------------------------------------------------------------
function countedIterator(ICAL: Any, limit: number): Any {
  let left = limit;
  const spend = (steps: number) => {
    left -= steps;
    if (left < 0) throw new Error('too many steps');
  };
  return class extends ICAL.RecurIterator {
    check_contracting_rules() {
      spend(1);
      return super.check_contracting_rules();
    }
    increment_monthday(days: number) {
      spend(Math.ceil(days / 7));
      return super.increment_monthday(days);
    }
    increment_month() {
      spend(1);
      return super.increment_month();
    }
    increment_year(years: number) {
      spend(1);
      return super.increment_year(years);
    }
  };
}

// A series from years ago would use up all its steps just getting to today. So start closer,
// a whole number of rounds later, which lands on the same days.
function jumpAhead(rule: Any, wall: number, target: number): number {
  if (rule.count || wall >= target) return wall; // "10 times" has to be counted from the start
  if (rule.freq === 'DAILY' || rule.freq === 'WEEKLY') {
    const round = rule.interval * (rule.freq === 'WEEKLY' ? 7 : 1) * DAY;
    return wall + Math.floor((target - wall) / round) * round;
  }
  if (rule.freq === 'MONTHLY' || rule.freq === 'YEARLY') {
    // Yearly: rounds of 4 years, so February 29 stays February 29. Monthly: whole years are enough.
    const start = new Date(wall);
    const years = new Date(target).getUTCFullYear() - 1 - start.getUTCFullYear();
    const round = (rule.freq === 'YEARLY' ? 4 : 1) * rule.interval;
    const later = new Date(wall);
    later.setUTCFullYear(start.getUTCFullYear() + Math.max(0, Math.floor(years / round)) * round);
    return later.getUTCDate() === start.getUTCDate() ? later.getTime() : wall;
  }
  return wall;
}

// ---------------------------------------------------------------------
// One calendar
// ---------------------------------------------------------------------
function findEvents(ICAL: Any, Steps: Any, calendar: Any, options: ReadOptions, found: Found[]) {
  const from = options.from.getTime();
  const to = options.to.getTime();
  const theirZone = namedZone(options.timeZone) ?? utc;

  rememberZones(ICAL, calendar);
  const zones = new Map<string, Zone>();
  const zoneFor = (tzid: string): Zone => {
    let zone = zones.get(tzid);
    if (!zone) {
      zone = fileZone(ICAL, Steps, calendar, tzid) ?? namedZone(tzid) ?? namedZone(WINDOWS_ZONES[tzid] ?? '?') ?? theirZone;
      zones.set(tzid, zone);
    }
    return zone;
  };
  const when = (prop: Any, value: Any = prop.getFirstValue()): When => {
    const isUtc = value.zone === ICAL.Timezone.utcTimezone;
    const tzid = prop.getParameter('tzid');
    const zone = value.isDate ? theirZone : isUtc ? utc : tzid ? zoneFor(String(tzid)) : theirZone;
    return { wall: wallOf(value), isDate: value.isDate, zone };
  };

  // Start and end. `length` is how long it lasts: on the wall for whole days, else in real time.
  const timesOf = (event: Any): { start: When; wallEnd: number; end: () => number } | null => {
    const startProp = event.getFirstProperty('dtstart');
    if (!startProp) return null;
    const start = when(startProp);
    const endProp = event.getFirstProperty('dtend');
    if (endProp) {
      const end = when(endProp);
      return { start, wallEnd: end.wall, end: () => instant(end) };
    }
    const duration = event.getFirstPropertyValue('duration');
    const ms = duration ? duration.toSeconds() * 1000 : start.isDate ? DAY : 0;
    return { start, wallEnd: start.wall + ms, end: () => (start.isDate ? instant(start, start.wall + ms) : instant(start) + ms) };
  };

  // Near enough the window to be worth working out exactly (no zone is 2 days off).
  const maybeInside = (wallStart: number, wallEnd: number) => wallEnd > from - 2 * DAY && wallStart < to + 2 * DAY;

  const taken = new Set<string>();
  const keep = (event: Any, uid: string, suffix: string, start: number, end: number, allDay: boolean) => {
    if (end <= start || end <= from || start >= to || taken.has(uid + suffix)) return;
    taken.add(uid + suffix);
    found.push({
      uid, suffix, start, end, allDay,
      title: tidy(event.getFirstPropertyValue('summary')),
      hasGuests: event.getAllProperties('attendee').length >= 2,
    });
  };
  // An event with its own times: a one-off, or a repeat that was changed.
  const keepOwnTimes = (event: Any, uid: string, suffix: string) => {
    if (isCancelled(event)) return;
    const times = timesOf(event);
    if (!times || !maybeInside(times.start.wall, times.wallEnd)) return;
    keep(event, uid, suffix, instant(times.start), times.end(), times.start.isDate);
  };

  // The same UID = one event: the main one, plus one more for each changed repeat.
  const groups = new Map<string, { mains: Any[]; changes: Any[] }>();
  for (const event of calendar.getAllSubcomponents('vevent')) {
    const uid = String(event.getFirstPropertyValue('uid') ?? `no id ${event.getFirstPropertyValue('dtstart')} ${event.getFirstPropertyValue('summary')}`);
    const group = groups.get(uid) ?? { mains: [], changes: [] };
    group[event.hasProperty('recurrence-id') ? 'changes' : 'mains'].push(event);
    groups.set(uid, group);
  }

  for (const [groupUid, { mains, changes }] of groups) {
    const series = mains.find(isRepeating);
    for (const main of mains) {
      // Some school exports give different events the same UID. Their start tells them apart.
      const uid = mains.length === 1 ? groupUid : `${groupUid}\n${main.getFirstPropertyValue('dtstart')}`;
      if (isRepeating(main)) keepRepeats(main, uid, main === series ? changes : []);
      else keepOwnTimes(main, uid, '');
    }
    if (!series) keepLoose(changes, groupUid, null);
  }

  function keepRepeats(main: Any, uid: string, changes: Any[]) {
    const times = timesOf(main);
    if (!times) return keepLoose(changes, uid, null);
    const { start } = times;
    const wallLength = times.wallEnd - start.wall;
    const earliest = from - Math.max(0, wallLength) - 2 * DAY;
    const latest = to + 2 * DAY;

    // 1. Every repeat near the window, as wall times.
    const walls = new Set<number>();
    const add = (wall: number) => {
      if (wall >= earliest && wall <= latest) walls.add(wall);
    };
    const rules = main.getAllProperties('rrule').map((p: Any) => p.getFirstValue());
    if (rules.length === 0) add(start.wall);
    for (const rule of rules) eachRepeat(ICAL, Steps, rule, start, earliest, latest, add);
    for (const prop of main.getAllProperties('rdate')) {
      for (const value of prop.getValues()) {
        const extra = when(prop, value.icalclass === 'icalperiod' ? value.start : value);
        if (extra.wall < earliest - DAY || extra.wall > latest + DAY) continue;
        // Written in the series' own zone, whatever zone the file used for it.
        add(extra.isDate || start.isDate ? extra.wall : wallIn(start.zone, instant(extra)));
      }
    }

    // 2. The days taken out (EXDATE), and the repeats that were changed.
    const outDays = new Set<string>();
    const outMoments = new Set<number>();
    for (const prop of main.getAllProperties('exdate')) {
      for (const value of prop.getValues()) {
        const out = when(prop, value);
        if (out.wall < earliest - DAY || out.wall > latest + DAY) continue;
        if (out.isDate) outDays.add(dayOf(out.wall));
        else outMoments.add(instant(out));
      }
    }
    const changed = byOriginal(changes);

    // 3. Put it together.
    const length = times.end() - instant(start);
    const gone = isCancelled(main);
    const perDay = new Map<string, number>();
    const used = new Set<Any>();
    for (const wall of [...walls].sort((a, b) => a - b)) {
      const day = dayOf(wall);
      const n = perDay.get(day) ?? 0; // counted before anything is taken out, so keys don't shift
      perDay.set(day, n + 1);
      const suffix = `@${day}#${n}`;
      const moment = instant(start, wall);

      const change = changed.get(moment) ?? changed.get(day);
      if (change && !used.has(change)) {
        used.add(change);
        keepOwnTimes(change, uid, suffix);
      } else if (!gone && !outMoments.has(moment) && !outDays.has(day)) {
        const end = start.isDate ? instant(start, wall + wallLength) : moment + length;
        keep(main, uid, suffix, moment, end, start.isDate);
      }
    }
    // 4. Changed repeats whose original day is far from the window (moved into it, maybe).
    keepLoose([...changed.values()].filter((c) => !used.has(c)), uid, start);
  }

  // Changed repeats by the moment (or day) they were first planned for. Listed twice? The last one counts.
  function byOriginal(changes: Any[]): Map<string | number, Any> {
    const map = new Map<string | number, Any>();
    for (const change of changes) {
      const original = when(change.getFirstProperty('recurrence-id'));
      map.set(original.isDate ? dayOf(original.wall) : instant(original), change);
    }
    return map;
  }

  // Changed repeats we have no original for.
  function keepLoose(changes: Any[], uid: string, seriesStart: When | null) {
    const perDay = new Map<string, number>();
    for (const change of byOriginal(changes).values()) {
      const original = when(change.getFirstProperty('recurrence-id'));
      // The day as the series would write it, even if this one is written in UTC.
      const wall = seriesStart && !original.isDate && !seriesStart.isDate ? wallIn(seriesStart.zone, instant(original)) : original.wall;
      const day = dayOf(wall);
      let n = perDay.get(day) ?? 0;
      while (taken.has(`${uid}@${day}#${n}`)) n++;
      perDay.set(day, n + 1);
      keepOwnTimes(change, uid, `@${day}#${n}`);
    }
  }
}

// What the wall clock says at a moment (the other way round from `instant`).
function wallIn(zone: Zone, moment: number): number {
  const guess = moment + zone(moment);
  return moment + zone(guess);
}

function eachRepeat(ICAL: Any, Steps: Any, rule: Any, start: When, earliest: number, latest: number, add: (wall: number) => void) {
  // ical.js finds nothing for "week 12 of the year" rules. Nothing would mean "delete them".
  if (!rule.freq || 'BYWEEKNO' in rule.parts) throw new Error('unknown repeat rule');

  // UNTIL is checked here, not by ical.js, which compares times from different zones as if
  // they were the same one and can lose the last repeat.
  const until = rule.until;
  rule.until = null;
  const untilWall = until ? wallOf(until) : Infinity;
  if (untilWall < earliest - DAY) return; // over long ago
  const isOver = (wall: number) => {
    if (!until) return false;
    if (until.isDate) return dayOf(wall) > dayOf(untilWall);
    if (start.isDate || until.zone !== ICAL.Timezone.utcTimezone) return wall > untilWall;
    return instant(start, wall) > untilWall;
  };

  const first = timeFromWall(ICAL, jumpAhead(rule, start.wall, earliest), start.isDate);
  const repeats = new Steps({ rule, dtstart: first });
  for (let next = repeats.next(); next; next = repeats.next()) {
    const wall = wallOf(next);
    if (wall > latest || (wall >= earliest && isOver(wall))) return;
    add(wall);
  }
}

// ical.js searches the whole file for a time's zone, again for every single time. In a big file
// that takes many seconds, so look them all up once instead.
function rememberZones(ICAL: Any, calendar: Any) {
  const zones = new Map<string, Any>();
  for (const component of calendar.getAllSubcomponents('vtimezone')) {
    const tzid = component.getFirstPropertyValue('tzid');
    if (tzid && !zones.has(tzid)) zones.set(tzid, new ICAL.Timezone({ component, tzid }));
  }
  calendar.getTimeZoneByID = (tzid: string) => zones.get(tzid) ?? null;
}

// The zone as the file itself explains it, or null when it doesn't.
function fileZone(ICAL: Any, Steps: Any, calendar: Any, tzid: string): Zone | null {
  const zone = calendar.getTimeZoneByID(tzid);
  const parts: Any[] = zone?.component?.getAllSubcomponents() ?? [];
  if (!parts.some((p) => p.hasProperty('dtstart') && p.hasProperty('tzoffsetfrom') && p.hasProperty('tzoffsetto'))) return null;
  for (const part of parts) {
    // Clock-change rules are repeat rules too, so they get counted the same way.
    const rule = part.getFirstPropertyValue('rrule');
    if (rule) rule.iterator = (dtstart: Any) => new Steps({ rule, dtstart });
  }
  return (wall) => zone.utcOffset(timeFromWall(ICAL, wall, false)) * 1000;
}

const isRepeating = (event: Any) => event.hasProperty('rrule') || event.hasProperty('rdate');
const isCancelled = (event: Any) => String(event.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED';

// ---------------------------------------------------------------------
// Words, colours, keys
// ---------------------------------------------------------------------

// At most 80 characters, on one line. Array.from counts an emoji as one, like the database does.
export function tidy(text: unknown): string {
  // deno-lint-ignore no-control-regex
  const clean = String(text ?? '').replace(/[\u0000-\u001F\u007F]+/g, ' ').trim();
  return Array.from(clean).slice(0, MAX_TEXT).join('').trim();
}

function calendarName(raw: unknown): string {
  // ical.js doesn't know this line, so it leaves the file's "\," as it is.
  const name = tidy(String(raw ?? '').replace(/\\n/gi, ' ').replace(/\\([\\,;])/g, '$1'));
  // Google names your main calendar after your email address.
  return name && !/^\S+@\S+$/.test(name) ? name : 'My calendar';
}

// Apple adds how see-through it is at the end: "#1BADF8FF" → "#1BADF8".
function calendarColor(raw: unknown): string {
  const hex = String(raw ?? '').trim().match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i)?.[1];
  return hex ? `#${hex.toUpperCase()}` : NO_COLOR;
}

async function shortHash(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash).slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}
