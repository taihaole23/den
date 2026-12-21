// Fake data, shrinking as each part moves to Supabase (see docs/backend-plan.md).
//
// Real already: sign-in, my profile, my suite, the people in it (Home, the roommate
// page and the Invite sheet use useSuite().members since Step 7), and the shopping list (Step 9).
// Still fake here:
//   - `me`: the starting status for src/state/MyStatus.tsx (real in Step 8)
// (The pretend schedules are gone: roommate pages read real calendar rows since 2026-12-20.)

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

// Me, the person holding the phone (starting value only, see above).
export const me: Person = {
  id: 'me',
  name: 'Maya', // replaced by whatever you type on the onboarding profile step
  color: 'butter',
  status: 'studying',
  note: 'until 11:00 pm',
};
