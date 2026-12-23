// The map, on phones (the browser version is DenMap.web.tsx).
//
// @maplibre/maplibre-react-native draws the streets natively, with the same
// "den. muted" style as the browser (den-map-style.json, tiles from OpenFreeMap).
// The pins are our own React Native views (MapPin.tsx), each held at its spot
// by a MapLibre <Marker>. It has native code, so it only runs in the den.
// development build, not in Expo Go (Map step 6).
//
// The camera:
// - `padding` keeps the floating header, avatar row and island clear. Every camera
//   move passes it, so "the middle of the map" is always the middle of the
//   space they leave (the home picker's mark sits exactly there).
// - First look: fit everyone (and home) on screen. Then flyTo on each tap.

import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Camera, GeoJSONSource, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import type { CameraRef, LngLatBounds, StyleSpecification } from '@maplibre/maplibre-react-native';

import type { LngLat } from '../../data/mockMap';
import { START_VIEW } from '../../data/mockMap';
import { ROUGH_ID, ROUGH_ZOOM, reach, roughCircles, roughFill, roughLine } from '../../lib/roughCircles';
import { colors } from '../../theme';
import denStyle from './den-map-style.json';
import { HomePin, MapPin, PIN_SIZE } from './MapPin';
import type { DenMapProps } from './types';

const START_ZOOM = 15.6;
const FLY_ZOOM = 16.6; // how close we get when flying to someone
const MAX_FIT_ZOOM = 16.5; // don't zoom in further than this when fitting everyone on screen
const FIT_EDGE = 40; // extra room around everyone when fitting
const FLY_MS = 800;
// Everyone this close together (in degrees, ~400 m) → just centre on them at
// MAX_FIT_ZOOM instead of fitting, which would zoom in far too much.
const TINY_SPAN = 0.004;

// Each pin's box: wide and tall enough for the "12m ago" / suite-name tag that
// hangs under the pin, because a marker may cut off anything outside its box.
const BOX_W = PIN_SIZE + 140;
const BOX_H = PIN_SIZE + 32;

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
  const cameraRef = useRef<CameraRef>(null);
  const [ready, setReady] = useState(false); // the map has loaded; the camera can move
  const zoomRef = useRef(START_ZOOM); // latest zoom, from the map's own reports

  // The latest padding, for camera moves made from effects that don't re-run on padding.
  const paddingRef = useRef(padding);
  useEffect(() => {
    paddingRef.current = padding;
  });

  // Keep the camera's clear space in step when the screen's floating bits change
  // (e.g. the home picker hides the avatar row).
  useEffect(() => {
    if (!ready) return;
    cameraRef.current?.setStop({ padding, duration: 0 });
  }, [padding, ready]);

  // ─── First look: fit everyone (and home) on screen ────────────────────────
  const fittedRef = useRef(false);
  useEffect(() => {
    const camera = cameraRef.current;
    if (!ready || !camera || fittedRef.current || pins.length === 0) return;
    fittedRef.current = true;
    const spots = pins.flatMap(reach);
    if (home) spots.push(home.at);
    const lngs = spots.map((s) => s[0]);
    const lats = spots.map((s) => s[1]);
    const bounds: LngLatBounds = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
    const p = paddingRef.current;
    if (bounds[2] - bounds[0] < TINY_SPAN && bounds[3] - bounds[1] < TINY_SPAN) {
      const middle: LngLat = [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2];
      camera.jumpTo({ center: middle, zoom: MAX_FIT_ZOOM, padding: p });
    } else {
      // The same extra room on every side, so the middle of the clear space doesn't move.
      camera.fitBounds(bounds, {
        padding: { top: p.top + FIT_EDGE, bottom: p.bottom + FIT_EDGE, left: p.left + FIT_EDGE, right: p.right + FIT_EDGE },
        duration: 0,
      });
      // ...then hand the plain padding back, so the home picker's middle stays right.
      camera.setStop({ padding: p, duration: 0 });
    }
  }, [pins, home, ready]);

  // ─── Fly to someone (or home) on each tap ─────────────────────────────────
  useEffect(() => {
    if (!ready || !flyTo) return;
    cameraRef.current?.flyTo({
      center: flyTo.at,
      zoom: flyTo.rough ? ROUGH_ZOOM : Math.max(zoomRef.current, FLY_ZOOM),
      padding: paddingRef.current,
      duration: FLY_MS,
    });
  }, [flyTo, ready]);

  const circles = useMemo(() => roughCircles(pins), [pins]);

  // The selected pin is drawn last, so it sits on top of any it overlaps.
  const ordered = [...pins].sort((a, b) => Number(a.person.id === selectedId) - Number(b.person.id === selectedId));

  return (
    <View style={styles.map}>
      <Map
        style={styles.fill}
        mapStyle={denStyle as StyleSpecification}
        touchRotate={false} // keep north up: simpler to read
        touchPitch={false}
        compass={false}
        logo={false}
        // The map credit ("© OpenStreetMap…": the map data's licence asks for it),
        // folded into a small ⓘ just under the floating title.
        attribution
        attributionPosition={{ top: Math.max(padding.top - 24, 8), right: 8 }}
        onPress={onMapPress}
        onDidFinishLoadingMap={() => setReady(true)}
        // Each time the map stops moving: remember the zoom, and tell the screen where the middle is.
        onRegionDidChange={(e) => {
          zoomRef.current = e.nativeEvent.zoom;
          onCenterChange?.(e.nativeEvent.center);
        }}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{ center: home?.at ?? pins[0]?.at ?? START_VIEW, zoom: START_ZOOM, padding }}
        />

        {/* Approximate spots: a see-through circle on the ground, under every pin. */}
        <GeoJSONSource id={ROUGH_ID} data={circles}>
          <Layer id={`${ROUGH_ID}-fill`} type="fill" paint={roughFill} />
          <Layer id={`${ROUGH_ID}-line`} type="line" paint={roughLine} />
        </GeoJSONSource>

        {home && (
          <Marker id="home" lngLat={home.at} anchor="top" offset={[0, -PIN_SIZE / 2]}>
            <View style={styles.box} pointerEvents="box-none">
              <HomePin home={home} onPress={onHomePress} />
            </View>
          </Marker>
        )}

        {ordered.map((p) => (
          // anchor "top" + offset: the box's top-middle goes to the spot, then moves up
          // half a pin, so the middle of the pin itself sits on the spot.
          <Marker key={p.person.id} id={p.person.id} lngLat={p.at} anchor="top" offset={[0, -PIN_SIZE / 2]}>
            <View style={styles.box} pointerEvents="box-none">
              <MapPin
                person={p.person}
                fresh={p.fresh}
                ago={p.ago}
                selected={p.person.id === selectedId}
                onPress={() => onPinPress(p.person.id)}
              />
            </View>
          </Marker>
        ))}
      </Map>
    </View>
  );
}

const styles = StyleSheet.create({
  map: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.background,
  },
  fill: {
    flex: 1,
  },
  box: {
    width: BOX_W,
    height: BOX_H,
    alignItems: 'center', // the pin sits at the top-middle; its tag hangs below inside the box
  },
});
