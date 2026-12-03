// Turns suite data into the short, friendly lines shown on the Home screen.

import type { Person } from '../data/mock';
import type { StatusKey } from '../theme';

export type Vibe = {
  status: StatusKey; // decides the banner's colour and icon
  message: string;
};

// The one thing everyone should know right now, most important first.
// Returns null when there's nothing worth saying (the banner then hides).
export function getVibe(people: Person[]): Vibe | null {
  const sleeper = people.find((p) => p.status === 'sleeping');
  if (sleeper) return { status: 'sleeping', message: `${sleeper.name}'s asleep. Tiptoe mode.` };

  const host = people.find((p) => p.status === 'guests');
  if (host) return { status: 'guests', message: `${host.name} has people over. Say hi.` };

  const hanger = people.find((p) => p.status === 'hang');
  if (hanger) return { status: 'hang', message: `${hanger.name}'s down to hang. Go say hey.` };

  return null;
}

// e.g. "2 home · 1 asleep · 1 out". Parts with zero people are left out.
export function getHeadcount(people: Person[]): string {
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
