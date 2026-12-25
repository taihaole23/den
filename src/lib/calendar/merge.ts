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

// One calendar and how much of it is shared.
// account = the Google account it came from (its email, in lower case). null for the phone's calendars
// and pasted links, and for Google ones listed before den. kept it (0033): planGoogleList fills those in.
export type SourceSetting = { calendar_key: string; name: string; color: string; mode: CalendarMode; account?: string | null };

// The phone's half of a row.
export type NewRow = Omit<CalendarEventRow, 'id' | 'user_id' | 'title_override' | 'kind_override' | 'removed'>;

export type SyncPlan = {
  insert: NewRow[];
  update: { id: string; patch: Partial<NewRow> }[];
  remove: string[]; // row ids to delete
};

// Calendars come from three places: the phone, a pasted link, or straight from Google. A pasted
// link's calendar_key starts with "link:", Google's with "google:"; phone calendars use Android's
// own number ("7"). An import must only compare its own kind, or a phone import would delete
// every linked event ("not on the phone").
export function isLinkKey(key: string): boolean {
  return key.startsWith('link:');
}
export function isGoogleKey(key: string): boolean {
  return key.startsWith('google:');
}
export function isPhoneKey(key: string): boolean {
  return !isLinkKey(key) && !isGoogleKey(key);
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
  return sources.some((s) => isPhoneKey(s.calendar_key));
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
  return stored.filter((row) => isPhoneKey(row.calendar_key));
}

// Phone rows whose calendar isn't listed any more (Google took over from the phone's copy).
export function leftoverPhoneRows(stored: CalendarEventRow[], sources: SourceSetting[]): CalendarEventRow[] {
  const listed = new Set(sources.map((s) => s.calendar_key));
  return phoneRows(stored).filter((row) => !listed.has(row.calendar_key));
}

// The calendars to ask the phone for. Links stay out: Android turns every key into a number,
// so a "link:…" key would make the whole read fail.
export function phoneKeysToRead(sources: SourceSetting[]): string[] {
  return sources.filter((s) => s.mode !== 'off' && isPhoneKey(s.calendar_key)).map((s) => s.calendar_key);
}

export function linkKeysToRead(sources: SourceSetting[]): string[] {
  return sources.filter((s) => s.mode !== 'off' && isLinkKey(s.calendar_key)).map((s) => s.calendar_key);
}

export function googleKeysToRead(sources: SourceSetting[]): string[] {
  return sources.filter((s) => s.mode !== 'off' && isGoogleKey(s.calendar_key)).map((s) => s.calendar_key);
}

// My Google accounts, as far as my calendar list knows.
export function googleAccounts(sources: SourceSetting[]): string[] {
  return [...new Set(sources.flatMap((s) => (isGoogleKey(s.calendar_key) && s.account ? [s.account] : [])))].sort();
}

// Which saved rows from pasted links and Google this import may compare with what it just read. Anything
// compared and not found gets deleted, so a calendar that couldn't be read must stay out.
//   okKeys = the calendars that were read just now.
// Also in: calendars switched to "Not shared", and rows whose calendar is gone (removed on
// another device). Those should go whether or not a link still works.
export function remoteRowsToCompare(
  stored: CalendarEventRow[],
  sources: SourceSetting[],
  okKeys: Set<string>
): CalendarEventRow[] {
  const shared = new Set([...linkKeysToRead(sources), ...googleKeysToRead(sources)]);
  return stored.filter((row) => !isPhoneKey(row.calendar_key) && (okKeys.has(row.calendar_key) || !shared.has(row.calendar_key)));
}

