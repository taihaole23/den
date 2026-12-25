// The import merge rules: compare the events on the phone with the rows den.
// already has, and work out what to add, change and delete. Pure logic, no
// database, so it can be tested on its own (scripts/test-calendar-merge.mts).
//
// The rule that keeps edits safe: a row has two halves.
//   • starts_at, ends_at, title, kind: copied from the phone, every import.
//   • title_override, kind_override, removed: the user's edits in den.
//     An import never writes these.
// So a renamed event still follows time moves, and a removed one stays removed.
// When an event disappears from the phone, its row goes, edits and all.

import type { CalendarEventRow, CalendarMode } from './types.ts';

// One event as read from the phone's calendar, or from a pasted link (links.ts).
export type PhoneEvent = {
  sourceKey: string; // the phone's id for this event (stays the same between imports)
  calendarKey: string; // which phone calendar it's in
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  hasGuests: boolean; // other people invited → probably a group thing
};

// One phone calendar and how much of it is shared.
export type SourceSetting = { calendar_key: string; name: string; color: string; mode: CalendarMode };

// The phone's half of a row.
export type NewRow = Omit<CalendarEventRow, 'id' | 'user_id' | 'title_override' | 'kind_override' | 'removed'>;

export type SyncPlan = {
  insert: NewRow[];
  update: { id: string; patch: Partial<NewRow> }[];
  remove: string[]; // row ids to delete
};

// Calendars come from two places: the phone, or a pasted link. A pasted link's calendar_key
// starts with "link:"; phone calendars use Android's own number ("7"). An import must only
// compare its own kind, or a phone import would delete every linked event ("not on the phone").
export function isLinkKey(key: string): boolean {
  return key.startsWith('link:');
}

// How the very first calendars start out: shared, with event names. (Picked on purpose:
// connecting a calendar that then shows nothing felt broken.)
const FIRST_MODE: CalendarMode = 'titles';

// How a new calendar starts out: the way I share my others now. All "Busy" → "Busy"; all
// Not shared → Not shared. Mixed → what most of them have, and a tie goes to the more private one.
// Team counts as titles: it shows the same things, and a new calendar isn't a team one until I say so.
export function modeForNew(listed: SourceSetting[]): CalendarMode {
  if (listed.length === 0) return FIRST_MODE;
  const count = (mode: CalendarMode) => listed.filter((s) => (s.mode === 'team' ? 'titles' : s.mode) === mode).length;
  const privateFirst: CalendarMode[] = ['off', 'busy', 'titles'];
  return privateFirst.reduce((best, mode) => (count(mode) > count(best) ? mode : best));
}

// Has this person connected a phone calendar? Not before the first connect, and not after a reset.
export function hasPhoneCalendar(sources: SourceSetting[]): boolean {
  return sources.some((s) => !isLinkKey(s.calendar_key));
}

// The phone's calendars that aren't listed yet, as new settings rows (modeForNew). Listed ones
// keep their setting.
export function newSources(
  phone: { key: string; name: string; color: string }[],
  listed: SourceSetting[]
): SourceSetting[] {
  const mode = modeForNew(listed);
  const known = new Set(listed.map((s) => s.calendar_key));
  return phone
    .filter((c) => !known.has(c.key))
    .map((c) => ({ calendar_key: c.key, name: c.name, color: c.color, mode }));
}

export function phoneRows(stored: CalendarEventRow[]): CalendarEventRow[] {
  return stored.filter((row) => !isLinkKey(row.calendar_key));
}

// The calendars to ask the phone for. Links stay out: Android turns every key into a number,
// so a "link:…" key would make the whole read fail.
export function phoneKeysToRead(sources: SourceSetting[]): string[] {
  return sources.filter((s) => s.mode !== 'off' && !isLinkKey(s.calendar_key)).map((s) => s.calendar_key);
}

export function linkKeysToRead(sources: SourceSetting[]): string[] {
  return sources.filter((s) => s.mode !== 'off' && isLinkKey(s.calendar_key)).map((s) => s.calendar_key);
}

// Which saved rows from pasted links this import may compare with what it just read. Anything
// compared and not found gets deleted, so a calendar that couldn't be read must stay out.
//   okKeys = the calendars whose link was read just now.
// Also in: calendars switched to "Not shared", and rows whose calendar is gone (removed on
// another device). Those should go whether or not a link still works.
export function linkRowsToCompare(
  stored: CalendarEventRow[],
  sources: SourceSetting[],
  okKeys: Set<string>
): CalendarEventRow[] {
  const shared = new Set(linkKeysToRead(sources));
  return stored.filter((row) => isLinkKey(row.calendar_key) && (okKeys.has(row.calendar_key) || !shared.has(row.calendar_key)));
}

// Switching a calendar to "Busy" must hide its event names even while its link doesn't work.
// Those rows aren't compared (above), so this finds the ones that still have a name: their ids.
export function titlesToClear(stored: CalendarEventRow[], sources: SourceSetting[], okKeys: Set<string>): string[] {
  const busy = new Set(sources.filter((s) => s.mode === 'busy' && isLinkKey(s.calendar_key)).map((s) => s.calendar_key));
  return stored
    .filter((row) => busy.has(row.calendar_key) && !okKeys.has(row.calendar_key) && row.title !== null)
    .map((row) => row.id);
}

// A phone event → the row it should be, or null if it isn't shared.
export function toRow(e: PhoneEvent, mode: CalendarMode): NewRow | null {
  if (mode === 'off' || e.allDay) return null;
  return {
    calendar_key: e.calendarKey,
    source_key: e.sourceKey,
    starts_at: e.start.toISOString(),
    ends_at: e.end.toISOString(),
    title: mode === 'busy' ? null : e.title, // "busy" calendars never upload a title
    kind: mode === 'team' || e.hasGuests ? 'team' : 'busy',
  };
}

// The database may write the same moment differently ("…Z" vs "…+00:00"), so compare as times.
const sameTime = (a: string, b: string) => new Date(a).getTime() === new Date(b).getTime();

export function planSync(phone: PhoneEvent[], sources: SourceSetting[], stored: CalendarEventRow[]): SyncPlan {
  const modes = new Map(sources.map((s) => [s.calendar_key, s.mode]));

  // What the rows should be, by source key. A calendar with no setting counts as off.
  const wanted = new Map<string, NewRow>();
  for (const e of phone) {
    const row = toRow(e, modes.get(e.calendarKey) ?? 'off');
    if (row && !wanted.has(row.source_key)) wanted.set(row.source_key, row);
  }

  const plan: SyncPlan = { insert: [], update: [], remove: [] };
  const seen = new Set<string>();

  for (const row of stored) {
    const want = wanted.get(row.source_key);
    // Gone from the phone, calendar switched off, or a duplicate row → delete.
    if (!want || seen.has(row.source_key)) {
      plan.remove.push(row.id);
      continue;
    }
    seen.add(row.source_key);

    const patch: Partial<NewRow> = {};
    if (!sameTime(row.starts_at, want.starts_at)) patch.starts_at = want.starts_at;
    if (!sameTime(row.ends_at, want.ends_at)) patch.ends_at = want.ends_at;
    if (row.title !== want.title) patch.title = want.title;
    if (row.kind !== want.kind) patch.kind = want.kind;
    if (row.calendar_key !== want.calendar_key) patch.calendar_key = want.calendar_key;
    if (Object.keys(patch).length > 0) plan.update.push({ id: row.id, patch });
  }

  for (const [key, row] of wanted) if (!seen.has(key)) plan.insert.push(row);
  return plan;
}
