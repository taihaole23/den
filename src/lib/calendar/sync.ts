// Importing: copy my calendars into den.'s database, so suitemates see my week.
// Three kinds of calendar:
//   - straight from Google. This device asks Google itself, with its own permission (Android app:
//     google.ts) or with a pass from den.'s server (connected on the website: googleServer.ts).
//   - the phone's own storage (Android app, with permission: device.ts). For Samsung, Outlook…
//   - added by pasting a link (everywhere: den.'s server opens the link, see links.ts).
//
//   importNow(userId)        → read both, compare with my rows (merge.ts), and save the
//                              difference. Answers with counts, or why it couldn't.
//   importAfterChange(userId) → the same, but never reuses an import that started earlier: it
//                              might have missed the change you just made.
//   resetCalendar(userId)    → forget everything: the calendar list, pasted links, events and edits.
//   maybeAutoImport(userId)  → importNow, but quietly. On launch it checks everything (`everything`);
//                              after that, pasted links at most every 10 minutes, they're slow.
//                              Runs when den. opens or comes back to the front, and every
//                              30 seconds while it's open (_layout.tsx). Never asks for permission.
//   connectGoogle(userId)    → Google's screens, then lists its calendars. Import afterwards. The website
//                              leaves for Google's page; finishGoogleConnect picks up when it's back.
//   disconnectGoogle(userId, email) → forget one Google account, its calendars and its events.
//   refreshGoogleList(userId) → list any calendar made on Google since, and say how each account is doing.
//   lastLinkStates(userId)   → how each pasted link and Google calendar did in the last import on this device.
//   loadSources / addSources → my calendar settings (which phone calendars are shared, and how).
//   setSourceMode            → change how one calendar is shared (the Calendar screen's sheet).
//                              Sharing less takes effect here, without waiting for an import.
//
// Which calendars: only the ones in calendar_sources with a mode other than "off". A calendar
// with no settings row is never read.
// Which dates: this week's Sunday through two weeks on (phoneRead.ts → importWindow). Rows
// outside that range get deleted, because the list just read no longer has them. Nothing shows
// them anyway: the roommate page only looks at this week and tomorrow.
// The kinds never touch each other's rows, and a calendar that can't be read changes nothing.

import { Platform } from 'react-native';

import { readCache, writeCache } from '../deviceCache';
import { supabase } from '../supabase';
import { hasCalendarPermission, listPhoneCalendars, readPhoneEvents } from './device';
import { eventsChanged, loadEvents } from './events';
import { askOnPhone, connectGoogleCalendar, type ConnectResult } from './google';
import { listGoogle, readGoogle, type GoogleGet, type GoogleProblem } from './googleRead';
import { leaveForGoogle, takeGoogleReturn } from './googleReturn';
import { askThroughServer, connectOnServer, disconnectOnServer, type ServerProblem } from './googleServer';
import { readLinks, type LinkState } from './links';
import {
  carryEdits,
  googleAccounts,
  googleKeysToRead,
  isPhoneKey,
  leftoverPhoneRows,
  linkKeysToRead,
  phoneKeysToRead,
  phoneRows,
  planGoogleList,
  planSync,
  remoteRowsToCompare,
  titlesToClear,
  type CarriedRow,
  type PhoneEvent,
  type SourceSetting,
} from './merge';
import { importWindow } from './phoneRead';
import type { CalendarMode } from './types';

export type ImportResult =
  // links: how each shared pasted link and Google calendar did, by calendar_key.
  // phoneMissed: calendars from the phone are shared, but the phone wouldn't let den. read them.
  | { ok: true; added: number; updated: number; removed: number; links: Record<string, LinkState>; phoneMissed: boolean }
  | { ok: false; reason: 'noPermission' | 'offline' };

const AUTO_EVERY_MS = 5 * 1000; // just enough to not check twice at once
const LINKS_EVERY_MS = 10 * 60 * 1000;
const LAST_IMPORT_KEY = 'den.calendarImportedAt';
const LAST_LINKS_KEY = 'den.calendarLinksReadAt';
const GOOGLE_EMAIL_KEY = 'den.googleCalendarAccount'; // the account connected on this phone
const LINK_STATES_KEY = 'den.calendarLinkStates';
const MAX_EVENTS = 500; // the database's limit per person (0027_calendar.sql)

// One job at a time: imports, and changes to the calendar list. Each waits for the one before.
let line: Promise<unknown> = Promise.resolve();
function inLine<T>(job: () => Promise<T>): Promise<T> {
  const mine = line.then(job, job);
  line = mine.catch(() => {});
  return mine;
}

