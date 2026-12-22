// Turns suite data into the short, friendly lines shown on the Home screen,
// plus what den. says when creating or joining a suite doesn't work (at the bottom).

import type { Member } from './members';
import type { OwnerProblem, RenameProblem, SuiteProblem, SuiteActionProblem } from './suite';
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
  tooManyTries: "That's a lot of wrong codes. Take a breather and try again in an hour.",
  alreadyInSuite: (name) => (name ? `You're already in ${name}. Taking you there…` : "You're already in a suite. Taking you there…"),
  noProfile: "We don't have your name yet. Head back a step and add it?",
  signedOut: "You're not signed in. Head back and sign in with your email.",
  offline: "Can't reach den. right now. Check your connection and try again?",
  unknown: "That didn't work. Give it another tap?",
};

// ─── Tapped an invite link (src/app/join/[code].tsx) ──────────────────────────
// "Jordan's in." / "Jordan and Sam are in." / "Jordan, Sam and Priya are in." / "…and 2 more are in."
function whoIsIn(names: string[]): string {
  if (names.length === 0) return "Nobody's moved in yet. You'd be first.";
  if (names.length === 1) return `${names[0]}'s in.`;
  const shown = names.length > 3 ? [...names.slice(0, 3), `${names.length - 3} more`] : names;
  return `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]} are in.`;
}

export const joinCopy = {
  // The "Join Suite 4B?" card.
  title: "you're invited.",
  looking: 'Looking up that suite…',
  question: (suiteName: string) => `Join ${suiteName}?`,
  whoIsIn,
  join: 'Join',
  notNow: 'Not now',
  // Already in the suite the link is for (then Home by itself).
  alreadyTitle: 'welcome back.',
  alreadyIn: (suiteName: string | null) => (suiteName ? `You're already in ${suiteName}.` : "You're already in a suite."),
  alreadyLine: 'Taking you home…',
  // In a different suite. (Also shown for your own suite's OLD code, so it doesn't say "another".)
  elsewhereTitle: 'one at a time.',
  elsewhereLine: (suiteName: string) => `You're in ${suiteName}.`,
  elsewhereHint: 'Leave it first (in Settings) to join a different one.',
  goHome: 'Back home',
  // The link didn't work: [bold line, muted line]. badCode also covers a
  // code the owner has since reset.
  problemTitle: "that link didn't work.",
  problems: {
    badCode: ["That code's gone stale.", 'Ask your roommate for a fresh link, or type their code instead.'],
    suiteFull: ["That suite's full up (8 max).", "Ask them if there's room, or start your own."],
    tooManyTries: ["That's a lot of wrong codes.", 'Take a breather and try again in an hour.'],
    offline: ["Can't reach den. right now.", 'Check your connection, then try again.'],
    unknown: ['Something went sideways.', 'Give it another go, or type the code instead.'],
    noProfile: ["We don't have your name yet.", 'Head back a step and add it?'],
    signedOut: ["You're not signed in.", 'Sign in, then tap the link again.'],
  } satisfies Record<Exclude<SuiteActionProblem, 'alreadyInSuite'>, [title: string, line: string]>,
  // Under the Join button when joining fails but trying again might work.
  joinProblems: {
    offline: suiteErrorCopy.offline,
    unknown: suiteErrorCopy.unknown,
  },
  typeInstead: 'Type a code instead',
  tryAgain: 'Try again',
};

// The same link, tapped in iPhone Safari by someone who isn't signed in
// (src/components/join/InviteOnIphone.tsx). No suite name: that needs sign-in.
export const inviteOnIphoneCopy = {
  title: joinCopy.title,
  line: 'Your roommates saved you a spot. Add den. to your iPhone, then use this code to get in.',
  codeLabel: 'Your suite code',
  copy: { idle: 'Copy code', copied: 'Copied', failed: "Couldn't copy" },
  add: 'Add to iPhone',
  stay: 'Join in Safari instead',
  already: 'Already have den.? Open it and type the code.',
};

// ─── The line under the code box on "find your suite." (src/app/onboarding/suite.tsx) ───
export const codeHintCopy = {
  idle: "Tapped an invite link? You'll skip this step.",
  // The iPhone home-screen app: links open in Safari there, so nobody skips this step.
  idleIphoneApp: 'Copied the code? Just tap Paste.',
  paste: 'Paste',
  nothingToPaste: 'No den. code in there. Copy it again?',
  pasteRefused: "Couldn't paste. Type it in instead.",
};

