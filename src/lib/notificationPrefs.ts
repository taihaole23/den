// My notification settings (Settings → Notifications) in the database (0021_notification_settings.sql,
// ping_plans: 0030).
//
//   fetchMyNotificationPrefs()   → my switches + who I've muted. No row yet = DEFAULT_PREFS.
//   saveMyNotificationPrefs(p)   → saves just the switches in `p` (an update, or an insert the
//                                  first time), plus this phone's time zone.
//   muteRoommate(id) / unmuteRoommate(id)
//   readCachedNotificationPrefs / writeCachedNotificationPrefs → the copy on this device, so the
//                                  page opens instantly (and offline) with the right switches.
//   phoneTimeZone()              → e.g. "America/Toronto" (expo-localization), or null.
//
// The database keeps one row per person, and only that person can read or write it. Nobody has a
// row until they change something: the sender reads "no row" as all defaults, so people who never
// open the page keep getting every ping.
//
// Like status.ts, everything returns a plain result, never a raw Supabase error.

import type { PostgrestError } from '@supabase/supabase-js';
import { getCalendars } from 'expo-localization';

import { readCache, writeCache } from './deviceCache';
import { supabase } from './supabase';
import type { StatusKey } from '../theme';

// Times are minutes after midnight (23:00 = 1380). Nights: 0 = Sunday … 6 = Saturday, like
// JavaScript's getDay(). A night is the day it STARTS on: Tue 11 pm → Wed 8 am is Tuesday.
export type NotificationPrefs = {
  pingsOn: boolean; // master "Status pings"
  pingHome: boolean;
  pingSleeping: boolean;
  pingStudying: boolean;
  pingGuests: boolean;
  pingOut: boolean;
  pingHang: boolean;
  pingPlans: boolean; // asked, moved, answered, cancelled. Not part of the master switch
  sleepTime: boolean; // no pings while MY status is Sleeping
  quietOn: boolean;
  quietFrom: number;
  quietUntil: number;
  quietNights: number[];
  timeZone: string | null;
};

export type PrefsPatch = Partial<NotificationPrefs>;

export const ALL_NIGHTS = [0, 1, 2, 3, 4, 5, 6];

// Must match the column defaults in 0021 and 0030.
export const DEFAULT_PREFS: NotificationPrefs = {
  pingsOn: true,
  pingHome: true,
  pingSleeping: true,
  pingStudying: true,
  pingGuests: true,
  pingOut: true,
  pingHang: true,
  pingPlans: true,
  sleepTime: true,
  quietOn: false,
  quietFrom: 23 * 60,
  quietUntil: 8 * 60,
  quietNights: ALL_NIGHTS,
  timeZone: null,
};

// Which switch belongs to which status.
export const statusPrefKey: Record<StatusKey, keyof NotificationPrefs> = {
  home: 'pingHome',
  sleeping: 'pingSleeping',
  studying: 'pingStudying',
  guests: 'pingGuests',
  out: 'pingOut',
  hang: 'pingHang',
};

// App name → database column.
const COLUMN: Record<keyof NotificationPrefs, string> = {
  pingsOn: 'pings_on',
  pingHome: 'ping_home',
  pingSleeping: 'ping_sleeping',
  pingStudying: 'ping_studying',
  pingGuests: 'ping_guests',
  pingOut: 'ping_out',
  pingHang: 'ping_hang',
  pingPlans: 'ping_plans',
  sleepTime: 'sleep_time',
  quietOn: 'quiet_on',
  quietFrom: 'quiet_from',
  quietUntil: 'quiet_until',
  quietNights: 'quiet_nights',
  timeZone: 'time_zone',
};
const COLUMNS = Object.values(COLUMN).join(', ');

type PrefsRow = {
  pings_on: boolean;
  ping_home: boolean;
  ping_sleeping: boolean;
  ping_studying: boolean;
  ping_guests: boolean;
  ping_out: boolean;
  ping_hang: boolean;
  ping_plans: boolean;
  sleep_time: boolean;
  quiet_on: boolean;
  quiet_from: string; // "23:00:00"
  quiet_until: string;
  quiet_nights: number[];
  time_zone: string | null;
};

// "23:00:00" ↔ 1380
const minutesFrom = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return (h % 24) * 60 + (m % 60);
};
const timeFrom = (minutes: number) => {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const fromRow = (row: PrefsRow): NotificationPrefs => ({
  pingsOn: row.pings_on,
  pingHome: row.ping_home,
  pingSleeping: row.ping_sleeping,
  pingStudying: row.ping_studying,
  pingGuests: row.ping_guests,
  pingOut: row.ping_out,
  pingHang: row.ping_hang,
  pingPlans: row.ping_plans,
  sleepTime: row.sleep_time,
  quietOn: row.quiet_on,
  quietFrom: minutesFrom(row.quiet_from),
  quietUntil: minutesFrom(row.quiet_until),
  quietNights: [...row.quiet_nights].sort((a, b) => a - b),
  timeZone: row.time_zone,
});

function toColumns(patch: PrefsPatch): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(patch) as (keyof NotificationPrefs)[]) {
    const value = patch[key];
    if (value === undefined) continue;
    out[COLUMN[key]] =
      key === 'quietFrom' || key === 'quietUntil' ? timeFrom(value as number) : value;
  }
  return out;
}

