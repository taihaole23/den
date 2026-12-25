// Calendars added by pasting a link. A web page can't open another site's files, so den.'s
// server function does it (supabase/functions/calendar-link). These are the app's questions to it.
//
//   checkLink(link)        → what's in it: name, colour, how many events. Saves nothing.
//   addLink(link, name)    → saves it. The server saves it as "Not shared";
//                            the Calendar page then sets it to match your other calendars. Answers with its key.
//   readLinks()            → the events of my saved, shared links (sync.ts imports them).
//                            null = den. itself couldn't be reached.
//   removeLink(userId, key) → forget one: its settings row (the database deletes the link with
//                            it), then its events.
//
// A link can open someone's whole calendar, so treat it like a password: it goes to the server
// and nowhere else. Never log it. Nothing here can read a saved one back.

import { FunctionsFetchError } from '@supabase/supabase-js';

import { phoneTimeZone } from '../notificationPrefs';
import { supabase } from '../supabase';
import type { PhoneEvent } from './merge';
import { importWindow } from './phoneRead';

export type LinkState = 'ok' | 'stopped' | 'retry'; // stopped = gone, retry = couldn't check just now
export type LinkProblem =
  | 'badLink'
  | 'notCalendar'
  | 'gone'
  | 'retry'
  | 'duplicate'
  | 'full'
  | 'noSuite'
  | 'offline'; // the only one that isn't the server's: den. couldn't be reached

type Failed = { ok: false; reason: LinkProblem };
export type CheckResult = { ok: true; name: string; color: string; count: number } | Failed;
export type AddResult = { ok: true; key: string } | Failed;
export type LinkCalendar = { key: string; status: LinkState; events: PhoneEvent[] };

// How the server sends an event: times as text, and no calendar key (it's on the calendar).
type SentEvent = Omit<PhoneEvent, 'calendarKey' | 'start' | 'end'> & { start: string; end: string };
type ReadAnswer = { ok: true; calendars: { key: string; status: LinkState; events: SentEvent[] }[] } | Failed;

export const checkLink = (link: string) => ask<CheckResult>({ action: 'check', link });

export const addLink = (link: string, name: string) => ask<AddResult>({ action: 'add', link, name });

export async function readLinks(): Promise<LinkCalendar[] | null> {
  const answer = await ask<ReadAnswer>({ action: 'read' });
  if (!answer.ok) return null;
  return answer.calendars.map(({ key, status, events }) => ({
    key,
    status,
    events: events.map((e) => ({ ...e, calendarKey: key, start: new Date(e.start), end: new Date(e.end) })),
  }));
}

// If the second step fails, trying again works, and so does the next import (it clears events
// whose calendar is gone).
export async function removeLink(userId: string, key: string): Promise<boolean> {
  const source = await supabase.from('calendar_sources').delete().eq('user_id', userId).eq('calendar_key', key);
  if (source.error) return false;
  const events = await supabase.from('calendar_events').delete().eq('user_id', userId).eq('calendar_key', key);
  return !events.error;
}

async function ask<T extends { ok: boolean }>(question: Record<string, string>): Promise<T | Failed> {
  const { from, to } = importWindow(new Date());
  const { data, error } = await supabase.functions.invoke('calendar-link', {
    method: 'POST',
    body: { ...question, timeZone: phoneTimeZone() ?? 'UTC', from: from.toISOString(), to: to.toISOString() },
  });
  if (!error && data) return data as T;
  if (__DEV__ && error) console.warn('[den] calendar-link failed:', error.name); // never the message or the link
  return { ok: false, reason: error instanceof FunctionsFetchError ? 'offline' : 'retry' };
}
