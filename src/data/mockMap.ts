// The Map tab's shapes, and where the map starts when there's nothing to show yet.
// (Nothing fake is left: the roommates went real in Map step 4, the home spot in step 5,
// where the suite's owner sets it. It lives on the suite: src/lib/suite.ts.)
//
// Positions are [longitude, latitude], the order MapLibre wants
// (careful: that's the opposite of how people usually say "lat, long").

import type { AvatarColorKey, StatusKey } from '../theme';

export type LngLat = [number, number];

export type MapPerson = {
  id: string;
  name: string;
  color: AvatarColorKey;
  emoji?: string | null; // avatar emoji; none = their initial
  photo?: string | null; // their photo's path in Storage (beats the emoji)
  status: StatusKey | null; // null = no status right now (never set one, or it ran out)
  isMe?: boolean;
  sharing: boolean; // false = location turned off (shown grey, at the suite's home spot)
  at?: LngLat; // their latest spot (only when sharing)
  rough?: boolean; // their spot is approximate (about 1 km): drawn with a wide circle
  updatedAt?: number; // when that spot was sent, in ms since 1970 (Date.now() style)
};

export type SuiteHome = {
  name: string; // label under the home pin: the suite's name
  at: LngLat;
};

// Where the map starts if there's no home spot and nobody's sharing yet:
// a generic downtown spot. The owner then drags the map from here to their building.
export const START_VIEW: LngLat = [-79.395, 43.6624];
