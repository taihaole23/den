// The map, in the browser (Expo picks this file on web because it ends in .web.tsx).
//
// MapLibre draws the streets with our "den. muted" style (made in design/map-style/,
// tiles from OpenFreeMap: free, no key). The pins are our own React Native views
// (MapPin.tsx): MapLibre gives each one a small HTML box that sticks to a spot on
// the map, and React draws our pin inside that box with createPortal.

import 'maplibre-gl/dist/maplibre-gl.css';

import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { createPortal } from 'react-dom';
import { StyleSheet, View } from 'react-native';
import { AttributionControl, LngLatBounds, Map as MapLibreMap, Marker } from 'maplibre-gl';
import type { GeoJSONSource, StyleSpecification } from 'maplibre-gl';

import { START_VIEW } from '../../data/mockMap';
import { ROUGH_ID, ROUGH_ZOOM, reach, roughCircles, roughFill, roughLine } from '../../lib/roughCircles';
import { colors } from '../../theme';
import denStyle from './den-map-style.json';
import { HomePin, MapPin } from './MapPin';
import type { DenMapProps } from './types';

const START_ZOOM = 15.6;
const FLY_ZOOM = 16.6; // how close we get when flying to someone
const MAX_FIT_ZOOM = 16.5; // don't zoom in further than this when fitting everyone on screen
const FLY_MS = 800;

