// Importing: copy my calendars into den.'s database, so suitemates see my week.
// Two kinds of calendar: the phone's own (Android app only, with permission), and ones added by
// pasting a link (everywhere: den.'s server opens the link, see links.ts).
//
//   importNow(userId)        → read both, compare with my rows (merge.ts), and save the
//                              difference. Answers with counts, or why it couldn't.
//   importAfterChange(userId) → the same, but never reuses an import that started earlier: it
//                              might have missed the change you just made.
//   resetCalendar(userId)    → forget every den. edit (renames, hidden events), then import.
//   maybeAutoImport(userId)  → importNow, but quietly and at most every 10 minutes. Runs when
//                              den. opens or comes back to the front (_layout.tsx). Never asks
//                              for permission.
//   lastLinkStates(userId)   → how each pasted link did in the last import on this device.
//   loadSources / addSources → my calendar settings (which phone calendars are shared, and how).
//   setSourceMode            → change how one calendar is shared (the Calendar screen's sheet).
//                              Sharing less takes effect here, without waiting for an import.
//
// Which calendars: only the ones in calendar_sources with a mode other than "off". A calendar
// with no settings row is never read.
// Which dates: this week's Sunday through two weeks on (phoneRead.ts → importWindow). Rows
// outside that range get deleted, because the list just read no longer has them. Nothing shows
// them anyway: the roommate page only looks at this week and tomorrow.
// The two kinds never touch each other's rows, and a link that can't be read changes nothing.

import { Platform } from 'react-native';

import { readCache, writeCache } from '../deviceCache';
import { supabase } from '../supabase';
import { hasCalendarPermission, readPhoneEvents } from './device';
import { loadEvents } from './events';
import { readLinks, type LinkState } from './links';
import {
  isLinkKey,
  linkKeysToRead,
  linkRowsToCompare,
  phoneKeysToRead,
  phoneRows,
  planSync,
  titlesToClear,
  type PhoneEvent,
  type SourceSetting,
} from './merge';
import { importWindow } from './phoneRead';
import type { CalendarMode } from './types';

export type ImportResult =
  // links: how each shared pasted link did, by calendar_key.
  | { ok: true; added: number; updated: number; removed: number; links: Record<string, LinkState> }
  | { ok: false; reason: 'noPermission' | 'offline' };

const AUTO_EVERY_MS = 10 * 60 * 1000;
const LAST_IMPORT_KEY = 'den.calendarImportedAt';
const LINK_STATES_KEY = 'den.calendarLinkStates';
const MAX_EVENTS = 500; // the database's limit per person (0027_calendar.sql)

// One import at a time: a second call while one is running gets the same answer.
let running: Promise<ImportResult> | null = null;

export function importNow(userId: string): Promise<ImportResult> {
  running ??= runImport(userId).finally(() => {
    running = null;
  });
  return running;
}

export async function importAfterChange(userId: string): Promise<ImportResult> {
  await running?.catch(() => {});
  return importNow(userId);
}

// Clears the edits instead of deleting the rows: an import already makes everything else match
// the real calendar, and this way a link that isn't working right now doesn't lose its events.
// Phone calendars are only included where this device can import them again.
export async function resetCalendar(userId: string): Promise<boolean> {
  await running?.catch(() => {}); // let an import that's halfway through finish first
  const edits = supabase
    .from('calendar_events')
    .update({ title_override: null, kind_override: null, removed: false })
    .eq('user_id', userId);
  const { error } = await ((await hasCalendarPermission()) ? edits : edits.like('source_key', 'link:%'));
  if (error) return false;
  await importNow(userId); // if this one fails, the next automatic import fills it in
  return true;
}

export function maybeAutoImport(userId: string): void {
  void (async () => {
    const last = await readCache<number>(LAST_IMPORT_KEY, userId);
    if (last && Date.now() - last < AUTO_EVERY_MS) return;
    await importNow(userId);
  })().catch(() => {}); // quiet: the next one tries again
}

export async function lastLinkStates(userId: string): Promise<Record<string, LinkState>> {
  await running?.catch(() => {}); // one's on its way? Its answer is newer.
  return (await readCache<Record<string, LinkState>>(LINK_STATES_KEY, userId)) ?? {};
}

export async function loadSources(userId: string): Promise<SourceSetting[] | null> {
  const { data, error } = await supabase
    .from('calendar_sources')
    .select('calendar_key, name, color, mode')
    .eq('user_id', userId);
  if (error || !data) return null;
  return data as SourceSetting[];
}

// Adds settings rows for calendars that don't have one yet. Calendars that already have a row
// are left exactly as they are (upsert with "ignore duplicates" = INSERT … ON CONFLICT DO NOTHING,
// which only needs the insert permission the database gives us).
export async function addSources(userId: string, sources: SourceSetting[]): Promise<boolean> {
  if (sources.length === 0) return true;
  const { error } = await supabase
    .from('calendar_sources')
    .upsert(
      sources.map((s) => ({ ...s, user_id: userId })),
      { onConflict: 'user_id,calendar_key', ignoreDuplicates: true }
    );
  return !error;
}