// A second importNow while one is waiting or running gets the same answer.
let running: Promise<ImportResult> | null = null;

let readsGoogle = false; // did the last import have Google calendars to read?

export function importNow(userId: string): Promise<ImportResult> {
  if (running) return running;
  const mine = inLine(() => runImport(userId, true)).finally(() => {
    if (running === mine) running = null;
  });
  running = mine;
  return mine;
}

export function importAfterChange(userId: string): Promise<ImportResult> {
  running = null; // what's running may have missed the change: this one lines up behind it
  return importNow(userId);
}

// Back to before anything was connected. Nothing is imported afterwards: with no calendars listed,
// there's nothing to read until you connect (or paste a link) again.
// The list goes first (the database deletes each pasted link with it). If deleting the events then
// fails, trying again works, and so does the next import (it clears events whose calendar is gone).
export function resetCalendar(userId: string): Promise<boolean> {
  return inLine(async () => {
    // Google first: if den.'s server can't be reached, nothing has changed yet and you can try again.
    if (!(await disconnectOnServer(null))) return false;
    const sources = await supabase.from('calendar_sources').delete().eq('user_id', userId);
    if (sources.error) return false;
    await writeCache(GOOGLE_EMAIL_KEY, userId, null);
    const events = await supabase.from('calendar_events').delete().eq('user_id', userId);
    return !events.error;
  });
}

// ── Google ──
// Each Google account is its own list of calendars. This phone's own account is asked straight away
// (google.ts); one connected on the website goes through a pass from den.'s server (googleServer.ts).
export type GoogleConnect =
  | { ok: true }
  | { ok: false; reason: Exclude<ConnectResult, { ok: true }>['reason'] | ServerProblem | 'leaving' };
export type GoogleAccounts = Record<string, GoogleProblem | null>; // by email. null = working

// email = an account to connect again. On the website this leaves for Google's page ('leaving');
// finishGoogleConnect does the rest when you're back.
export async function connectGoogle(userId: string, email?: string): Promise<GoogleConnect> {
  if (Platform.OS === 'web') return { ok: false, reason: (await leaveForGoogle(userId, email)) ? 'leaving' : 'notSetUp' };
  return inLine(async () => {
    const connected = await connectGoogleCalendar();
    if (!connected.ok) return connected;
    const problem = await matchGoogleList(userId, connected.email, true);
    if (problem) return { ok: false, reason: problem };
    const before = await phoneAccount(userId);
    await writeCache(GOOGLE_EMAIL_KEY, userId, connected.email);
    // A phone holds one account. The one before goes, unless the website still has it.
    if (before && before !== connected.email) {
      const still = await askThroughServer(userId, before, listGoogle);
      if (!still.ok && still.reason === 'notConnected') await forgetAccount(userId, before);
    }
    return { ok: true };
  });
}

// Website: back from Google's page? null = no.
export function finishGoogleConnect(userId: string): Promise<GoogleConnect> | null {
  const back = takeGoogleReturn(userId);
  if (!back) return null;
  return inLine(async () => {
    if (!back.ok) return back;
    const connected = await connectOnServer(userId, back.swap);
    if (!connected.ok) return connected;
    const problem = await matchGoogleList(userId, connected.email, false);
    return problem ? { ok: false, reason: problem } : { ok: true };
  });
}

// Disconnect one account: its calendars and events leave den. The server goes first: if it can't be
// reached, the account is still listed, so you can try again.
export function disconnectGoogle(userId: string, email: string): Promise<boolean> {
  return inLine(async () => {
    if (!(await disconnectOnServer(email))) return false;
    if (!(await forgetAccount(userId, email))) return false;
    if ((await phoneAccount(userId)) === email) await writeCache(GOOGLE_EMAIL_KEY, userId, null);
    return true;
  });
}

async function forgetAccount(userId: string, email: string): Promise<boolean> {
  const mine = (await loadSources(userId))?.filter((s) => s.account === email).map((s) => s.calendar_key);
  if (!mine) return false;
  if (mine.length === 0) return true;
  const events = await supabase.from('calendar_events').delete().eq('user_id', userId).in('calendar_key', mine);
  if (events.error) return false;
  eventsChanged();
  const sources = await supabase.from('calendar_sources').delete().eq('user_id', userId).in('calendar_key', mine);
  return !sources.error;
}

// The account connected on this phone (never on the website).
export async function phoneAccount(userId: string): Promise<string | null> {
  return (await readCache<string>(GOOGLE_EMAIL_KEY, userId))?.toLowerCase() ?? null;
}

