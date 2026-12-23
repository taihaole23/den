// The words and little rules behind the Map tab:
//   - how fresh someone's spot is (live / recent / idle)
//   - "12m ago" under a pin, "12 min ago" on the card
//   - the one line on the card ("at home · 1 min ago")
//   - who gets a pin at all (pinSpot: only people sharing a spot)
//   - what to say when your own location can't be turned on (locationProblemLine)
//   - the words around the suite's home spot and its picker (homeCopy)

import { Platform } from 'react-native';

import type { LngLat, MapPerson, SuiteHome } from '../data/mockMap';
import type { HomeProblem } from './suite';
import type { LocationProblem } from '../state/MyLocation';

const MINUTE = 60_000;
const LIVE_FOR = 5 * MINUTE; // newer than this: pulsing ring
const IDLE_AFTER = 24 * 60 * MINUTE; // older than this: faded pin, "gone quiet"
const HOME_RADIUS_M = 100; // this close to the home spot counts as "at home"

// An approximate spot is the middle of a square about 1 km wide, so the person can be up to
// ~0.8 km from it. The circle on the map is this big, so they're always somewhere inside it.
export const ROUGH_RADIUS_M = 800;

export type Freshness = 'live' | 'recent' | 'idle' | 'off';

export function freshness(person: MapPerson, now: number): Freshness {
  if (!person.sharing || person.updatedAt === undefined) return 'off';
  const age = now - person.updatedAt;
  if (age < LIVE_FOR) return 'live';
  if (age > IDLE_AFTER) return 'idle';
  return 'recent';
}

// Short, for under a pin: "now", "12m ago", "3h ago", "2d ago".
export function agoShort(updatedAt: number, now: number): string {
  const min = Math.max(0, Math.floor((now - updatedAt) / MINUTE));
  if (min < 1) return 'now';
  if (min < 60) return `${min}m ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

// Longer, for the card: "just now", "1 min ago", "3 hr ago", "2 days ago".
export function agoLong(updatedAt: number, now: number): string {
  const min = Math.max(0, Math.floor((now - updatedAt) / MINUTE));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1 day ago' : `${days} days ago`;
}

// Straight-line distance in metres between two spots (the "haversine" formula).
export function metresBetween(a: LngLat, b: LngLat): number {
  const R = 6_371_000; // Earth's radius in metres
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// The one line under the name on the card.
// No home spot yet: we can't tell "home" from "out", so it just says how fresh the spot is.
export function whereLine(person: MapPerson, home: SuiteHome | null, now: number): string {
  if (person.sharing && !person.at) return 'finding you…'; // switched on, waiting for the first fix
  const fresh = freshness(person, now);
  if (fresh === 'off' || !person.at || person.updatedAt === undefined) {
    return person.isMe ? "location off · roommates can't see you" : 'not sharing their location';
  }
  const ago = agoLong(person.updatedAt, now);
  if (fresh === 'idle') return `gone quiet · last seen ${ago}`;
  if (person.rough) {
    const near = home && metresBetween(person.at, home.at) <= ROUGH_RADIUS_M;
    return `${near ? 'near home' : 'roughly here'} · ${ago}`;
  }
  if (!home) return `on the map · ${ago}`;
  const place = metresBetween(person.at, home.at) <= HOME_RADIUS_M ? 'at home' : 'out and about';
  return `${place} · ${ago}`;
}

// Where each person's pin goes: their spot, if they're sharing one. Everyone else (not sharing,
// or switched on but no spot yet) gets no pin; they're still in the avatar row, greyed out.
// (Decided 2026-12-08: parking them in a row under the home pin looked like random bubbles.)
export function pinSpot(person: MapPerson): LngLat | null {
  return person.sharing && person.at ? person.at : null;
}

// The card line when your own location couldn't be turned on (see src/state/MyLocation.tsx).
export function locationProblemLine(problem: LocationProblem): string {
  if (problem === 'denied') return 'no permission, no pin. you can change your mind.';
  if (problem === 'unavailable') return "can't find you right now. is location on?";
  return Platform.OS === 'web'
    ? "location's blocked. allow it in your browser's site settings."
    : "location's off for den. turn it on in your phone's settings.";
}

// ─── The suite's home spot (Map step 5) ───────────────────────────────────────
export const homeCopy = {
  // The card when you tap the home pin.
  line: "the suite's home base",
  move: 'Move',
  // No home spot yet (owner only).
  promptTitle: 'no home spot yet.',
  promptLine: "pin your building so the map knows where 'home' is.",
  promptButton: 'Set it',
  // The picker.
  pickTitle: 'pin your home.',
  pickLine: 'drag the map till the pin sits on your building.',
  jumpToMe: 'Jump to me',
  cancel: 'Cancel',
  save: 'Set here',
  saving: 'Saving…',
  saved: "home's set. everyone sees it now.",
  findingYou: 'finding you…',
  problems: {
    notOwner: 'only the suite owner can move home.',
    badSpot: "that spot didn't work. try again?",
    offline: "can't reach den. right now. home didn't move.",
    signedOut: "you're signed out. sign in and try again.",
    unknown: "that didn't work. home didn't move.",
  } satisfies Record<HomeProblem, string>,
};
