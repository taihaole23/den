// Turns what the phone's calendar hands back into den.'s PhoneEvent list. Pure logic,
// no phone needed, so it's tested on the computer (scripts/test-calendar-device.mts).
// device.ts does the actual reading and passes the results through here.
//
// The important part is the KEY (sourceKey). An import matches "the same event" in the
// phone and in the database by this key, and that's how a rename or "remove" you made in
// den. survives the next import. So the key must not change when the event moves:
//   • one-off event   → the phone's event id ("42"). Move it anywhere: same key.
//   • repeating event → every repeat shares one id on Android, so add the (local) day and
//                       a counter: "9@2027-01-13#0". A repeat moved to another time that
//                       day keeps its key; moved to another day, it gets a new one.
// (Android's own per-repeat "instance id" is documented as able to change, so we don't use it.)

import type { PhoneEvent } from './merge.ts';

// The fields device.ts copies from each expo-calendar event (plus hasGuests, which it
// looks up separately).
export type RawEvent = {
  id: string;
  calendarId: string;
  title: string | null | undefined;
  startDate: string | Date;
  endDate: string | Date;
  allDay: boolean;
  recurring: boolean; // has a repeat rule
  status: string | null | undefined; // 'canceled' = skip
  hasGuests: boolean;
};

const TITLE_MAX = 80; // the database allows 80 (0027_calendar.sql)
const FALLBACK_COLOR = '#9A9DA5'; // "out" grey

const pad = (n: number) => String(n).padStart(2, '0');
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function toPhoneEvents(raw: RawEvent[]): PhoneEvent[] {
  // Count repeats of the same series on the same day, in time order, for the "#n".
  const sorted = raw
    .map((r) => ({ r, start: new Date(r.startDate), end: new Date(r.endDate) }))
    .filter(({ r, start, end }) => r.status !== 'canceled' && end.getTime() > start.getTime())
    .sort((a, b) => a.start.getTime() - b.start.getTime());

  const counters = new Map<string, number>();
  const keyed = new Map<RawEvent, string>();
  for (const { r, start } of sorted) {
    if (!r.recurring) {
      keyed.set(r, r.id);
      continue;
    }
    const base = `${r.id}@${localDay(start)}`;
    const n = counters.get(base) ?? 0;
    counters.set(base, n + 1);
    keyed.set(r, `${base}#${n}`);
  }

  // Back in the phone's own order.
  return raw.flatMap((r) => {
    const sourceKey = keyed.get(r);
    if (sourceKey === undefined) return [];
    return [
      {
        sourceKey,
        calendarKey: r.calendarId,
        title: (r.title ?? '').trim().slice(0, TITLE_MAX),
        start: new Date(r.startDate),
        end: new Date(r.endDate),
        allDay: r.allDay,
        hasGuests: r.hasGuests,
      },
    ];
  });
}

// Phone calendar colours → "#RRGGBB" (what the database accepts). Android sometimes adds
// an alpha pair in front ("#AARRGGBB").
export function normalizeColor(color: string | null | undefined): string {
  const hex = color?.trim().replace(/^#/, '') ?? '';
  if (/^[0-9a-f]{6}$/i.test(hex)) return `#${hex.toUpperCase()}`;
  if (/^[0-9a-f]{8}$/i.test(hex)) return `#${hex.slice(2).toUpperCase()}`;
  return FALLBACK_COLOR;
}

// Which dates an import reads: Monday 00:00 of this week (the roommate page's week grid)
// through 15 days later (covers "tomorrow" even on a Sunday, with room to spare).
// Built from calendar days, never by adding hours, so daylight-saving weeks still land on midnight.
export function importWindow(now: Date): { from: Date; to: Date } {
  const sinceMonday = (now.getDay() + 6) % 7; // Monday 0 … Sunday 6
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - sinceMonday);
  const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 15);
  return { from, to };
}