// ─── The QR scanner (src/app/scan.tsx) ────────────────────────────────────────
// Joining problems use suiteErrorCopy above, so the scanner and typing a code say the same thing.
export const scanCopy = {
  title: 'point it at the code.',
  hint: "Your roommate's invite QR. We'll do the rest.",
  notDen: "That's not a den. code.",
  joining: 'Got it. Letting you in…',
  joined: "You're in.",
  typeInstead: 'Type the code instead',
  close: 'Close the scanner',
  // Camera not allowed.
  deniedTitle: "camera's off.",
  deniedLine: 'den. needs the camera to scan. You can type the code instead.',
  allow: 'Allow camera',
  openSettings: 'Open settings',
};

// ─── Leaving the suite (Settings) ─────────────────────────────────────────────
// The warning under "Tap again to leave", worked out the moment you tap, from the people
// Home has loaded. It picks the next owner the same way the database does
// (handle_member_left in 0001_init.sql): the earliest to join, ties broken by id. members.ts
// already loads people in exactly that order, so it's simply the first one who isn't me.
export function leaveWarning(members: Member[] | null, myId: string | null, suiteName: string): string {
  const others = members?.filter((m) => m.id !== myId) ?? null;
  const meMember = members?.find((m) => m.id === myId);

  if (others === null || !meMember) return "You'll need a new code to get back in."; // not loaded: keep it general
  if (others.length === 0) return `You're the last one here. ${suiteName} and its list will be deleted.`;
  if (meMember.role === 'owner') return `${others[0].name} becomes the owner.`;
  return "You'll need a new code to get back in.";
}

export const leaveCopy = {
  title: 'Hold to leave',
  // The tap-twice version, used instead when a screen reader is on (holding is awkward there).
  screenReaderTitle: 'Leave suite',
  confirmTitle: 'Tap again to leave',
  busyTitle: 'Leaving…',
  subtitle: (suiteName: string) => `You're in ${suiteName}`,
  problems: {
    offline: "Can't reach den. right now. You're still in.",
    signedOut: "You're signed out. Sign in and try again.",
    unknown: "That didn't work. You're still in.",
  } satisfies Record<SuiteProblem, string>,
};

// ─── Owner buttons (roommate screen + Invite sheet) ───────────────────────────
// Shared by Remove and New code. `notInSuite` only happens on Remove.
const ownerProblems = {
  notOwner: "Only the suite's owner can do that.",
  notInSuite: "They're not in the suite any more.",
  useLeave: "That's you! Leaving lives in Settings.",
  offline: "Can't reach den. right now. Nothing changed.",
  signedOut: "You're signed out. Sign in and try again.",
  unknown: "That didn't work. Nothing changed.",
} satisfies Record<OwnerProblem, string>;

// Hold to remove (the same hold-and-shake row as Leave suite).
export const removeCopy = {
  title: 'Hold to remove',
  screenReaderTitle: 'Remove from suite', // the tap-twice version, when a screen reader is on
  confirmTitle: 'Tap again to remove',
  busyTitle: 'Removing…',
  subtitle: (name: string) => `Take ${name} out of the suite`,
  // Shown while holding.
  warning: (name: string) => `${name}'s out, and your invite code changes so they can't walk back in.`,
  problems: ownerProblems,
};

export const newCodeCopy = {
  button: 'New code',
  confirm: 'Tap again: old code stops working',
  busy: 'Making a new one…',
  done: 'New code ready',
  problems: ownerProblems,
};

// ─── Find your suite, after being removed ─────────────────────────────────────
export const removedCopy = {
  title: (suiteName: string) => `You were removed from ${suiteName}.`,
  line: 'Got a new code? Pop it in below.',
};

// ─── Renaming the suite (Settings, owner only) ────────────────────────────────
export const renameCopy = {
  title: 'Suite name',
  rename: 'Rename',
  save: 'Save',
  saving: 'Saving…',
  hint: 'Everyone sees it', // under the box while typing
  placeholder: 'Suite 4B', // same as onboarding's "name your suite."
  ownerOnly: (owner: string | null) => (owner ? `Only ${owner} can rename it` : 'Only the owner can rename it'),
  problems: {
    notOwner: "Only the suite's owner can rename it.",
    badName: 'Give it a name first (up to 24 letters).',
    offline: "Can't reach den. right now. The name didn't change.",
    signedOut: "You're signed out. Sign in and try again.",
    unknown: "That didn't work. The name didn't change.",
  } satisfies Record<RenameProblem, string>,
};
