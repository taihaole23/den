// Fake data, shrinking as each part moves to Supabase (see docs/backend-plan.md).
//
// Real already: sign-in, my profile, my suite, the people in it (Home, the roommate
// page and the Invite sheet use useSuite().members since Step 7), and the shopping list (Step 9).
// Still fake here:
//   - `me`: the starting status for src/state/MyStatus.tsx (real in Step 8)
//   - `schedules`: the roommate page's schedule + week grid (later)

import type { AvatarColorKey, StatusKey } from '../theme';

export type Person = {
  id: string; // every real database row has a unique id
  name: string;
  color: AvatarColorKey; // profile colour picked during onboarding
  emoji?: string | null; // avatar emoji (Settings → Profile); none = their initial
  photo?: string | null; // their photo's path in Storage (beats the emoji); none = no photo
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