export function DenMap({
  pins,
  home,
  selectedId,
  flyTo,
  padding,
  onPinPress,
  onHomePress,
  onMapPress,
  onCenterChange,
}: DenMapProps) {
  const holderRef = useRef<ComponentRef<typeof View>>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef(new Map<string, Marker>()); // pin id → its MapLibre marker
  // The HTML box of each marker, so React can draw a pin into it.
  const [boxes, setBoxes] = useState<Record<string, HTMLElement>>({});

  // Callbacks change every render; keep the latest in a ref so the
  // MapLibre listeners (added once) always call the current one.
  const onMapPressRef = useRef(onMapPress);
  const onCenterChangeRef = useRef(onCenterChange);
  const pinsRef = useRef(pins); // for the circles, which wait for the map to load
  useEffect(() => {
    onMapPressRef.current = onMapPress;
    onCenterChangeRef.current = onCenterChange;
    pinsRef.current = pins;
  });

  // ─── Make the map (once) ─────────────────────────────────────────────────
  useEffect(() => {
    // On web, a React Native <View>'s ref is the real HTML <div>.
    const container = holderRef.current as unknown as HTMLElement;
    const map = new MapLibreMap({
      container,
      style: denStyle as StyleSpecification,
      center: home?.at ?? pins[0]?.at ?? START_VIEW,
      zoom: START_ZOOM,
      attributionControl: false, // added below, in a corner our floating bits don't cover
      dragRotate: false, // keep north up: simpler to read
      pitchWithRotate: false,
    });
    map.touchZoomRotate.disableRotation();
    // The map credit ("© OpenStreetMap…": the map data's licence asks for it) starts
    // folded into a small ⓘ button; tap it to read the credit.
    map.addControl(new AttributionControl({ compact: true }), 'top-right');
    const foldCredit = () => container.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
    foldCredit();
    map.once('load', foldCredit);
    mapRef.current = map;

    // Approximate spots: a see-through circle on the ground, under every pin.
    map.once('load', () => {
      map.addSource(ROUGH_ID, { type: 'geojson', data: roughCircles(pinsRef.current) });
      map.addLayer({ id: `${ROUGH_ID}-fill`, type: 'fill', source: ROUGH_ID, paint: roughFill });
      map.addLayer({ id: `${ROUGH_ID}-line`, type: 'line', source: ROUGH_ID, paint: roughLine });
    });

    // Tapping empty map clears the selection. Taps on a pin also reach the
    // map underneath, so skip those.
    map.on('click', (e) => {
      const target = e.originalEvent.target as HTMLElement | null;
      if (target?.closest('.maplibregl-marker')) return;
      onMapPressRef.current();
    });

    // Tell the screen where the middle is whenever the map settles (and once at the start).
    // With padding set, getCenter() is the middle of the space the padding leaves.
    const reportCenter = () => {
      const c = map.getCenter();
      onCenterChangeRef.current?.([c.lng, c.lat]);
    };
    map.on('moveend', reportCenter);
    map.once('load', reportCenter);

    // The Map tab is built while it's hidden (zero size). Redraw whenever our box changes size.
    const resize = new ResizeObserver(() => map.resize());
    resize.observe(container);

    const markers = markersRef.current;
    return () => {
      resize.disconnect();
      markers.clear();
      map.remove();
      mapRef.current = null;
    };
    // `home` and `pins` are only the starting view; later changes go through flyTo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Keep one marker per pin (plus home) ─────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = markersRef.current;
    const wanted = new Map<string, [number, number]>(pins.map((p) => [p.person.id, p.at] as const));
    if (home) wanted.set('home', home.at);

    let changed = false;
    for (const [id, at] of wanted) {
      let marker = markers.get(id);
      if (!marker) {
        marker = new Marker({ element: document.createElement('div') }).setLngLat(at).addTo(map);
        markers.set(id, marker);
        changed = true;
      } else {
        marker.setLngLat(at);
      }
    }
    for (const [id, marker] of markers) {
      if (!wanted.has(id)) {
        marker.remove();
        markers.delete(id);
        changed = true;
      }
    }
    if (changed) {
      setBoxes(Object.fromEntries([...markers].map(([id, m]) => [id, m.getElement()])));
    }
  }, [pins, home]);

  useEffect(() => {
    mapRef.current?.getSource<GeoJSONSource>(ROUGH_ID)?.setData(roughCircles(pins)); // not loaded yet? 'load' does it
  }, [pins]);

  // The selected pin sits on top of any it overlaps.
  useEffect(() => {
    for (const [id, marker] of markersRef.current) {
      marker.getElement().style.zIndex = id === selectedId ? '3' : id === 'home' ? '1' : '2';
    }
  }, [selectedId, boxes]);

  // ─── Camera ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setPadding(padding);
    // Tuck the ⓘ credit button just under the floating title, not behind it.
    const corner = map.getContainer().querySelector<HTMLElement>('.maplibregl-ctrl-top-right');
    if (corner) corner.style.top = `${padding.top - 24}px`;
  }, [padding]);

  // First look: fit everyone (and home) on screen.
  const fittedRef = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || fittedRef.current || pins.length === 0) return;
    fittedRef.current = true;
    const first = home?.at ?? pins[0].at;
    const bounds = new LngLatBounds(first, first);
    for (const p of pins) for (const at of reach(p)) bounds.extend(at);
    map.fitBounds(bounds, { padding: 40, maxZoom: MAX_FIT_ZOOM, duration: 0 });
  }, [pins, home]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyTo) return;
    map.flyTo({ center: flyTo.at, zoom: flyTo.rough ? ROUGH_ZOOM : Math.max(map.getZoom(), FLY_ZOOM), duration: FLY_MS, essential: true });
  }, [flyTo]);

  return (
    <>
      {/* MapLibre's CSS makes its box `position: relative`, which would undo absoluteFill.
          So the outer view fills the screen and the map's own box just stretches inside it. */}
      <View style={styles.map}>
        <View ref={holderRef} style={styles.holder} />
      </View>
      {home && boxes.home && createPortal(<HomePin home={home} onPress={onHomePress} />, boxes.home)}
      {pins.map((p) => {
        const box = boxes[p.person.id];
        if (!box) return null;
        return createPortal(
          <MapPin
            person={p.person}
            fresh={p.fresh}
            ago={p.ago}
            selected={p.person.id === selectedId}
            onPress={() => onPinPress(p.person.id)}
          />,
          box,
          p.person.id,
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  map: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.background,
  },
  holder: {
    flex: 1,
  },
});
