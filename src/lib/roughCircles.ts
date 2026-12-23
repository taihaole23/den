// The wide, see-through circles behind approximate spots, as GeoJSON (the shape format both
// map engines read). They're drawn on the map itself, in real metres, so they grow and shrink
// with the streets as you zoom. A plain View would stay one size and look exact when zoomed out.
//
//   roughCircles(pins)   → one circle per approximate pin, for DenMap.tsx and DenMap.web.tsx
//   reach(pin)           → the corners to keep on screen: the pin, or its whole circle

import type { FillLayerSpecification, LineLayerSpecification } from 'maplibre-gl';

import type { MapPinData } from '../components/map/types';
import type { LngLat } from '../data/mockMap';
import { statusColors } from '../theme';
import { ROUGH_RADIUS_M } from './mapCopy';

const POINTS = 64; // enough corners to look round
const METRES_PER_DEGREE = 111_320; // north–south; east–west shrinks as you go north (the cos below)

export const ROUGH_ID = 'rough-spots';
export const ROUGH_ZOOM = 13.3; // flying to someone approximate: far enough out to see the circle
export const roughFill: FillLayerSpecification['paint'] = { 'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'fill'] };
export const roughLine: LineLayerSpecification['paint'] = { 'line-color': ['get', 'color'], 'line-opacity': ['get', 'line'], 'line-width': 1.5 };

function around([lng, lat]: LngLat, angle: number): LngLat {
  const up = (ROUGH_RADIUS_M * Math.sin(angle)) / METRES_PER_DEGREE;
  const across = (ROUGH_RADIUS_M * Math.cos(angle)) / (METRES_PER_DEGREE * Math.cos((lat * Math.PI) / 180));
  return [lng + across, lat + up];
}

export function roughCircles(pins: MapPinData[]): GeoJSON.FeatureCollection<GeoJSON.Polygon> {
  return {
    type: 'FeatureCollection',
    features: pins
      .filter((p) => p.person.rough)
      .map((p) => ({
        type: 'Feature',
        properties: {
          color: p.person.status ? statusColors[p.person.status].dot : statusColors.out.dot,
          fill: p.fresh === 'idle' ? 0.06 : 0.14, // gone quiet: fainter, like their pin
          line: p.fresh === 'idle' ? 0.2 : 0.45,
        },
        geometry: {
          type: 'Polygon',
          // The last point repeats the first: that's how GeoJSON closes a shape.
          coordinates: [Array.from({ length: POINTS + 1 }, (_, i) => around(p.at, ((i % POINTS) / POINTS) * 2 * Math.PI))],
        },
      })),
  };
}

export function reach(pin: MapPinData): LngLat[] {
  if (!pin.person.rough) return [pin.at];
  return [0, 1, 2, 3].map((quarter) => around(pin.at, (quarter * Math.PI) / 2));
}
