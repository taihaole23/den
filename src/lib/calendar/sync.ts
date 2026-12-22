// Importing: copy my phone's calendar into den.'s database, so suitemates see my week.
//
//   importNow(userId)        → read the phone, compare with my rows (merge.ts), and save the
//                              difference. Answers with counts, or why it couldn't.
//   resetCalendar(userId)    → forget every event row (edits and removals too), then import fresh.
//   maybeAutoImport(userId)  → importNow, but quietly and at most every 10 minutes. Runs when
//                              den. opens or comes back to the front (_layout.tsx). Never asks
//                              for permission; does nothing if it was never given.
//   loadSources / addSources → my calendar settings (which phone calendars are shared, and how).
//   setSourceMode            → change how one calendar is shared (the Calendar screen's sheet).
//
// Which calendars: only the ones in calendar_sources with a mode other than "off". A calendar
// with no settings row is never read.
// Which dates: this week's Monday through two weeks on (phoneRead.ts → importWindow). Rows
// outside that range get deleted, because the phone list no longer has them. Nothing shows
// them anyway: the roommate page only looks at this week and tomorrow.
// Events from pasted calendar links (calendar_key "link:…") are left alone.

import { Platform } from 'react-native';

import { readCache, writeCache } from '../deviceCache';
import { supabase } from '../supabase';
import { hasCalendarPermission, readPhoneEvents } from './device';
import { loadEvents } from './events';
import { phoneKeysToRead, phoneRows, planSync, type SourceSetting } from './merge';
import { importWindow } from './phoneRead';
import type { CalendarMode } from './types';

export type ImportResult =
  | { ok: true; added: number; updated: number; removed: number }
  | { ok: false; reason: 'noPermission' | 'offline' | 'web' };

const AUTO_EVERY_MS = 10 * 60 * 1000;
const LAST_IMPORT_KEY = 'den.calendarImportedAt';
const MAX_EVENTS = 500; // the database's limit per person (0027_calendar.sql)

// One import at a time: a second call while one is running gets the same answer.
let running: Promise<ImportResult> | null = null;

export function importNow(userId: string): Promise<ImportResult> {
  if (Platform.OS === 'web') return Promise.resolve({ ok: false, reason: 'web' });
  running ??= runImport(userId).finally(() => {
    running = null;
  });
  return running;
}

export async function resetCalendar(userId: string): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  await running; // let an import that's halfway through finish first
  const { error } = await supabase.from('calendar_events').delete().eq('user_id', userId);
  if (error) return false;
  await importNow(userId); // if this one fails, the next automatic import fills it in
  return true;
}

export function maybeAutoImport(userId: string): void {
  if (Platform.OS === 'web') return;
  void (async () => {
    const last = await readCache<number>(LAST_IMPORT_KEY, userId);
    if (last && Date.now() - last < AUTO_EVERY_MS) return;
    if (!(await hasCalendarPermission())) return;
    await importNow(userId);
  })();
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
  return !error && (data?.length ?? 0) > 0;
}

async function runImport(userId: string): Promise<ImportResult> {
  if (!(await hasCalendarPermission())) return { ok: false, reason: 'noPermission' };

  const [sources, stored] = await Promise.all([loadSources(userId), loadEvents(userId)]);
  if (!sources || !stored) return { ok: false, reason: 'offline' };

  const keys = phoneKeysToRead(sources);
  let phone;
  try {
    const { from, to } = importWindow(new Date());
    phone = await readPhoneEvents(keys, from, to);
  } catch {
    // Android refuses the read when permission was taken back in the phone's settings.
    return { ok: false, reason: 'noPermission' };
  }

  // Only the phone's own rows: events from pasted links are never on the phone, so leave them be.
  const plan = planSync(phone, sources, phoneRows(stored));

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

  await writeCache(LAST_IMPORT_KEY, userId, Date.now());
  return { ok: true, added: inserts.length, updated: plan.update.length, removed: plan.remove.length };
}

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
