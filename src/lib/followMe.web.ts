// Follow where I am, in a BROWSER. (Phones use followMe.ts; the bundler picks.)
//
// Why not expo-location here? Its web version numbers its watches 1, 2, 3… and expects the browser
// to use the same numbers. Chrome happens to. Safari shares its numbers with timers, so they don't
// match: expo-location then takes your first spot for a stranger's, drops it and stops watching.
// On iPhones that meant "finding you…" forever. (It also never passes on the browser's errors.)
// So we use the browser's own navigator.geolocation directly.

import type { Fix } from './followMe';

const GIVE_UP_AFTER = 20_000; // no spot after this long: say so (the browser keeps trying)

export function followMe(onFix: (fix: Fix) => void, onLost: () => void): () => void {
  if (!navigator.geolocation) {
    onLost();
    return () => {};
  }
  const id = navigator.geolocation.watchPosition(
    ({ coords, timestamp }) => onFix({ longitude: coords.longitude, latitude: coords.latitude, timestamp }),
    onLost,
    { timeout: GIVE_UP_AFTER },
  );
  return () => navigator.geolocation.clearWatch(id);
}