const askGoogle = <T>(userId: string, email: string, onPhone: boolean, question: (get: GoogleGet) => Promise<T>) =>
  onPhone ? askOnPhone(email, question) : askThroughServer(userId, email, question);

// Checks every account for calendars made or deleted on Google since. null = den. couldn't be reached.
export function refreshGoogleList(userId: string): Promise<GoogleAccounts | null> {
  return inLine(async () => {
    const sources = await loadSources(userId);
    if (!sources) return null;
    const phone = await phoneAccount(userId);
    const accounts: GoogleAccounts = {};
    for (const email of new Set([...(phone ? [phone] : []), ...googleAccounts(sources)])) {
      accounts[email] = await matchGoogleList(userId, email, email === phone);
    }
    return accounts;
  });
}

// Makes my calendar list match one Google account (planGoogleList). null = done.
async function matchGoogleList(userId: string, email: string, onPhone: boolean): Promise<GoogleProblem | null> {
  const google = await askGoogle(userId, email, onPhone, listGoogle);
  if (!google.ok) return google.reason;
  const listed = await loadSources(userId);
  if (!listed) return 'offline';
  const phone = (await hasCalendarPermission()) ? await listPhoneCalendars().catch(() => null) : null;
  const { add, remove, adopt } = planGoogleList(google.data, phone, listed, email);
  if (!(await addSources(userId, add))) return 'offline';
  const mine = () => supabase.from('calendar_sources');
  if (adopt.length > 0) {
    const { error } = await mine().update({ account: email }).eq('user_id', userId).in('calendar_key', adopt);
    if (error) return 'offline';
  }
  if (remove.length > 0) {
    const { error } = await mine().delete().eq('user_id', userId).in('calendar_key', remove);
    if (error) return 'offline';
  }
  return null;
}

export function maybeAutoImport(userId: string, everything = false): void {
  void (async () => {
    if (everything) return void (await importNow(userId));
    const last = await readCache<number>(LAST_IMPORT_KEY, userId);
    if (last && Date.now() - last < AUTO_EVERY_MS) return;
    const links = await readCache<number>(LAST_LINKS_KEY, userId);
    const linksFresh = !!links && Date.now() - links < LINKS_EVERY_MS;
    if (Platform.OS === 'web' && !readsGoogle && linksFresh) return; // nothing else to check there
    if (linksFresh) await inLine(() => runImport(userId, false));
    else await importNow(userId);
  })().catch(() => {}); // quiet: the next one tries again
}

export async function lastLinkStates(userId: string): Promise<Record<string, LinkState>> {
  await line; // one's on its way? Its answer is newer.
  return (await readCache<Record<string, LinkState>>(LINK_STATES_KEY, userId)) ?? {};
}

