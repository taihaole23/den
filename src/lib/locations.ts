// Spots on the Map, in the Supabase `locations` table (supabase/migrations/0010_locations.sql,
// and 0031 for approximate spots).
//
//   fetchSuiteSpots()       → everyone's latest spot that I'm allowed to see (me + my suitemates)
//   saveMySpot(at, rough)   → send my latest spot (overwrites the last one: no history)
//   wipeMySpot()            → "pause": empty my spot on the server
//   spotFromRow(row)        → a row from the database (or a live update) → the app's shape
//
// What the database does for us (so the app can't get it wrong, even on purpose):
//   - rounds every spot to 4 decimal places (about 10 m), or 2 (about 1 km) if it's approximate
//   - stamps `updated_at` with the server's clock
//   - only lets me write my own row, and only while I'm in a suite
//   - only shows me my own row and my current suitemates' rows
// So "give me every row" here means "give me my suite's".
//
// Pausing EMPTIES the spot (lat/lng = null) instead of deleting the row: Realtime can't check
// who may hear about a deleted row, but it can for an update, so only my suitemates hear
// "stopped sharing". Leaving the suite deletes the row (the database does that).

import { supabase } from './supabase';
import type { LngLat } from '../data/mockMap';

// A spot as the app uses it. at = null: they've paused sharing (the row's there, but empty).
export type SavedSpot = { at: LngLat | null; updatedAt: number; rough: boolean };

// A row exactly as the database sends it. Times are text; lat/lng are plain numbers.
export type LocationRow = {
  user_id: string;
  lat: number | null;
  lng: number | null;
  approx: boolean;
  updated_at: string;
};

export type SpotsResult = { ok: true; spots: Map<string, SavedSpot> } | { ok: false };

// Careful: the database says "lat, lng"; MapLibre wants [lng, lat].
export const spotFromRow = (row: LocationRow): SavedSpot => ({
  at: row.lat === null || row.lng === null ? null : [row.lng, row.lat],
  updatedAt: Date.parse(row.updated_at),
  rough: row.approx,
});

async function myId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession(); // read from the device, no network
  return data.session?.user.id ?? null;
}

export async function fetchSuiteSpots(): Promise<SpotsResult> {
  const { data, error, status } = await supabase.from('locations').select('user_id, lat, lng, approx, updated_at');
  if (error) {
    if (__DEV__ && status !== 0) console.warn('[den] fetchSuiteSpots failed:', error.code, error.message);
    return { ok: false };
  }
  return { ok: true, spots: new Map((data as LocationRow[]).map((row) => [row.user_id, spotFromRow(row)])) };
}

// true if it was saved.
export async function saveMySpot(at: LngLat, rough: boolean): Promise<boolean> {
  const id = await myId();
  if (!id) return false;
  // "Upsert": add my row the first time, overwrite it every time after.
  const { error, status } = await supabase
    .from('locations')
    .upsert({ user_id: id, lat: at[1], lng: at[0], approx: rough });
  if (error && __DEV__ && status !== 0) console.warn('[den] saveMySpot failed:', error.code, error.message);
  return !error;
}

// true if my spot is gone from the server (or there was never one to wipe).
// Only touches a row that still HAS a spot (`lat is not null`): wiping an already-empty row
// would still send roommates a live update for nothing. (Opening den. with sharing off asks
// for a wipe every time, so this matters: see MyLocation.tsx.)
export async function wipeMySpot(): Promise<boolean> {
  const id = await myId();
  if (!id) return false;
  const { error, status } = await supabase
    .from('locations')
    .update({ lat: null, lng: null })
    .eq('user_id', id)
    .not('lat', 'is', null);
  if (error && __DEV__ && status !== 0) console.warn('[den] wipeMySpot failed:', error.code, error.message);
  return !error;
}
