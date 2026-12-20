// A real, scannable QR code that "draws in" when it appears: the squares
// sweep in diagonally from the top-left corner to the bottom-right.
//
//   <QrCode value="den://join/K7Q2MX" />
//
// How it works:
//   - The `qrcode` package (QRCode.create) works out which squares are dark.
//     We draw them ourselves with react-native-svg, so we can animate them.
//   - The squares are split into BANDS diagonal stripes. Each stripe is its own
//     layer, and one number (`progress`, 0 → 1) fades the stripes in one by one.

import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import QRCode from 'qrcode';

import { IS_WEB, cssEase, setAfterFirstFrame, webTransition } from '../../lib/webMotion';
import { colors } from '../../theme';

const TARGET_SIZE = 156; // roughly how big (px) the code is drawn
const BANDS = 14; // diagonal stripes in the sweep
const OVERLAP = 3; // how many stripes are mid-fade at once (bigger = softer sweep)
const DRAW_MS = 650;
const DRAW_DELAY = 250; // let the screen slide in first

type Props = { value: string };

export function QrCode({ value }: Props) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(reduceMotion ? 1 : 0);

  // Work out the squares once per value (not on every re-render).
  const { size, cell, bands } = useMemo(() => buildBands(value), [value]);

  useEffect(() => {
    if (reduceMotion || IS_WEB) return; // the web draws in with CSS instead (WebBands below)
    progress.set(0);
    progress.set(withDelay(DRAW_DELAY, withTiming(1, { duration: DRAW_MS, easing: Easing.out(Easing.quad) })));
  }, [value, reduceMotion, progress]);

  const px = size * cell;

  return (
    <View style={{ width: px, height: px }} accessible accessibilityRole="image" accessibilityLabel="QR code for your suite's invite link">
      {IS_WEB ? (
        // key: a new code starts a fresh draw-in, from blank.
        <WebBands key={value} bands={bands} px={px} instant={reduceMotion} />
      ) : (
        bands.map((d, i) => <Band key={i} index={i} path={d} px={px} progress={progress} />)
      )}
    </View>
  );
}

// The web version of the sweep. Same look, but each stripe's fade is handed to the browser as
// its own CSS transition (see lib/webMotion.ts), so it stays smooth while the sheet is still
// sliding in. The phone version moves one `progress` along an ease-out curve and each stripe
// fades over its slice of it; here we work out, once, when each stripe's slice starts and ends.
const totalSlices = BANDS + OVERLAP;
const timeAt = (p: number) => DRAW_MS * (1 - Math.sqrt(1 - p)); // when ease-out-quad progress reaches p
const WEB_STRIPES = Array.from({ length: BANDS }, (_, i) => {
  const start = timeAt(i / totalSlices);
  const end = timeAt(Math.min(1, (i + OVERLAP) / totalSlices));
  return webTransition(['opacity'], end - start, cssEase.outQuad, DRAW_DELAY + start);
});

function WebBands({ bands, px, instant }: { bands: string[]; px: number; instant: boolean }) {
  const shown = useSharedValue(instant ? 1 : 0);
  useEffect(() => (instant ? undefined : setAfterFirstFrame(shown, 1)), [instant, shown]);
  const style = useAnimatedStyle(() => ({ opacity: shown.value }));

  return bands.map((d, i) => (
    <Animated.View key={i} style={[StyleSheet.absoluteFill, style, WEB_STRIPES[i]]} pointerEvents="none">
      <Svg width={px} height={px}>
        <Path d={d} fill={colors.text} />
      </Svg>
    </Animated.View>
  ));
}

function Band({ index, path, px, progress }: { index: number; path: string; px: number; progress: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    // Spread progress across the stripes: stripe 0 starts first, the last one ends at 1.
    const t = progress.value * (BANDS + OVERLAP) - index;
    return { opacity: Math.min(1, Math.max(0, t / OVERLAP)) };
  });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
      <Svg width={px} height={px}>
        <Path d={path} fill={colors.text} />
      </Svg>
    </Animated.View>
  );
}

// Turns a QR code into BANDS svg paths, one per diagonal stripe.
function buildBands(value: string) {
  const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' });
  const size = modules.size; // squares per side
  const cell = Math.max(1, Math.floor(TARGET_SIZE / size)); // whole pixels, so squares line up
  const bands: string[] = Array.from({ length: BANDS }, () => '');
  const maxDiagonal = (size - 1) * 2;

  const bandOf = (row: number, col: number) =>
    Math.min(BANDS - 1, Math.floor(((row + col) / maxDiagonal) * BANDS));

  // Dark squares that sit side by side (in the same stripe) are drawn as one
  // wide bar. Fewer shapes, and no faint seams between touching squares.
  for (let row = 0; row < size; row++) {
    let col = 0;
    while (col < size) {
      if (!modules.get(row, col)) {
        col++;
        continue;
      }
      const band = bandOf(row, col);
      let end = col + 1;
      while (end < size && modules.get(row, end) && bandOf(row, end) === band) end++;
      const width = (end - col) * cell;
      // A rectangle: move to its top-left corner, then right, down, left, close.
      bands[band] += `M${col * cell} ${row * cell}h${width}v${cell}h-${width}z`;
      col = end;
    }
  }
  return { size, cell, bands };
}