// This phone's time zone, e.g. "America/Toronto". Read fresh each time (people travel).
// The SDK 58 docs: getCalendars()[0].timeZone, "null on web" in older versions, so it falls back
// to the browser's own answer.
export function phoneTimeZone(): string | null {
  try {
    const zone = getCalendars()[0]?.timeZone;
    if (zone) return zone;
  } catch {
    // fall through
  }
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

// ─── results ──────────────────────────────────────────────────────────────────

export type PrefsProblem = 'signedOut' | 'offline' | 'unknown';

export type MyNotificationPrefs = {
  prefs: NotificationPrefs;
  hasRow: boolean; // false = never changed anything (the database has no row: defaults)
  muted: string[]; // ids of roommates I've muted
};

export type PrefsFetchResult = { ok: true; value: MyNotificationPrefs } | { ok: false; reason: PrefsProblem };
export type PrefsSaveResult = { ok: true } | { ok: false; reason: PrefsProblem };

function problemFrom(error: PostgrestError, status: number, what: string): PrefsProblem {
  if (status === 0) return 'offline'; // couldn't reach the server at all
  if (__DEV__) console.warn(`[den] ${what} failed:`, error.code, error.message);
  return 'unknown';
}

async function myId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

// ─── the device copy ──────────────────────────────────────────────────────────

const CACHE_KEY = 'den.notificationPrefs';

export const readCachedNotificationPrefs = (userId: string) => readCache<MyNotificationPrefs>(CACHE_KEY, userId);
export const writeCachedNotificationPrefs = (userId: string, value: MyNotificationPrefs) =>
  writeCache(CACHE_KEY, userId, value);

// ─── reading ──────────────────────────────────────────────────────────────────

export async function fetchMyNotificationPrefs(): Promise<PrefsFetchResult> {
  const id = await myId();
  if (!id) return { ok: false, reason: 'signedOut' };

  // No "where": the database only ever shows me my own row and my own mutes.
  const [prefs, mutes] = await Promise.all([
    supabase.from('notification_prefs').select(COLUMNS).eq('user_id', id).maybeSingle<PrefsRow>(),
    supabase.from('ping_mutes').select('muted_id').eq('user_id', id),
  ]);
  if (prefs.error) return { ok: false, reason: problemFrom(prefs.error, prefs.status, 'fetchMyNotificationPrefs') };
  if (mutes.error) return { ok: false, reason: problemFrom(mutes.error, mutes.status, 'fetchMyMutes') };

  const value: MyNotificationPrefs = {
    prefs: prefs.data ? fromRow(prefs.data) : DEFAULT_PREFS,
    hasRow: !!prefs.data,
    muted: (mutes.data ?? []).map((row) => row.muted_id as string),
  };
  await writeCachedNotificationPrefs(id, value);
  return { ok: true, value };
}

// ─── saving ───────────────────────────────────────────────────────────────────

// Only the switches in `patch` are written, plus this phone's time zone (so it's fresh whenever
// anything changes). Same pattern as saveMyStatus: update my row, or insert it the first time
// (and update after all if another device inserted it a moment ago: "duplicate key", 23505).
export async function saveMyNotificationPrefs(patch: PrefsPatch): Promise<PrefsSaveResult> {
  const id = await myId();
  if (!id) return { ok: false, reason: 'signedOut' };

  const zone = phoneTimeZone();
  const changes = toColumns({ ...(zone ? { timeZone: zone } : {}), ...patch });

  const update = () =>
    supabase.from('notification_prefs').update(changes).eq('user_id', id).select('user_id').maybeSingle();
  let result = await update();
  if (!result.error && !result.data) {
    result = await supabase.from('notification_prefs').insert({ user_id: id, ...changes }).select('user_id').maybeSingle();
    if (result.error?.code === '23505') result = await update();
  }
  if (result.error) return { ok: false, reason: problemFrom(result.error, result.status, 'saveMyNotificationPrefs') };
  return { ok: true };
}

// Muting someone who's already muted ("duplicate key") is fine: they're muted.
export async function muteRoommate(personId: string): Promise<PrefsSaveResult> {
  const id = await myId();
  if (!id) return { ok: false, reason: 'signedOut' };
  const { error, status } = await supabase.from('ping_mutes').insert({ user_id: id, muted_id: personId });
  if (error && error.code !== '23505') return { ok: false, reason: problemFrom(error, status, 'muteRoommate') };
  return { ok: true };
}

export async function unmuteRoommate(personId: string): Promise<PrefsSaveResult> {
  const id = await myId();
  if (!id) return { ok: false, reason: 'signedOut' };
  const { error, status } = await supabase.from('ping_mutes').delete().eq('user_id', id).eq('muted_id', personId);
  if (error) return { ok: false, reason: problemFrom(error, status, 'unmuteRoommate') };
  return { ok: true };
}
