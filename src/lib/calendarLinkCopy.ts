// The words for calendars added by pasting a link (Profile → Calendar on the website).
// The rest of that page's words are in calendarCopy.ts.

import type { LinkProblem, LinkState } from './calendar/links';
import type { CalendarMode } from './calendar/types';
import { startsAsLine } from './calendarCopy';

export const calendarLinkCopy = {
  // The website's card, with nothing added yet.
  cardTitle: 'Bring your week in.',
  cardLine: (mode: CalendarMode) => `Paste a calendar link and roommates can see when you're free. ${startsAsLine(mode)}`,
  paste: 'Paste calendar link',
  addAnother: 'Add another link',

  // The sheet: paste it…
  pasteTitle: 'Paste your link.',
  pasteLine: 'den. keeps it to check for changes. Roommates never see it.',
  linkLabel: 'calendar link',
  linkPlaceholder: 'https://…',
  check: 'Check it',
  checking: 'Checking…',
  // …then name it.
  foundTitle: 'Found it.',
  nameLabel: 'calendar name',
  nameNote: 'Only you see this name.',
  add: 'Add calendar',
  adding: 'Adding…',
  useAnother: 'Use a different link',
  count: (n: number) =>
    n === 0 ? 'Nothing in the next two weeks.' : `${n} ${n === 1 ? 'event' : 'events'} in the next two weeks`,

  // Finding the link (LinkHelpSheet; the steps are in linkHelp below).
  helpLabel: "where's your calendar?",
  helpOpen: "Where's my link?",
  helpWarning: "Anyone with this link can read that calendar, so don't post it.",
  helpDone: 'Got it',
  helpBack: 'Somewhere else',

  // One linked calendar's sharing sheet.
  remove: 'Remove calendar',
  removeConfirm: 'Tap again to remove',
  removing: 'Removing…',
  removeSubtitle: 'den. forgets the link and its events',
  removeWarning: 'Its events leave your week for everyone.',
  removeFailed: "Couldn't remove it. Try again in a bit.",
  // Apple's link stays open to anyone who has it until it's turned off in Apple's Calendar app.
  removed: (name: string, isApple: boolean) =>
    `${name} is gone.${isApple ? ' You can turn Public Calendar off now.' : ''}`,
};

// Finding the link, one entry per place a calendar can live. Button names go between *stars* (bold).
// They match each company's help page, checked 2026-12-22:
//   Apple    support.apple.com/guide/iphone/share-icloud-calendars-iph7613c4fb/ios (iOS 27)
//   Google   support.google.com/calendar/answer/37648
//   Outlook  support.microsoft.com → "Share your calendar in Outlook.com"
export type HelpKey = 'apple' | 'google' | 'outlook' | 'other';

export const linkHelp: {
  key: HelpKey;
  row: string; // in the list
  title: string; // on its sheet
  steps: string[];
  inOrder: boolean; // numbered; false = different places to look
  onComputer: boolean; // the link only shows on a computer
  notes: string[];
}[] = [
  {
    key: 'apple',
    row: 'Apple',
    title: 'Apple Calendar',
    steps: [
      'Open the *Calendar* app and tap the *Calendars* button.',
      'Tap the *info button* (the i in a circle) next to your calendar. It has to be under *iCloud*.',
      'Turn on *Public Calendar*, then tap *Share Link*.',
      'Tap *Copy*, then come back here.',
    ],
    inOrder: true,
    onComputer: false,
    notes: ['Is yours under Gmail or Outlook in there? Use the Google or Outlook steps instead.'],
  },
  {
    key: 'google',
    row: 'Google',
    title: 'Google Calendar',
    steps: [
      'On a computer, open *calendar.google.com*.',
      'Click the gear at the top right, then *Settings*.',
      'On the left, under *Settings for my calendars*, click your calendar, then *Integrate calendar*.',
      'Copy the link under *Secret address in iCal format*.',
    ],
    inOrder: true,
    onComputer: true,
    notes: [
      'Open den. on that computer and paste it there. It shows up on your phone too.',
      'Not there? Your school may have turned it off.',
    ],
  },
  {
    key: 'outlook',
    row: 'Outlook',
    title: 'Outlook',
    steps: [
      'On a computer, open your calendar at *outlook.com*.',
      'Go to *Settings*, *Calendar*, then *Shared calendars*.',
      'Under *Publish a calendar*, pick your calendar and how much it shows, then click *Publish*.',
      'Copy the *ICS* link, not the HTML one.',
    ],
    inOrder: true,
    onComputer: true,
    notes: [
      'Open den. on that computer and paste it there. It shows up on your phone too.',
      'Not there? Your school may have turned it off.',
    ],
  },
  {
    key: 'other',
    row: 'School or something else',
    title: 'School or something else',
    steps: [
      '*Canvas:* open *Calendar*, then *Calendar Feed*, and copy the link.',
      '*Moodle:* open the calendar, choose *Export calendar*, and get its URL.',
      '*Anywhere else:* look for *Subscribe*, *Export* or *iCal* near the calendar or timetable.',
    ],
    inOrder: false,
    onComputer: false,
    notes: ["It has to be a link. A downloaded file won't work."],
  },
];

// 'Tap *Copy* now' → "Tap ", bold "Copy", " now".
export const splitBold = (text: string): { text: string; bold: boolean }[] =>
  text
    .split('*')
    .map((part, i) => ({ text: part, bold: i % 2 === 1 }))
    .filter((part) => part.text);

// Red, under the box.
export const linkProblemLines: Record<LinkProblem, string> = {
  badLink: "That doesn't look like a link.",
  notCalendar: "That's a web page, not a calendar link.",
  gone: 'That calendar is private or gone. Check the steps and copy it again.',
  retry: "Couldn't open that calendar. Try again in a bit.",
  duplicate: "You've already added that one.",
  full: "That's 10 links, the most den. can keep. Remove one first.",
  noSuite: 'Join a suite first.',
  offline: "Couldn't reach den. Try again in a bit.",
};

// Under a calendar's name in the list. undefined = nothing to say.
export const linkStateLine = (state: LinkState | undefined): string | undefined =>
  state === 'stopped' ? 'Link stopped working' : state === 'retry' ? "Couldn't check just now" : undefined;
