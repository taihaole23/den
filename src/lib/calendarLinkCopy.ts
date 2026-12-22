// The words for calendars added by pasting a link (Profile → Calendar on the website).
// The rest of that page's words are in calendarCopy.ts.

import type { LinkProblem, LinkState } from './calendar/links';

export const calendarLinkCopy = {
  // The website's card, with nothing added yet.
  cardTitle: 'Bring your week in.',
  cardLine: "Paste a calendar link and roommates can see when you're free. You pick what it shares.",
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

  // One linked calendar's sharing sheet.
  busyLine: 'Just the times. Names are never saved.',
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
