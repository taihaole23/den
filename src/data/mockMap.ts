// Fake people and places for the Map tab (Map step 1: see ROADMAP.md).
// Nothing here is real or shared with anyone. (You aren't in here any more: since
// Map step 2 the Map screen adds the real you, from src/state/MyLocation.tsx.) In step 4 the positions come
// from Supabase instead, and in step 5 the suite owner sets the real home spot.
//
// Positions are [longitude, latitude], the order MapLibre wants
// (careful: that's the opposite of how people usually say "lat, long").

import type { AvatarColorKey, StatusKey } from '../theme';

export type LngLat = [number, number];

export type MapPerson = {
  id: string;
  name: string;
  color: AvatarColorKey;
  status: StatusKey;
  isMe?: boolean;
  sharing: boolean; // false = location turned off (shown grey, at the suite's home spot)
  at?: LngLat; // their latest spot (only when sharing)
  updatedAt?: number; // when that spot was sent, in ms since 1970 (Date.now() style)
};

export type SuiteHome = {
  name: string; // short label under the home pin
  at: LngLat;
};

// A generic downtown spot, used only for the fake data.
export const suiteHome: SuiteHome = {
  name: 'unit 1',
  at: [-79.395, 43.6624],
};

// "x minutes ago", counted from when the app opened.
const openedAt = Date.now();
const minutesAgo = (min: number) => openedAt - min * 60_000;

// Your roommates (fake).
export const mapPeople: MapPerson[] = [
  {
    id: 'jordan',
    name: 'Jordan',
    color: 'lavender',
    status: 'sleeping',
    sharing: true,
    at: [-79.3958, 43.6628], // home (the far end of the building)
    updatedAt: minutesAgo(12),
  },
  {
    id: 'sam',
    name: 'Sam',
    color: 'mint',
    status: 'out',
    sharing: true,
    at: [-79.3925, 43.6651], // the gym, two days ago
    updatedAt: minutesAgo(2 * 24 * 60),
  },
  {
    id: 'priya',
    name: 'Priya',
    color: 'peach',
    status: 'guests',
    sharing: true,
    at: [-79.3942, 43.6621], // home (the other end)
    updatedAt: minutesAgo(1),
  },
  {
    id: 'alex',
    name: 'Alex',
    color: 'grey',
    status: 'home', // not sharing location, but the status still shows (green outline, faded)
    sharing: false,
  },
];
