// The Map tab's shapes, and its one fake thing left: the suite's home spot.
// (The fake roommates went in Map step 4: everyone on the map is real now. In step 5 the
// suite owner sets the real home spot.)
//
// Positions are [longitude, latitude], the order MapLibre wants
// (careful: that's the opposite of how people usually say "lat, long").

import type { AvatarColorKey, StatusKey } from '../theme';

export type LngLat = [number, number];

export type MapPerson = {
  id: string;
  name: string;
  color: AvatarColorKey;
  status: StatusKey | null; // null = no status right now (never set one, or it ran out)
  isMe?: boolean;
  sharing: boolean; // false = location turned off (shown grey, at the suite's home spot)
  at?: LngLat; // their latest spot (only when sharing)
  updatedAt?: number; // when that spot was sent, in ms since 1970 (Date.now() style)
};

export type SuiteHome = {
  name: string; // short label under the home pin
  at: LngLat;
};

// A generic downtown spot, standing in until the owner sets the real one (Map step 5).
export const suiteHome: SuiteHome = {
  name: 'unit 1',
  at: [-79.395, 43.6624],
};