// Switching a calendar to "Busy" must hide its event names even while it can't be read.
// Those rows aren't compared (above), so this finds the ones that still have a name: their ids.
export function titlesToClear(stored: CalendarEventRow[], sources: SourceSetting[], okKeys: Set<string>): string[] {
  const busy = new Set(sources.filter((s) => s.mode === 'busy' && !isPhoneKey(s.calendar_key)).map((s) => s.calendar_key));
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
    title: mode === 'busy' ? null : e.title || null, // "busy" calendars never upload a title; no name shows as "Busy"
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

// ─── Google takes over from the phone's copy ───

// One of the phone's calendars. account = the Google account it syncs with (null for others);
// owner = for a Google calendar, that calendar's own id.
export type PhoneCalendar = { key: string; name: string; color: string; account: string | null; owner: string | null };
export type GoogleListed = { key: string; id: string; name: string; color: string };

const same = (a: string | null, b: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

// The phone's calendars that den. doesn't get straight from Google. Listing both would show
// every event twice. `googleKeyOf` turns a calendar's id into its key (googleRead.ts).
export function withoutGoogle(
  phone: PhoneCalendar[],
  listed: SourceSetting[],
  emails: string[], // the connected Google accounts
  googleKeyOf: (id: string) => string
): PhoneCalendar[] {
  const listedKeys = new Set(listed.map((s) => s.calendar_key));
  return phone.filter((c) => !emails.some((email) => same(c.account, email)) && !(c.account && c.owner && listedKeys.has(googleKeyOf(c.owner))));
}

// Making my list match one connected Google account. Other accounts' calendars are never touched:
//   add    → its calendars that aren't listed yet. One the phone already had keeps its sharing
//            choice, so nothing private becomes visible; others copy the usual one (modeForNew).
//   remove → the phone's copies of this account, and its calendars that are gone from Google.
//   adopt  → its calendars that don't say which account they're from yet: they're this one's.
// A calendar that two accounts can see (a shared family one) is listed once, under the first.
// phone: null = the phone's calendar can't be read, so go by name.
export function planGoogleList(
  google: GoogleListed[],
  phone: PhoneCalendar[] | null,
  listed: SourceSetting[],
  email: string
): { add: SourceSetting[]; remove: string[]; adopt: string[] } {
  const listedKeys = new Set(listed.map((s) => s.calendar_key));
  const phoneListed = listed.filter((s) => isPhoneKey(s.calendar_key));
  const copies = phone
    ? phone.filter((c) => same(c.account, email) && listedKeys.has(c.key))
    : phoneListed.filter((s) => google.some((g) => g.name === s.name)).map((s) => ({ key: s.calendar_key, name: s.name, owner: null }));
  const usual = modeForNew(listed);
  const add = google
    .filter((g) => !listedKeys.has(g.key))
    .map((g) => {
      const copy = copies.find((c) => same(c.owner, g.id)) ?? copies.find((c) => c.name === g.name);
      const mode = phoneListed.find((s) => s.calendar_key === copy?.key)?.mode ?? usual;
      return { calendar_key: g.key, name: g.name, color: g.color, mode, account: email.toLowerCase() };
    });
  const onAccount = new Set(google.map((g) => g.key));
  const remove = [
    ...copies.map((c) => c.key),
    ...listed.filter((s) => same(s.account ?? null, email) && !onAccount.has(s.calendar_key)).map((s) => s.calendar_key),
  ];
  const adopt = listed.filter((s) => !s.account && onAccount.has(s.calendar_key)).map((s) => s.calendar_key);
  return { add, remove, adopt };
}

// A new row that may start out with the edits of the row it replaces.
export type CarriedRow = NewRow & Partial<Pick<CalendarEventRow, 'title_override' | 'kind_override' | 'removed'>>;

// An event moving from the phone's copy to Google's gets a new row. If I'd hidden or renamed it,
// the new row starts that way too, or a hidden event would show up again. Same event = same
// times and name (a "Busy" row has no name, so there the times decide).
export function carryEdits(plan: SyncPlan, stored: CalendarEventRow[]): { carried: CarriedRow[]; rest: NewRow[] } {
  const going = new Set(plan.remove);
  const edited = stored.filter((r) => going.has(r.id) && (r.removed || r.title_override !== null || r.kind_override !== null));
  const carried: CarriedRow[] = [];
  const rest: NewRow[] = [];
  for (const row of plan.insert) {
    const at = edited.findIndex(
      (r) =>
        r.calendar_key !== row.calendar_key &&
        sameTime(r.starts_at, row.starts_at) &&
        sameTime(r.ends_at, row.ends_at) &&
        (r.title === row.title || r.title === null || row.title === null)
    );
    if (at < 0) {
      rest.push(row);
      continue;
    }
    const [{ title_override, kind_override, removed }] = edited.splice(at, 1);
    carried.push({ ...row, title_override, kind_override, removed });
  }
  return { carried, rest };
}
