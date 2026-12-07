// The words and little rules behind the Map tab:
//   - how fresh someone's spot is (live / recent / idle)
//   - "12m ago" under a pin, "12 min ago" on the card
//   - the one line on the card ("at home · 1 min ago")
//   - where people who aren't sharing get drawn (grey, beside the home pin)
//   - what to say when your own location can't be turned on (locationProblemLine)

import { Platform } from 'react-native';

import type { LngLat, MapPerson, SuiteHome } from '../data/mockMap';
import type { LocationProblem } from '../state/MyLocation';

const MINUTE = 60_000;
const LIVE_FOR = 5 * MINUTE; // newer than this: pulsing ring
const IDLE_AFTER = 24 * 60 * MINUTE; // older than this: faded pin, "gone quiet"
const HOME_RADIUS_M = 100; // this close to the home spot counts as "at home"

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
export function whereLine(person: MapPerson, home: SuiteHome, now: number): string {
  if (person.sharing && !person.at) return 'finding you…'; // switched on, waiting for the first fix
  const fresh = freshness(person, now);
  if (fresh === 'off' || !person.at || person.updatedAt === undefined) {
    return person.isMe ? "location off · roommates can't see you" : 'not sharing their location';
  }
  const ago = agoLong(person.updatedAt, now);
  if (fresh === 'idle') return `gone quiet · last seen ${ago}`;
  const place = metresBetween(person.at, home.at) <= HOME_RADIUS_M ? 'at home' : 'out and about';
  return `${place} · ${ago}`;
}

// Where each person's pin goes. People who aren't sharing sit in a little row
// just under the home pin, so they're "with the suite" without giving anything away.
export function pinSpot(person: MapPerson, notSharingIndex: number, home: SuiteHome): LngLat | null {
  if (person.sharing && person.at) return person.at;
  if (person.sharing) return null; // sharing, but no spot sent yet: no pin
  const STEP = 0.0008; // roughly 65 m sideways per person
  return [home.at[0] + STEP * notSharingIndex, home.at[1] - 0.0009]; // ~100 m below home, clear of its label
}

// The card line when your own location couldn't be turned on (see src/state/MyLocation.tsx).
export function locationProblemLine(problem: LocationProblem): string {
  if (problem === 'denied') return 'no location, no pin. flip it on whenever.';
  if (problem === 'unavailable') return "can't find you right now. is location on?";
  return Platform.OS === 'web'
    ? "location's blocked. allow it in your browser's site settings."
    : "location's off for den. turn it on in your phone's settings.";
}
