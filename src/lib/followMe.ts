// Follow where I am, on a PHONE. (Browsers use followMe.web.ts; the bundler picks.)
//
//   const stop = followMe(onFix, onLost);   … later: stop();
//
// onFix runs each time you move about 10 m. onLost runs when you can't be found right now;
// following carries on, so a later onFix can still come.

import * as Location from 'expo-location';

export type Fix = { longitude: number; latitude: number; timestamp: number };

export function followMe(onFix: (fix: Fix) => void, onLost: () => void): () => void {
  let subscription: Location.LocationSubscription | null = null;
  let stopped = false;
  Location.watchPositionAsync(
    { accuracy: Location.Accuracy.Balanced, distanceInterval: 10 },
    ({ coords, timestamp }) => onFix({ longitude: coords.longitude, latitude: coords.latitude, timestamp }),
    onLost,
  )
    .then((sub) => {
      if (stopped) sub.remove(); // switched off before following had even started
      else subscription = sub;
    })
    .catch(() => {
      if (!stopped) onLost();
    });
  return () => {
    stopped = true;
    subscription?.remove();
  };
}
