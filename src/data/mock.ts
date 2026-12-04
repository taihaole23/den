// Fake data until we pick a backend (Supabase or Firebase).
//
// Screens only ever import `suite`, `roommates` and the lookup helpers from here. `me` is just the
// starting value for src/state/MyStatus.tsx, which owns my status from then on.
// Same for `listItems` and src/state/ShoppingList.tsx.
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
  code: string; // 6-character invite code
};

export const suite: Suite = {
  name: 'Suite 4B',
  code: 'K7Q2MX',
};

// The link inside the QR code and the "Share invite link" message.
// Uses the app's own scheme (den://, set in app.json) for now. Once there's a
// website, this becomes an https:// link that opens the app (or the store).
export const inviteLink = (code: string) => `den://join/${code}`;

// Me, the person holding the phone (starting value only, see above).
export const me: Person = {
  id: 'me',
  name: 'Maya', // replaced by whatever you type on the onboarding profile step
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

export const getRoommate = (id: string) => roommates.find((p) => p.id === id);

// ─── Shared shopping list ───────────────────────────────────────────────────
// Starting items only: src/state/ShoppingList.tsx owns the list from then on.

export type ListItem = {
  id: string;
  name: string;
  addedBy: string; // a person's id ('me' for me)
  done: boolean; // false = "Need", true = "Got it"
};

// Order matters: it's the order on screen within each section.
export const listItems: ListItem[] = [
  { id: 'item-1', name: 'Dish soap', addedBy: 'sam', done: false },
  { id: 'item-2', name: 'Toilet paper', addedBy: 'priya', done: false },
  { id: 'item-3', name: 'Pasta for dinner night', addedBy: 'me', done: false },
  { id: 'item-4', name: 'Trash bags', addedBy: 'alex', done: false },
  { id: 'item-5', name: 'Milk', addedBy: 'jordan', done: true },
  { id: 'item-6', name: 'Paper towels', addedBy: 'sam', done: true },
];

// ─── Schedules ──────────────────────────────────────────────────────────────
// Kept apart from Person on purpose: with a real backend this would be its own
// table, loaded only when you open someone's page.

export type BlockKind = 'busy' | 'free' | 'plan';

export type TimeBlock = {
  time: string; // "10:00", shown as-is
  title: string;
  kind: BlockKind;
};

// Monday → Sunday, true = free. One row per part of the day.
export type WeekRow = [boolean, boolean, boolean, boolean, boolean, boolean, boolean];

export type Schedule = {
  tomorrow: TimeBlock[];
  week: { am: WeekRow; pm: WeekRow; eve: WeekRow };
};

// Shorthand so the grids below are easy to read: 1 = free, 0 = busy.
const row = (...days: (0 | 1)[]) => days.map(Boolean) as WeekRow;

export const schedules: Record<string, Schedule> = {
  jordan: {
    tomorrow: [
      { time: '10:00', title: 'Class', kind: 'busy' },
      { time: '11:30', title: 'Open', kind: 'free' },
      { time: '1:00', title: 'Study block', kind: 'busy' },
      { time: '4:00', title: 'Open', kind: 'free' },
      { time: '7:00', title: 'Dinner night', kind: 'plan' },
    ],
    week: {
      am: row(0, 1, 0, 1, 0, 1, 1),
      pm: row(1, 0, 0, 1, 1, 1, 0),
      eve: row(1, 1, 0, 0, 1, 1, 1),
    },
  },
  sam: {
    tomorrow: [
      { time: '9:00', title: 'Lab', kind: 'busy' },
      { time: '12:00', title: 'Open', kind: 'free' },
      { time: '2:30', title: 'Shift at the café', kind: 'busy' },
      { time: '7:00', title: 'Dinner night', kind: 'plan' },
    ],
    week: {
      am: row(0, 0, 0, 0, 0, 1, 1),
      pm: row(1, 1, 0, 1, 0, 1, 1),
      eve: row(1, 0, 1, 1, 0, 1, 0),
    },
  },
  priya: {
    tomorrow: [
      { time: '8:30', title: 'Gym', kind: 'busy' },
      { time: '10:00', title: 'Open', kind: 'free' },
      { time: '1:00', title: 'Lecture', kind: 'busy' },
      { time: '3:30', title: 'Group project', kind: 'busy' },
      { time: '6:00', title: 'Open', kind: 'free' },
    ],
    week: {
      am: row(1, 0, 1, 0, 1, 0, 1),
      pm: row(0, 0, 1, 0, 0, 1, 1),
      eve: row(1, 1, 1, 0, 1, 0, 0),
    },
  },
  alex: {
    tomorrow: [
      { time: '11:00', title: 'Open', kind: 'free' },
      { time: '1:30', title: 'Practice', kind: 'busy' },
      { time: '5:00', title: 'Open', kind: 'free' },
      { time: '9:00', title: 'Movie night', kind: 'plan' },
    ],
    week: {
      am: row(1, 1, 1, 1, 1, 0, 0),
      pm: row(0, 1, 0, 1, 0, 0, 1),
      eve: row(0, 0, 1, 0, 1, 1, 1),
    },
  },
};

export const getSchedule = (id: string): Schedule | undefined => schedules[id];

// Pretends to fetch fresh statuses from a server (used by pull-to-refresh).
// With a real backend, this is where the actual request will go.
export async function refreshSuite(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 1200));
}
