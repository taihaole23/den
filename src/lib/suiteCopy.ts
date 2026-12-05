// Turns suite data into the short, friendly lines shown on the Home screen,
// plus what den. says when creating or joining a suite doesn't work (at the bottom).

import type { SuiteActionProblem } from './suite';
import type { StatusKey } from '../theme';

// Someone with a CURRENT status. Home only passes these in: run-out statuses and
// "no status yet" don't count towards the banner or the headcount.
export type Present = { name: string; status: StatusKey };

export type Vibe = {
  status: StatusKey; // decides the banner's colour and icon
  message: string;
};

// The one thing everyone should know right now, most important first.
// Returns null when there's nothing worth saying (the banner then hides).
export function getVibe(people: Present[]): Vibe | null {
  const sleeper = people.find((p) => p.status === 'sleeping');
  if (sleeper) return { status: 'sleeping', message: `${sleeper.name}'s asleep. Tiptoe mode.` };

  const host = people.find((p) => p.status === 'guests');
  if (host) return { status: 'guests', message: `${host.name} has people over. Say hi.` };

  const hanger = people.find((p) => p.status === 'hang');
  if (hanger) return { status: 'hang', message: `${hanger.name}'s down to hang. Go say hey.` };

  return null;
}

// e.g. "2 home · 1 asleep · 1 out". Parts with zero people are left out.
export function getHeadcount(people: Present[]): string {
  const asleep = people.filter((p) => p.status === 'sleeping').length;
  const out = people.filter((p) => p.status === 'out').length;
  const home = people.length - asleep - out; // studying, guests, hang all count as home

  return [
    home > 0 && `${home} home`,
    asleep > 0 && `${asleep} asleep`,
    out > 0 && `${out} out`,
  ]
    .filter(Boolean)
    .join(' · ');
}

// e.g. "Thursday night"
export function getDayLine(now: Date = new Date()): string {
  const day = now.toLocaleDateString('en-US', { weekday: 'long' });
  const hour = now.getHours();
  const part =
    hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 21 ? 'evening' : 'night';
  return `${day} ${part}`;
}

// ─── Home, when there are no roommate rows to show ───────────────────────────
export const homeCopy = {
  justYouTitle: 'just you so far.',
  justYouLine: 'Share your code and your roommates show up here.',
  justYouButton: 'Invite roommates',
  offlineTitle: "can't reach den. right now.",
  offlineLine: 'Pull down to try again.',
  refreshFailed: "couldn't check. try again?", // replaces "all caught up." when a refresh fails
};

// ─── When creating / joining a suite doesn't work ─────────────────────────────
// Short, light, never a raw error. Change any line here to change what's shown.
// (alreadyInSuite takes the suite's name, because the app then takes you there.)
type ProblemCopy = { [K in Exclude<SuiteActionProblem, 'alreadyInSuite'>]: string } & {
  alreadyInSuite: (suiteName: string | null) => string;
};

export const suiteErrorCopy: ProblemCopy = {
  badCode: "Hmm, that code doesn't ring a bell. Double-check it?",
  suiteFull: "That suite's full up (8 max). Ask them if there's room?",
  alreadyInSuite: (name) => (name ? `You're already in ${name}. Taking you there…` : "You're already in a suite. Taking you there…"),
  noProfile: "We don't have your name yet. Head back a step and add it?",
  signedOut: "You're not signed in. Head back and sign in with your email.",
  offline: "Can't reach den. right now. Check your connection and try again?",
  unknown: "That didn't work. Give it another tap?",
};
