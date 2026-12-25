// Every line of text on Profile → Calendar ("your calendar.", src/app/calendar.tsx) and its
// sheets, in one place so the voice stays the same. (Adding by link: calendarLinkCopy.ts.)

import type { ImportResult } from './calendar/sync';
import type { CalendarMode, EventKind } from './calendar/types';

// How each calendar can be shared, in the order the sheet lists them. `example` is what a
// roommate would see for one event: the screen fills in a real title from that calendar
// when it has one, so the difference between the four is easy to see.
export const modeOptions: {
  mode: CalendarMode;
  label: string; // the sheet's option and the row's value
  line: string; // one line under it
  example: { title: 'real' | 'Busy'; kind: EventKind } | null; // null = nothing shows
}[] = [
  { mode: 'off', label: 'Not shared', line: 'Roommates see nothing from this calendar.', example: null },
  { mode: 'titles', label: 'Shared · titles', line: 'Event names and times.', example: { title: 'real', kind: 'busy' } },
  { mode: 'busy', label: 'Shared · "Busy"', line: 'Just the times. Event names stay hidden.', example: { title: 'Busy', kind: 'busy' } },
  { mode: 'team', label: 'Shared · team', line: 'Names and times, tagged Team. For practice, clubs, group work.', example: { title: 'real', kind: 'team' } },
];

export const modeLabel = (mode: CalendarMode) => modeOptions.find((o) => o.mode === mode)?.label ?? '';

export const kindLabels: Record<EventKind, string> = { busy: 'Busy', free: 'Free', team: 'Team' };

// The end of both "Bring your week in." cards: how the calendar you're about to add starts out
// (modeForNew in merge.ts).
export const startsAsLine = (mode: CalendarMode) =>
  mode === 'off'
    ? 'It starts as Not shared, like your other calendars.'
    : mode === 'busy'
      ? "They'll see just the times, like your other calendars."
      : "They'll see event names and times until you change what it shares.";

export const calendarCopy = {
  title: 'your calendar.',

  // The preview of my week as roommates see it (SchedulePreview), at the bottom of Home.
  profileLabel: 'calendar', // Profile's section label above the row
  previewEmpty: "Roommates see this for now. Share a calendar and your week shows up here.",
  // Connected and shared, but there's nothing to draw.
  connectedEmptyTitle: 'Nothing on yet.',
  connectedEmpty: "Your calendar's connected. Events with a start and end time show up here.",
  rowTitle: 'Calendar', // Profile's row into this page
  rowSubtitle: 'Choose what each calendar shares',

  // Not connected yet (phone).
  connectTitle: 'Bring your week in.',
  connectLine: (mode: CalendarMode) =>
    `den. reads the calendar on your phone so roommates can see when you're free. ${startsAsLine(mode)}`,
  connect: 'Connect calendar',

  // Google, straight from Google.
  googleTitle: 'Bring your week in.',
  googleLine: (mode: CalendarMode) => `Connect Google Calendar once and your week stays up to date. ${startsAsLine(mode)}`,
  googleConnect: 'Connect Google Calendar',
  phoneInstead: "Use this phone's calendar instead",
  // Already sharing the phone's calendars.
  googleSwitchTitle: 'Use Google Calendar?',
  googleSwitchLine: 'Get new events straight from Google, so they show up sooner. What you share and hide stays the same.',
  // It was connected, but Google wants to be asked again (or this is a new phone).
  googleAgainTitle: 'Google Calendar let go.',
  googleAgainLine: 'Connect again to keep your week up to date.',
  googleConnected: 'Google Calendar is in.',
  googleProblems: {
    notAllowed: 'den. needs both calendar boxes ticked. Try again.',
    noPlayServices: "This phone doesn't have Google Play services.",
    offline: "Couldn't reach Google. Try again in a bit.",
    noSuite: 'Join a suite first, then connect your calendar.',
    full: "That's five Google accounts already. Disconnect one first.",
    other: "Google Calendar didn't connect. Try again in a bit.",
  },
  // One Google account's section: its email, its calendars, then these.
  googleNoAccount: 'google calendar', // listed before den. kept which account it was
  connectAgain: 'Connect again',
  connectAgainLine: 'Google stopped sharing it with den.',
  connectAgainOnWeb: 'Google stopped sharing this account. Connect it again on the website.',
  connectHere: 'Connect it here too',
  connectHereLine: 'So you can change what it shares from here',
  onOtherDevice: 'Connected on your other device, which keeps it up to date.',
  disconnect: 'Disconnect',
  disconnectConfirm: 'Tap again to disconnect',
  disconnecting: 'Disconnecting…',
  disconnectLine: 'Its calendars and events leave den.',
  disconnectWarning: 'On your phone and the website. Your real calendar stays as it is.',
  disconnected: (email: string) => `${email} is disconnected.`,
  disconnectFailed: "Couldn't disconnect. Try again in a bit.",

  // Adding more.
  addLabel: 'add another',
  addGoogleTitle: 'Google account',
  addGoogleLine: 'School, work, personal: each gets its own list',
  addLinkTitle: 'Calendar link',
  addLinkLine: 'Apple, Outlook and others',
  addPhoneTitle: "This phone's calendars",
  addPhoneLine: 'Samsung, Outlook and others',
  connecting: 'Connecting…',

  // Permission said no (or was taken back in the phone's settings).
  deniedTitle: "den. can't see your calendar.",
  deniedLine: "Allow Calendar for den. in your phone's settings, then come back here.",
  openSettings: 'Open settings',

  // The website, when there are calendars from an Android phone in the list (they can't be changed there).
  webPhoneNote: 'Change calendars from your phone in the den. app.',

  // Calendars.
  calendarsLabel: 'calendars',
  otherCalendarsLabel: 'other calendars', // below the Google accounts
  calendarsNote: 'tap to choose what shows',
  allOff: 'Nothing is shared right now. Tap a calendar to pick what roommates see.',
  noPhoneCalendars: 'No calendars on this phone yet. Add one in your calendar app.',
  modeSheetTitle: (name: string) => name,
  modeSheetLine: 'What roommates see from this calendar.',
  exampleLabel: 'they see',
  exampleNothing: 'Nothing',
  exampleFallbackTitle: 'Chem lab', // when this calendar has no event names to borrow
  modeSaved: (name: string, mode: CalendarMode) =>
    mode === 'off' ? `${name} is private now.` : `${name}: ${modeLabel(mode).toLowerCase()}.`,

  // Events (in my detailed week).
  edited: 'Edited',
  hidden: 'Hidden',
  edit: 'Edit', // the pill on an event's card in my detailed week
  today: 'Today',
  tomorrow: 'Tomorrow',

  // Import + reset.
  importTitle: 'Import updates',
  importSubtitle: 'den. also checks each time you open it',
  importing: 'Checking your calendar…',
  resetTitle: 'Hold to reset calendar',
  resetBusy: 'Resetting…',
  resetSubtitle: 'Forget every calendar and start over',
  resetWarning: 'Your week leaves den., with your edits and pasted links. Your real calendar stays as it is.',
  resetScreenReaderTitle: 'Reset calendar',
  resetScreenReaderConfirm: 'Tap again to reset',
  resetDone: "Fresh start. Nothing is shared now.",
  resetFailed: "Couldn't reset. Try again in a bit.",

  footer: 'Only your suite sees what you share. All-day events stay off den.',

  // The event sheet.
  nameLabel: 'name roommates see',
  kindLabel: 'counts as',
  save: 'Save',
  hide: 'Hide from roommates',
  show: 'Show it again',
  undoEdits: "Use my calendar's version",
  saved: 'Saved.',
  hiddenDone: "Hidden. Roommates won't see it.",
  shownDone: 'Back on your schedule.',
  saveFailed: "Couldn't save. Try again in a bit.",
};

