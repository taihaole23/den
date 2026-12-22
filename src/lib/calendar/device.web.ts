// The website's stand-in for device.ts: there's no phone calendar to read in a browser,
// so permission is always "no" and every list is empty. (On the website, calendars are
// added by pasting a link instead: links.ts.)

import type { PhoneEvent } from './merge';

export type PhoneCalendar = { key: string; name: string; color: string };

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