export async function setSourceMode(userId: string, calendarKey: string, mode: CalendarMode): Promise<boolean> {
  const { data, error } = await supabase
    .from('calendar_sources')
    .update({ mode })
    .eq('user_id', userId)
    .eq('calendar_key', calendarKey)
    .select('calendar_key');
  if (error || !data?.length) return false;
  await hideNow(userId, calendarKey, mode);
  return true;
}

// "Not shared" and "Busy" have to count at once. The import does this too, but it opens every
// shared link first, which can take 10 seconds, and the phone may be locked by then. If this
// fails, that import (or the next one) still does it.
async function hideNow(userId: string, calendarKey: string, mode: CalendarMode): Promise<void> {
  const events = supabase.from('calendar_events');
  if (mode === 'off') await events.delete().eq('user_id', userId).eq('calendar_key', calendarKey);
  if (mode === 'busy') await events.update({ title: null }).eq('user_id', userId).eq('calendar_key', calendarKey);
}

async function runImport(userId: string): Promise<ImportResult> {
  let sources = await loadSources(userId);
  if (!sources) return { ok: false, reason: 'offline' };

  // 1. Read both kinds at the same time. null = couldn't, so that kind's rows stay as they are.
  const linkKeys = linkKeysToRead(sources);
  const [phone, linked] = await Promise.all([
    readPhone(phoneKeysToRead(sources)),
    linkKeys.length > 0 ? readLinks() : [], // no shared links: don't bother the server
  ]);

  // Opening links can take 10 seconds. If something was changed or removed meanwhile (here or on
  // another device), go by how it is now.
  if (linkKeys.length > 0) sources = await loadSources(userId);
  const stored = await loadEvents(userId);
  if (!sources || !stored) return { ok: false, reason: 'offline' };

  const links: Record<string, LinkState> = {};
  for (const key of linkKeys) links[key] = linked?.find((c) => c.key === key)?.status ?? 'retry';
  const readable = (linked ?? []).filter((c) => c.status === 'ok');
  const okKeys = new Set(readable.map((c) => c.key));

  // 2. Work out the difference, comparing only what was really read.
  const plan = planSync([...(phone ?? []), ...readable.flatMap((c) => c.events)], sources, [
    ...(phone ? phoneRows(stored) : []),
    ...linkRowsToCompare(stored, sources, okKeys),
  ]);
  for (const id of titlesToClear(stored, sources, okKeys)) plan.update.push({ id, patch: { title: null } });

  // 3. Save it.
  // Deletes first, so they free up room under the 500 limit before anything is added.
  for (const ids of chunks(plan.remove, 100)) {
    const { error } = await supabase.from('calendar_events').delete().in('id', ids);
    if (error) return { ok: false, reason: 'offline' };
  }

  for (const batch of chunks(plan.update, 10)) {
    const answers = await Promise.all(
      batch.map((u) => supabase.from('calendar_events').update(u.patch).eq('id', u.id))
    );
    if (answers.some((a) => a.error)) return { ok: false, reason: 'offline' };
  }

  // Room is counted from ALL my rows (linked ones too), like the database's own limit.
  // Over the limit? Keep the soonest events. (Only a very full calendar gets here.)
  const room = Math.max(0, MAX_EVENTS - (stored.length - plan.remove.length));
  const inserts = [...plan.insert].sort((a, b) => a.starts_at.localeCompare(b.starts_at)).slice(0, room);
  if (inserts.length > 0) {
    // "Ignore duplicates": if another phone of mine just added the same event, keep that one.
    const { error } = await supabase
      .from('calendar_events')
      .upsert(
        inserts.map((row) => ({ ...row, user_id: userId })),
        { onConflict: 'user_id,source_key', ignoreDuplicates: true }
      );
    if (error) return { ok: false, reason: 'offline' };
  }

  // A phone that may not read its calendar, and no links either: nothing was really imported.
  if (!phone && Platform.OS !== 'web' && !sources.some((s) => isLinkKey(s.calendar_key))) {
    return { ok: false, reason: 'noPermission' };
  }
  await writeCache(LINK_STATES_KEY, userId, links);
  await writeCache(LAST_IMPORT_KEY, userId, Date.now());
  return { ok: true, added: inserts.length, updated: plan.update.length, removed: plan.remove.length, links };
}

async function readPhone(keys: string[]): Promise<PhoneEvent[] | null> {
  if (!(await hasCalendarPermission())) return null;
  try {
    const { from, to } = importWindow(new Date());
    return await readPhoneEvents(keys, from, to);
  } catch {
    // Android refuses the read when permission was taken back in the phone's settings.
    return null;
  }
}

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
