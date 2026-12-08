// The "snap": whatever's inside turns to dust and blows away.
//
//   <DustAway go={ready} radius={30} onDone={() => forgetThem()} copy={<RoommateRow ... still flat />}>
//     <RoommateRow ... still />
//   </DustAway>
//
// `copy` (optional) is what each piece draws: a cheaper version of the children, e.g. without
// the shadow, which the pieces would cut off anyway. Defaults to the children.
//
// Used on Home when the owner removes someone: their row stays until you're back on the
// list, then crumbles away (see src/app/(tabs)/(home)/index.tsx).
//
// How it fakes it (React Native can't take a picture of a view and break it up):
//   1. The children are drawn once, normally. That copy holds the space in the list.
//   2. `go` turns on: a grid of PIECES (about 26px each) is laid on top. Each piece is a little
//      window with its own full copy of the children inside, shifted so the window shows just
//      its part. Lined up, they look exactly like the row.
//   3. Once the pieces are really on screen (their layer reports its layout, then one more
//      frame), a short still pause. Drawing all those copies is the slow part, and on a phone
//      it can take longer than the pause, so the clock waits for it instead of guessing.
//      Nothing has turned grey yet at this point, so the pieces look exactly like the row.
//   4. Snap: the normal copy underneath hides, and a wave runs left to right (with some
//      randomness). Each piece turns ash-grey, then drifts up and to the right, spins, shrinks
//      and fades. Fine dust blows off too: little CLOUDS of plain dots. A cloud moves as
//      one (one animation for ~10 dots) and grows as it goes, so its dots spread apart.
//   5. When the last piece has gone, onDone() is called.
//
// Pieces are expensive (each is a whole copy of the row, plus 2 animations), dots are cheap
// (plain views riding along in a cloud). Every animation runs every frame, and on web that's
// the same thread as the rest of the app, so keep the count of animated things low:
// for finer dust, add dots per cloud rather than more pieces or more clouds.
//
// Everything follows ONE clock (`t`, 0 → 1). Each piece and cloud has its own start time and
// direction, picked at random once.
// With "reduce motion" on in the phone's settings, it just fades out instead.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from '../../lib/haptics';

import { colors, motion, statusColors } from '../../theme';

const PIECE = 26; // roughly how big each piece is (px). Smaller = MANY more copies = slow
const CLOUDS = 26; // fine-dust clouds (each is one animation)
const DOTS = 11; // dots per cloud. Nearly free, so this is the one to turn up
const CLOUD_SPREAD = 14; // px: how far a cloud's dots sit from its middle at the start
const CLOUD_GROW = 1.8; // how much a cloud spreads out by the time it's gone
const DURATION = 1600; // ms for the whole thing, first piece to last
const PAUSE = 250; // ms of stillness before the snap, once the pieces are on screen
const LIFE = 0.4; // how long one piece takes to blow away (share of DURATION)
const ASH_LEAD = 0.1; // a piece starts going grey this much before it leaves
const ASH_MAX = 0.45; // how grey it gets (more looks like a chessboard)
const CLOUD_LIFE = 0.35;
const ASH = statusColors.out.dot; // the "Out" grey: fitting
const DOT_COLORS = [ASH, ASH, colors.textMuted, colors.hairline];

type Size = { width: number; height: number };
type Piece = { x: number; y: number; w: number; h: number; start: number; dx: number; dy: number; spin: number };
type Dot = { x: number; y: number; size: number; color: string }; // x/y from the cloud's middle
type Cloud = { x: number; y: number; start: number; dx: number; dy: number; dots: Dot[] };

// When a spot (0–1 across, 0–1 down) starts to go: mostly left to right, a little top
// to bottom, plus some randomness so it crumbles instead of wiping.
const startAt = (across: number, down: number, life: number) =>
  (0.65 * across + 0.1 * down + 0.25 * Math.random()) * (1 - life);

function makePieces({ width, height }: Size): Piece[] {
  const cols = Math.max(6, Math.round(width / PIECE));
  const rows = Math.max(3, Math.round(height / PIECE));
  // Whole pixels, so neighbouring pieces meet without hairline gaps.
  const w = Math.ceil(width / cols);
  const h = Math.ceil(height / rows);
  const pieces: Piece[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * w;
      const y = r * h;
      pieces.push({
        x,
        y,
        w,
        h,
        // Pushed back by ASH_LEAD, so even the first piece isn't grey yet before the snap.
        start: ASH_LEAD + startAt((x + w / 2) / width, (y + h / 2) / height, LIFE + ASH_LEAD),
        dx: 50 + Math.random() * 110, // right...
        dy: -(20 + Math.random() * 70), // ...and up
        spin: (Math.random() - 0.5) * 120, // degrees, either way
      });
    }
  }
  return pieces;
}

function makeClouds({ width, height }: Size): Cloud[] {
  return Array.from({ length: CLOUDS }, (_, c) => {
    // Spread evenly across (with a wobble) so every part of the row gives off dust.
    const x = ((c + Math.random()) / CLOUDS) * width;
    const y = Math.random() * height;
    return {
      x,
      y,
      start: startAt(x / width, y / height, CLOUD_LIFE),
      dx: 90 + Math.random() * 140, // dust is lighter than pieces, so it flies further
      dy: -(40 + Math.random() * 90),
      dots: Array.from({ length: DOTS }, (_, d) => ({
        x: (Math.random() - 0.5) * 2 * CLOUD_SPREAD,
        y: (Math.random() - 0.5) * 2 * CLOUD_SPREAD,
        size: 1.5 + Math.random() * 2,
        color: DOT_COLORS[(c + d) % DOT_COLORS.length],
      })),
    };
  });
}

