// "Where am I right now?", asked once. Used by the home picker's "Jump to me" button
// (Map step 5), so the owner can start from where they're standing.
//
// This is NOT sharing: the spot only moves the camera on this screen. Nothing is sent
// to the server, and the "share my location" switch stays as it was.
// (Sharing, and following you as you move, is src/state/MyLocation.tsx.)
//
// expo-location: requestForegroundPermissionsAsync() asks (or says we already may),
// getCurrentPositionAsync() gets one fix. Both work in the browser too.

import * as Location from 'expo-location';

import type { LngLat } from '../data/mockMap';
import type { LocationProblem } from '../state/MyLocation';

export type FindMeResult = { ok: true; at: LngLat } | { ok: false; problem: LocationProblem };

export async function findMeOnce(): Promise<FindMeResult> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return { ok: false, problem: permission.canAskAgain ? 'denied' : 'blocked' };
    const fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { ok: true, at: [fix.coords.longitude, fix.coords.latitude] };
  } catch {
    return { ok: false, problem: 'unavailable' };
  }
}