// "Today", "Tomorrow", then "Fri 25".
export function dayHeading(day: Date, now: Date): string {
  // Both at midnight first, so 2:30 pm today still counts as today.
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const that = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const diff = Math.round((that.getTime() - today.getTime()) / 86_400_000); // rounds away DST hours
  if (diff === 0) return calendarCopy.today;
  if (diff === 1) return calendarCopy.tomorrow;
  // Built by hand: the date formatter writes "25 Fri" for this combination.
  return `${day.toLocaleDateString('en-US', { weekday: 'short' })} ${day.getDate()}`;
}

// The toast after Import updates (or after picking how a calendar is shared).
export function importToast(result: ImportResult): string {
  if (!result.ok) {
    if (result.reason === 'noPermission') return "den. can't see your calendar right now.";
    return "Couldn't reach den. Try again in a bit.";
  }
  const parts = [
    result.added > 0 && `${result.added} new`,
    result.updated > 0 && `${result.updated} changed`,
    result.removed > 0 && `${result.removed} gone`,
  ].filter(Boolean);
  // A calendar that couldn't be read. For Google and pasted links, its row says why.
  const missed = result.phoneMissed || Object.values(result.links).some((state) => state !== 'ok');
  if (parts.length === 0) return missed ? "Couldn't check every calendar." : 'Up to date.';
  return `${parts.join(', ')}.${missed ? " Couldn't check every calendar." : ''}`;
}

// Profile's Calendar row: "Off", or how many calendars are shared.
export function settingsRowValue(sharedCount: number | null): string | undefined {
  if (sharedCount === null) return undefined; // still loading: show nothing rather than guess
  return sharedCount === 0 ? 'Off' : `${sharedCount} shared`;
}

// The Calendar tab on a computer (src/components/board/BoardCalendar.tsx).
export const boardCalendarCopy = {
  you: 'You',
  showMine: 'Show your week',
  showTheirs: (name: string) => `Show ${name}'s week`,
  thisWeek: 'This week',
  nextWeek: 'Next week',
  nothing: 'Nothing on the calendar this week.',
  nothingNext: 'Nothing on the calendar next week.',
  onlyMyPlans: 'Just your plans for now. Connect a calendar to fill in the rest.',
  onlyPlans: (name: string) => `Just plans for now. ${name} hasn't shared a calendar.`,
  openPlan: 'Open plan',
  failedTitle: "Couldn't load this week.",
  failedLine: "den. can't reach the calendar right now.",
  retry: 'Try again',
};