export async function loadSources(userId: string): Promise<SourceSetting[] | null> {
  const { data, error } = await supabase
    .from('calendar_sources')
    .select('calendar_key, name, color, mode, account')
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

// withLinks: false = leave pasted links as they are this time.
async function runImport(userId: string, withLinks: boolean): Promise<ImportResult> {
  let sources = await loadSources(userId);
  if (!sources) return { ok: false, reason: 'offline' };

  // 1. Read every kind at the same time. null = couldn't, so that kind's rows stay as they are.
  const linkKeys = withLinks ? linkKeysToRead(sources) : [];
  const googleKeys = googleKeysToRead(sources);
  readsGoogle = googleKeys.length > 0;
  const [phone, linked, google] = await Promise.all([
    readPhone(phoneKeysToRead(sources)),
    linkKeys.length > 0 ? readLinks() : [], // no shared links: don't bother the server
    readGoogleFor(userId, sources.filter((s) => googleKeys.includes(s.calendar_key))),
  ]);

  // Reading can take 10 seconds. If something was changed or removed meanwhile (here or on
  // another device), go by how it is now.
  if (linkKeys.length + googleKeys.length > 0) sources = await loadSources(userId);
  const stored = await loadEvents(userId);
  if (!sources || !stored) return { ok: false, reason: 'offline' };

  // Links that weren't opened this time keep saying what they said last time.
  const links: Record<string, LinkState> = withLinks
    ? {}
    : ((await readCache<Record<string, LinkState>>(LINK_STATES_KEY, userId)) ?? {});
  for (const key of linkKeys) links[key] = linked?.find((c) => c.key === key)?.status ?? 'retry';
  // Connected on another device only: that one keeps it up to date, so there's nothing to say here.
  const elsewhere = new Set(google.filter((c) => c.status === 'elsewhere').map((c) => c.key));
  for (const c of google) {
    if (c.status === 'elsewhere') delete links[c.key];
    else links[c.key] = c.status;
  }
  const readable = [...(linked ?? []), ...google].filter((c) => c.status === 'ok');
  const okKeys = new Set(readable.map((c) => c.key));

  // Rows from a phone calendar Google has taken over go, once Google's own are really here
  // (their edits move across below).
  const leftovers = leftoverPhoneRows(stored, sources);
  const googleHere = googleKeysToRead(sources).every((key) => okKeys.has(key) || elsewhere.has(key));
  const phoneSide = (phone ? phoneRows(stored) : leftovers).filter((r) => googleHere || !leftovers.includes(r));

  // 2. Work out the difference, comparing only what was really read.
  const plan = planSync([...(phone ?? []), ...readable.flatMap((c) => c.events)], sources, [
    ...phoneSide,
    ...remoteRowsToCompare(stored, sources, okKeys),
  ]);
  for (const id of titlesToClear(stored, sources, okKeys)) plan.update.push({ id, patch: { title: null } });

  // 3. Save it.
  const add = async (rows: CarriedRow[]) => {
    if (rows.length === 0) return true;
    // "Ignore duplicates": if another phone of mine just added the same event, keep that one.
    const { error } = await supabase
      .from('calendar_events')
      .upsert(
        rows.map((row) => ({ ...row, user_id: userId })),
        { onConflict: 'user_id,source_key', ignoreDuplicates: true }
      );
    return !error;
  };

  // Events that bring my edits along go in before their old rows are deleted: if this stops
  // halfway, a hidden event is still hidden.
  const { carried, rest } = carryEdits(plan, stored);
  if (!(await add(carried))) return { ok: false, reason: 'offline' };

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
  const room = Math.max(0, MAX_EVENTS - (stored.length + carried.length - plan.remove.length));
  const inserts = [...rest].sort((a, b) => a.starts_at.localeCompare(b.starts_at)).slice(0, room);
  if (!(await add(inserts))) return { ok: false, reason: 'offline' };

  const added = carried.length + inserts.length;
  if (added + plan.update.length + plan.remove.length > 0) eventsChanged();

  // A phone that may not read its calendar, and nothing else to read: nothing was really imported.
  if (!phone && Platform.OS !== 'web' && sources.every((s) => isPhoneKey(s.calendar_key))) {
    return { ok: false, reason: 'noPermission' };
  }
  await writeCache(LINK_STATES_KEY, userId, links);
  await writeCache(LAST_IMPORT_KEY, userId, Date.now());
  if (withLinks) await writeCache(LAST_LINKS_KEY, userId, Date.now());
  const phoneMissed = !phone && Platform.OS !== 'web' && phoneKeysToRead(sources).length > 0;
  return { ok: true, added, updated: plan.update.length, removed: plan.remove.length, links, phoneMissed };
}

// My shared Google calendars, in the same shape as pasted links. 'stopped' = connect again.
type GoogleReadCalendar = { key: string; status: LinkState | 'elsewhere'; events: PhoneEvent[] };
async function readGoogleFor(userId: string, shared: SourceSetting[]): Promise<GoogleReadCalendar[]> {
  if (shared.length === 0) return [];
  const phone = await phoneAccount(userId);
  const byAccount = new Map<string | null, string[]>();
  for (const s of shared) {
    const account = s.account ?? phone; // no account yet? Before 0033 only a phone could connect
    byAccount.set(account, [...(byAccount.get(account) ?? []), s.calendar_key]);
  }
  const { from, to } = importWindow(new Date());
  const read = async ([email, keys]: [string | null, string[]]): Promise<GoogleReadCalendar[]> => {
    const all = (status: GoogleReadCalendar['status']) => keys.map((key) => ({ key, status, events: [] }));
    if (!email) return all('elsewhere');
    const answer = await askGoogle(userId, email, email === phone, (get) => readGoogle(get, from, to, keys));
    if (!answer.ok) return all(answer.reason === 'notConnected' ? 'elsewhere' : answer.reason === 'notAllowed' ? 'stopped' : 'retry');
    return keys.map((key) => {
      const found = answer.data.find((c) => c.key === key);
      if (!found) return { key, status: 'ok', events: [] }; // deleted on Google: its events go too
      return { key, status: found.events ? 'ok' : 'retry', events: found.events ?? [] };
    });
  };
  return (await Promise.all([...byAccount].map(read))).flat(); // one account failing doesn't stop the others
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
