// =====================================================================
// den. — supabase/functions/calendar-link/request.ts
//
// What the app may ask, and what it gets back. Kept apart from the server code (index.ts), so
// supabase/tests/calendar_link_check.mjs can test it in Node with a pretend internet and database.
//   check  open a link, say what's in it. Saves nothing.
//   add    open it again, then save it. The calendar starts as "Not shared".
//   read   open MY saved, shared links and answer with their events, or what went wrong.
// Whose links? Never in the request: that only comes from the caller's login (index.ts).
// A link never goes into an answer, not even into the one for the person who pasted it.
// =====================================================================

import { type CalendarRead, type LinkEvent, type ReadOptions, tidy } from './readCalendar.ts';
import { normalizeLink, type Opened } from './safeOpen.ts';

const DAY = 86_400_000;
const MAX_DAYS = 16; // the app asks for 15, plus a clock change
const MAX_DAYS_AWAY = 8; // the app starts at this week's Sunday

type Dates = { timeZone: string; from: Date; to: Date };
export type LinkRequest = Dates &
  ({ action: 'check'; link: string } | { action: 'add'; link: string; name?: string } | { action: 'read' });

const FIELDS: Record<string, string[]> = {
  check: ['action', 'link', 'timeZone', 'from', 'to'],
  add: ['action', 'link', 'name', 'timeZone', 'from', 'to'],
  read: ['action', 'timeZone', 'from', 'to'],
};

// The app's request, or null when anything about it is off.
export function parseRequest(body: unknown, now: Date): LinkRequest | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const { action, link, name, timeZone, from, to } = body as Record<string, unknown>;
  const fields = typeof action === 'string' && Object.hasOwn(FIELDS, action) ? FIELDS[action] : null;
  if (!fields || !Object.keys(body).every((key) => fields.includes(key))) return null;

  if (typeof timeZone !== 'string' || !isTimeZone(timeZone)) return null;
  if (typeof from !== 'string' || typeof to !== 'string') return null;
  const [start, end] = [new Date(from), new Date(to)];
  const days = (end.getTime() - start.getTime()) / DAY;
  if (!(days > 0 && days <= MAX_DAYS)) return null; // also catches dates that aren't dates
  if (Math.abs(start.getTime() - now.getTime()) > MAX_DAYS_AWAY * DAY) return null;

  const dates = { timeZone, from: start, to: end };
  if (action === 'read') return { action, ...dates };
  if (typeof link !== 'string') return null;
  if (action === 'check') return { action, link, ...dates };
  if (name !== undefined && typeof name !== 'string') return null;
  return { action: 'add', link, name, ...dates };
}

function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------
type FailReason = 'badLink' | 'notCalendar' | 'gone' | 'retry' | 'duplicate' | 'full' | 'noSuite';
export type ReadCalendar = { key: string; status: 'ok' | 'stopped' | 'retry'; events: LinkEvent[] };
export type Answer =
  | { ok: true; name: string; color: string; count: number }
  | { ok: true; key: string }
  | { ok: true; calendars: ReadCalendar[] }
  | { ok: false; reason: FailReason };

// Everything outside this file, already tied to the person who's asking.
export type Server = {
  open: (link: string) => Promise<Opened>;
  readFile: (text: string, options: ReadOptions) => Promise<CalendarRead>;
  addLink: (row: { key: string; name: string; color: string; url: string }) => Promise<'ok' | 'no_suite' | 'full' | 'duplicate'>;
  savedLinks: () => Promise<{ calendar_key: string; url: string }[]>;
  newId: () => string;
};

export async function answer(request: LinkRequest, server: Server): Promise<Answer> {
  const { timeZone, from, to } = request;
  const openAndRead = async (link: string, calendarKey: string) => {
    const opened = await server.open(link);
    return opened.ok ? await server.readFile(opened.text, { timeZone, from, to, calendarKey }) : opened;
  };

  if (request.action === 'read') {
    const links = await server.savedLinks();
    const calendars = await Promise.all(
      links.map(async ({ calendar_key: key, url }): Promise<ReadCalendar> => {
        try {
          const read = await openAndRead(url, key);
          if (read.ok) return { key, status: 'ok', events: read.events };
          return { key, status: read.reason === 'retry' ? 'retry' : 'stopped', events: [] };
        } catch {
          return { key, status: 'retry', events: [] }; // the other calendars still count
        }
      }),
    );
    return { ok: true, calendars };
  }

  const url = normalizeLink(request.link);
  if (!url) return { ok: false, reason: 'badLink' };
  const key = calendarKey(url, server.newId());
  const read = await openAndRead(url, key);
  if (!read.ok) return read;

  if (request.action === 'check') {
    return { ok: true, name: read.name, color: read.color, count: read.events.filter((e) => !e.allDay).length };
  }
  const saved = await server.addLink({ key, name: tidy(request.name) || read.name, color: read.color, url });
  if (saved === 'ok') return { ok: true, key };
  return { ok: false, reason: saved === 'no_suite' ? 'noSuite' : saved };
}

// "apple" in the key lets the app show Apple's own reminder without ever seeing the link.
function calendarKey(url: string, id: string): string {
  const host = new URL(url).hostname;
  return host === 'icloud.com' || host.endsWith('.icloud.com') ? `link:apple-${id}` : `link:${id}`;
}
