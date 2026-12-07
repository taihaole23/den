// What every version of DenMap (browser now, phone in Map step 6) accepts.

import type { LngLat, MapPerson, SuiteHome } from '../../data/mockMap';
import type { Freshness } from '../../lib/mapCopy';

export type MapPinData = {
  person: MapPerson;
  at: LngLat;
  fresh: Freshness;
  ago: string | null;
};

export type DenMapProps = {
  pins: MapPinData[];
  home: SuiteHome;
  selectedId: string | null;
  // Where to fly the camera. `seq` goes up on every tap, so tapping the same
  // person twice flies there again (handy after you've dragged the map away).
  flyTo: { at: LngLat; seq: number } | null;
  // Room to keep clear for the floating header, avatar row and island,
  // so the spot you fly to lands in the visible middle, not under them.
  padding: { top: number; bottom: number; left: number; right: number };
  onPinPress: (id: string) => void;
  onHomePress: () => void;
  onMapPress: () => void; // tapped empty map
};
