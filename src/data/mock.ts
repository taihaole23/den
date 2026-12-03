// Fake data until we pick a backend (Supabase or Firebase).
//
// Screens only ever import `suite`, `me` and `roommates` from here.
// Later we'll replace this file with real data from the backend, and the
// screens won't need to change.

import type { AvatarColorKey, StatusKey } from '../theme';

export type Person = {
  id: string; // every real database row has a unique id
  name: string;
  color: AvatarColorKey; // profile colour picked during onboarding
  status: StatusKey;
  note: string; // short line under the name, e.g. "until 9:00 am"
};

export type Suite = {
  name: string;
};

export const suite: Suite = {
  name: 'Suite 4B',
};

// Me, the person holding the phone.
export const me: Person = {
  id: 'me',
  name: 'You',
  color: 'butter',
  status: 'studying',
  note: 'until 11:00 pm',
};

// Everyone else in the suite.
export const roommates: Person[] = [
  { id: 'jordan', name: 'Jordan', color: 'lavender', status: 'sleeping', note: 'until 9:00 am' },
  { id: 'sam', name: 'Sam', color: 'mint', status: 'home', note: 'since 8:40 pm' },
  { id: 'priya', name: 'Priya', color: 'pink', status: 'guests', note: '2 friends over' },
  { id: 'alex', name: 'Alex', color: 'grey', status: 'out', note: 'back around 1:00 am' },
];

// Pretends to fetch fresh statuses from a server (used by pull-to-refresh).
// With a real backend, this is where the actual request will go.
export async function refreshSuite(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 1200));
}

// What I'm up to right now. The centre button in the tab bar shows this.
export const myStatus: StatusKey = me.status;
