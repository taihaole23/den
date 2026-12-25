// Reading the phone's own calendar (Android's calendar store, which Google Calendar and
// most calendar apps sync into). Read only: den. never adds, changes or deletes anything
// there. The app isn't even allowed to (app.json blocks WRITE_CALENDAR).
//
//   hasCalendarPermission()          → already allowed? (never shows a popup)
//   askCalendarPermission()          → shows Android's "Allow den. to access your calendar?"
//   listPhoneCalendars()             → the calendars on this phone, with names and colours
//   readPhoneEvents(keys, from, to)  → events in those calendars between the two dates
//   describePhoneCalendars(modes, now) → developer only: what the phone hands den., as text
//
// device.web.ts stands in for this file on the website, where there's no phone calendar.
//
// Uses expo-calendar's newer API (getCalendars / listEvents). The older names
// (getEventsAsync…) now throw unless imported from 'expo-calendar/legacy'.

import { PermissionsAndroid, Platform } from 'react-native';
import * as Calendar from 'expo-calendar';

import type { PhoneCalendar, PhoneEvent } from './merge';
import { normalizeColor, toPhoneEvents, type RawEvent } from './phoneRead';

const NAME_MAX = 80; // the database allows 80 (calendar_sources.name)

// Android: ask for READ_CALENDAR alone. expo-calendar's own request asks for read AND
// write together, and since write is blocked it would answer "denied" even after "Allow".
export async function hasCalendarPermission(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      return await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_CALENDAR);
    }
    return (await Calendar.getCalendarPermissions()).granted;
  } catch {
    return false;
  }
}

export async function askCalendarPermission(): Promise<'granted' | 'denied'> {
  try {
    if (Platform.OS === 'android') {
      const answer = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CALENDAR);
      return answer === PermissionsAndroid.RESULTS.GRANTED ? 'granted' : 'denied';
    }
    return (await Calendar.requestCalendarPermissions()).granted ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

export async function listPhoneCalendars(): Promise<PhoneCalendar[]> {
  const calendars = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
  return calendars
    .filter((c) => c.isVisible !== false) // hidden in the calendar app → hidden here too
    .map((c) => ({
      key: c.id,
      name: (c.title || c.name || 'Calendar').slice(0, NAME_MAX),
      color: normalizeColor(c.color),
      account: c.source?.type === 'com.google' ? (c.source.name ?? null) : null,
      owner: c.ownerAccount ?? null,
    }));
}

export async function readPhoneEvents(keys: string[], from: Date, to: Date): Promise<PhoneEvent[]> {
  if (keys.length === 0) return [];

  // Whose calendar is it? Used to tell "me" apart from other people on the guest list.
  const owners = new Map<string, string | undefined>();
  for (const c of await Calendar.getCalendars(Calendar.EntityTypes.EVENT)) owners.set(c.id, c.ownerAccount);

  const events = await Calendar.listEvents(keys, from, to);
  const raw = await Promise.all(
    events.map(
      async (e): Promise<RawEvent> => ({
        id: e.id,
        calendarId: e.calendarId,
        title: e.title,
        startDate: e.startDate,
        endDate: e.endDate,
        allDay: e.allDay,
        recurring: !!e.recurrenceRule,
        status: e.status,
        hasGuests: await hasOtherPeople(e, owners.get(e.calendarId)),
      })
    )
  );
  return toPhoneEvents(raw);
}

// For Settings → developer → "What's on my phone's calendar?". For each calendar: is it shown and
// synced on the phone, how does den. share it, and which events does Android have for today and
// tomorrow. An event missing HERE never reached den. Reads each calendar on its own, so one that
// fails says so without hiding the rest. Shown on screen only: never log it, it has event names.
export async function describePhoneCalendars(modes: Map<string, string>, now: Date): Promise<string> {
  if (!(await hasCalendarPermission())) return 'Calendar permission: NO';
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);
  const parts: string[] = [];
  try {
    for (const c of await Calendar.getCalendars(Calendar.EntityTypes.EVENT)) {
      const flags = [
        `den: ${modes.get(c.id) ?? 'not listed'}`,
        c.isVisible === false ? 'HIDDEN' : 'visible',
        c.isSynced === false ? 'SYNC OFF' : 'synced',
      ].join(', ');
      let events: string;
      try {
        const found = await Calendar.listEvents([c.id], from, to);
        events = found
          .map((e) => {
            const start = new Date(e.startDate);
            const time = `${start.getMonth() + 1}/${start.getDate()} ${start.getHours()}:${String(start.getMinutes()).padStart(2, '0')}`;
            return `  ${e.allDay ? 'all-day' : time} ${e.title ?? '(no title)'}`;
          })
          .join('\n');
      } catch (error) {
        events = `  READ FAILED: ${error instanceof Error ? error.message : 'unknown'}`;
      }
      parts.push(`${c.title || c.name || 'Calendar'} (${flags})\n${events || '  nothing today or tomorrow'}`);
    }
  } catch (error) {
    parts.push(`READ FAILED: ${error instanceof Error ? error.message : 'unknown'}`);
  }
  return parts.join('\n\n') || 'No calendars on this phone.';
}

// Anyone on the guest list besides the calendar's owner? (A solo event usually lists nobody,
// or only its owner.) If the list can't be read, count it as no guests.
async function hasOtherPeople(event: Calendar.ExpoCalendarEvent, owner: string | undefined): Promise<boolean> {
  try {
    const attendees = await event.getAttendees();
    if (!owner) return attendees.length > 1;
    const me = owner.toLowerCase();
    return attendees.some((a) => (a.email ?? '').toLowerCase() !== me);
  } catch {
    return false;
  }
}
