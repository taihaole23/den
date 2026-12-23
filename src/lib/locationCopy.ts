// The words on Settings → Location sharing (src/app/location-sharing.tsx).

import type { LocationMode } from '../state/MyLocation';

export const locationCopy = {
  title: 'location.',
  modes: {
    precise: { title: 'Precise', subtitle: 'Your building, to about 10 m' },
    approx: { title: 'Approximate', subtitle: 'Your neighbourhood, to about 1 km' },
    off: { title: 'Off', subtitle: "You're not on the map" },
  } satisfies Record<LocationMode, { title: string; subtitle: string }>,
  needsPermission: 'Needs permission',

  chooseLabel: 'share my location',
  seenLabel: 'who can see you',
  seenNote: 'just your suite',
  seenOffNote: 'nobody, while this is off',
  onMap: 'On the map',
  notOnMap: 'Not sharing',
  alone: 'just you so far.',

  // The card when the phone or browser is in the way.
  askTitle: 'one more yes.',
  askLine: 'your browser only allowed location for one visit. allow it again and den. picks up where you left off.',
  stuckTitle: "den. can't see where you are.",
  roughTitle: 'your phone only shares roughly.',
  roughLine: "so that's what roommates get. for precise, turn on precise location in your phone's settings.",
  allow: 'Allow location',
  tryAgain: 'Try again',
  openSettings: 'Open phone settings',

  facts: {
    open: 'Your spot only updates while den. is open.',
    last: 'Close den. and your last spot stays, with how old it is.',
    off: 'Off wipes it. No history, ever.',
  },
  // The button on your own card on the Map.
  mapTurnOn: 'Turn on',
  mapChange: 'Change',
};
