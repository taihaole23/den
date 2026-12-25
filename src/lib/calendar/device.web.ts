// The website's stand-in for device.ts: there's no phone calendar to read in a browser,
// so permission is always "no" and every list is empty. (On the website, calendars are
// added by pasting a link instead: links.ts.)

import type { PhoneCalendar, PhoneEvent } from './merge';

export async function hasCalendarPermission(): Promise<boolean> {
  return false;
}

export async function askCalendarPermission(): Promise<'granted' | 'denied'> {
  return 'denied';
}

export async function listPhoneCalendars(): Promise<PhoneCalendar[]> {
  return [];
}

export async function readPhoneEvents(_keys: string[], _from: Date, _to: Date): Promise<PhoneEvent[]> {
  return [];
}

export async function describePhoneCalendars(_modes: Map<string, string>, _now: Date): Promise<string> {
  return 'No phone calendar on the website.';
}