type Props = {
  go: boolean; // turn on to snap (it runs once)
  radius: number; // the children's corner radius, so the ash tint has the same shape
  onDone: () => void;
  copy?: ReactNode; // what each piece draws (defaults to children)
  children: ReactNode;
};

export function DustAway({ go, radius, onDone, copy, children }: Props) {
  const reduceMotion = useReducedMotion();
  const [size, setSize] = useState<Size | null>(null);
  const t = useSharedValue(0); // the clock: 0 = whole, 1 = all gone
  const snapped = useSharedValue(0); // 1 = normal copy hidden (the pieces are on top of it)
  const fade = useSharedValue(1); // reduce motion only

  // Measured once, at the first size we get (random picks stay put after that).
  const onLayout = (e: LayoutChangeEvent) => {
    if (size) return;
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) setSize({ width, height });
  };
  const pieces = useMemo(() => (size ? makePieces(size) : []), [size]);
  const clouds = useMemo(() => (size ? makeClouds(size) : []), [size]);

  // Pieces are only drawn once it's time, and only if there's going to be dust.
  const showPieces = go && size !== null && !reduceMotion;
  const [piecesReady, setPiecesReady] = useState(false); // their layer has been laid out
  const onPiecesLayout = () => {
    // One more frame after layout, so they've actually been drawn.
    requestAnimationFrame(() => setPiecesReady(true));
  };

  // The newest onDone, without restarting the snap if it changes.
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });

  // Runs after the pieces have been drawn (same render that turned them on), then waits
  // PAUSE so the browser/phone has finished putting them on screen before anything moves.
  const started = useRef(false);
  useEffect(() => {
    if (!go || started.current) return;
    if (!reduceMotion && !piecesReady) return; // wait for the pieces (this runs again when they are)
    started.current = true;
    const finish = () => onDoneRef.current();

    const timer = setTimeout(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      if (reduceMotion) {
        fade.set(
          withTiming(0, { duration: motion.normal }, (finished) => {
            if (finished) scheduleOnRN(finish);
          })
        );
        return;
      }
      snapped.set(1);
      t.set(
        withTiming(1, { duration: DURATION, easing: Easing.linear }, (finished) => {
          if (finished) scheduleOnRN(finish);
        })
      );
    }, PAUSE);
    return () => clearTimeout(timer);
  }, [go, piecesReady, reduceMotion, fade, snapped, t]);

  const wholeStyle = useAnimatedStyle(() => ({ opacity: snapped.value ? 0 : fade.value }));

  return (
    <View onLayout={onLayout}>
      <Animated.View style={wholeStyle}>{children}</Animated.View>

      {showPieces && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={onPiecesLayout}>
          {pieces.map((piece, i) => (
            <PieceView key={i} piece={piece} t={t} size={size} radius={radius}>
              {copy ?? children}
            </PieceView>
          ))}
          {clouds.map((cloud, i) => (
            <DustCloud key={i} cloud={cloud} t={t} />
          ))}
        </View>
      )}
    </View>
  );
}

type PieceProps = { piece: Piece; t: SharedValue<number>; size: Size; radius: number; children: ReactNode };

function PieceView({ piece, t, size, radius, children }: PieceProps) {
  const { x, y, w, h, start, dx, dy, spin } = piece;

  const flyStyle = useAnimatedStyle(() => {
    const p = interpolate(t.value, [start, start + LIFE], [0, 1], Extrapolation.CLAMP);
    const drift = p * p * 0.75 + p * 0.25; // a small puff, then the wind picks it up
    return {
      opacity: 1 - p,
      transform: [
        { translateX: dx * drift },
        { translateY: dy * drift },
        { rotate: `${spin * drift}deg` },
        { scale: 1 - 0.45 * p },
      ],
    };
  });
  const ashStyle = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [start - ASH_LEAD, start], [0, ASH_MAX], Extrapolation.CLAMP),
  }));

  return (
    <Animated.View style={[styles.piece, { left: x, top: y, width: w, height: h }, flyStyle]}>
      {/* The whole thing, shifted so this window shows just its part. */}
      <View style={[styles.copy, { left: -x, top: -y, width: size.width, height: size.height }]}>
        {children}
        <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: radius, backgroundColor: ASH }, ashStyle]} />
      </View>
    </Animated.View>
  );
}

// A zero-size point at the cloud's middle; the dots hang off it. Growing it (scale) pushes
// the dots apart, so it looks like the dust is thinning out as it blows away.
function DustCloud({ cloud, t }: { cloud: Cloud; t: SharedValue<number> }) {
  const { x, y, start, dx, dy, dots } = cloud;
  const style = useAnimatedStyle(() => {
    const p = interpolate(t.value, [start, start + CLOUD_LIFE], [0, 1], Extrapolation.CLAMP);
    const drift = p * p * 0.6 + p * 0.4;
    return {
      opacity: interpolate(p, [0, 0.15, 1], [0, 0.8, 0]),
      transform: [{ translateX: dx * drift }, { translateY: dy * drift }, { scale: 1 + (CLOUD_GROW - 1) * p }],
    };
  });
  return (
    <Animated.View style={[styles.cloud, { left: x, top: y }, style]}>
      {dots.map((dot, i) => (
        <View
          key={i}
          style={[
            styles.dot,
            { left: dot.x, top: dot.y, width: dot.size, height: dot.size, backgroundColor: dot.color },
          ]}
        />
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  piece: {
    position: 'absolute',
    overflow: 'hidden',
  },
  copy: {
    position: 'absolute',
  },
  cloud: {
    position: 'absolute',
    width: 0,
    height: 0,
    overflow: 'visible',
  },
  dot: {
    position: 'absolute',
    borderRadius: 999,
  },
});
