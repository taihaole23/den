// Asks Google Calendar for calendars and events, and turns the answers into den.'s own shapes.
// No sign-in here: google.ts hands in `get`, which knows the access token. So this can be tested
// on the computer with pretend answers (scripts/test-calendar-google.mts).
//
//   listGoogle(get)                 → the account's calendars
//   readGoogle(get, from, to, keys) → the events of these calendars between the two dates.
//                                     events: null = that one calendar couldn't be read. One that's
//                                     missing from the answer isn't on the account any more.
//   googleKey(id)                   → what den. calls a Google calendar
//   googleGet(token)                → the `get` for an access token
//
// KEYS ARE SCRAMBLED ON PURPOSE. A Google calendar's id is often someone's email address, and
// roommates' phones receive each event's calendar_key. So den. only ever saves a hash of it.
//
// Repeating events: singleEvents=true makes Google write out each repeat, so den. never has to
// work out repeat rules.

import type { GoogleListed, PhoneEvent } from './merge.ts';
import { normalizeColor } from './phoneRead.ts';

// Read only: den. asks for two "readonly" permissions, so it can't change anything.
export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly', // which calendars there are
  'https://www.googleapis.com/auth/calendar.events.readonly', // their events
];

export type GoogleCalendar = { key: string; events: PhoneEvent[] | null };

// Why Google can't be read:
//   notAllowed → calendar access wasn't given, or was taken back
//   notConnected → this account is connected on another device, not here or on the website
//   apiOff     → the Google Calendar API isn't switched on in the den-app Google project
//   offline    → no connection · unknown → anything else
export type GoogleProblem = 'notAllowed' | 'notConnected' | 'apiOff' | 'offline' | 'unknown';
export class GoogleReadError extends Error {
  problem: GoogleProblem;
  constructor(problem: GoogleProblem) {
    super(problem);
    this.problem = problem;
  }
}

// Fetches one address and hands back its JSON, or throws GoogleReadError.
export type GoogleGet = (url: string) => Promise<unknown>;
export type GoogleAnswer<T> = { ok: true; data: T } | { ok: false; reason: GoogleProblem };

export const googleGet =
  (accessToken: string): GoogleGet =>
  async (url) => {
    // no-cache: always a fresh answer, never one kept from last time. (Not fetch's own
    // `cache` option: React Native adds a made-up parameter to the address for it.)
    const headers = { Authorization: `Bearer ${accessToken}`, 'Cache-Control': 'no-cache' };
    const res = await fetch(url, { headers }).catch(() => {
      throw new GoogleReadError('offline');
    });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) throw new GoogleReadError(problemFrom(res.status, body));
    return body;
  };

const API = 'https://www.googleapis.com/calendar/v3';
const NAME_MAX = 80; // the database's limit for names and titles (0027_calendar.sql)
const MAX_PAGES = 20; // far more than two weeks need; stops an endless loop

type When = { date?: string; dateTime?: string };
type RawCalendar = { id: string; summary?: string; summaryOverride?: string; backgroundColor?: string; deleted?: boolean };
type RawEvent = {
  id: string;
  status?: string;
  summary?: string;
  start?: When;
  end?: When;
  eventType?: string;
  attendees?: { self?: boolean; resource?: boolean; responseStatus?: string }[];
};
type Page<T> = { items?: T[]; nextPageToken?: string };

export const googleKey = (id: string) => `google:${scramble(id)}`;

export async function listGoogle(get: GoogleGet): Promise<GoogleListed[]> {
  const calendars = await allPages<RawCalendar>(get, `${API}/users/me/calendarList?maxResults=250`);
  return calendars
    .filter((c) => !c.deleted)
    .map((c) => ({
      key: googleKey(c.id),
      id: c.id,
      name: (c.summaryOverride || c.summary || 'Calendar').slice(0, NAME_MAX),
      color: normalizeColor(c.backgroundColor),
    }));
}

export async function readGoogle(get: GoogleGet, from: Date, to: Date, keys: string[]): Promise<GoogleCalendar[]> {
  const wanted = (await listGoogle(get)).filter((c) => keys.includes(c.key)); // others are never opened
  const range = `timeMin=${encodeURIComponent(from.toISOString())}&timeMax=${encodeURIComponent(to.toISOString())}`;
  return Promise.all(
    wanted.map(async ({ id, key }) => {
      const url = `${API}/calendars/${encodeURIComponent(id)}/events?singleEvents=true&orderBy=startTime&maxResults=250&${range}`;
      // One calendar failing doesn't spoil the others.
      const raw = await allPages<RawEvent>(get, url).catch(() => null);
      return { key, events: raw && raw.flatMap((e) => toEvent(e, key)) };
    })
  );
}

async function allPages<T>(get: GoogleGet, url: string): Promise<T[]> {
  const items: T[] = [];
  let token: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const answer = (await get(token ? `${url}&pageToken=${encodeURIComponent(token)}` : url)) as Page<T>;
    items.push(...(answer.items ?? []));
    token = answer.nextPageToken;
    if (!token) return items;
  }
  // Never hand back half a list as if it were all of it.
  throw new GoogleReadError('unknown');
}

function toEvent(e: RawEvent, calendarKey: string): PhoneEvent[] {
  const start = toDate(e.start);
  const end = toDate(e.end);
  if (e.status === 'cancelled' || !start || !end || end <= start) return [];
  if (e.eventType === 'workingLocation') return []; // "working from home": not something you're busy with
  if (e.attendees?.some((a) => a.self && a.responseStatus === 'declined')) return []; // I said no
  return [
    {
      // Google's id for the event (each repeat has its own). It stays the same when the event moves.
      sourceKey: `${calendarKey}:${scramble(e.id)}`,
      calendarKey,
      title: (e.summary ?? '').trim().slice(0, NAME_MAX),
      start,
      end,
      allDay: !!e.start?.date,
      hasGuests: (e.attendees ?? []).some((a) => !a.self && !a.resource), // resource = a room
    },
  ];
}

// Text → 14 letters and numbers, always the same ones for the same text (cyrb53, a small
// well-known hash). It hides an email from view and keeps keys short; it isn't encryption.
function scramble(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

// All-day events only have a day ("2027-01-13"): midnight here, not in London.
function toDate(when: When | undefined): Date | null {
  if (when?.date) {
    const [y, m, d] = when.date.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return when?.dateTime ? new Date(when.dateTime) : null;
}

// What an unhappy answer from Google means. `body` is its JSON, if it had any.
export function problemFrom(status: number, body: unknown): GoogleProblem {
  if (status === 401) return 'notAllowed';
  if (status !== 403) return 'unknown';
  const text = JSON.stringify(body ?? '');
  if (/accessNotConfigured|SERVICE_DISABLED/.test(text)) return 'apiOff';
  if (/insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT/.test(text)) return 'notAllowed';
  return 'unknown'; // too many requests, say
}
