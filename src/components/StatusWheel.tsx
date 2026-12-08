// The status picker on the Change Status screen: a wheel of pills that loops.
//
//          ( ● Sleeping )        ← faded
//        ( ● Studying )
//   [  ( ● Guests over )  ]      ← the one in the grey band is picked (black)
//        ( ● Out )
//          ( ● Down to hang )    ← faded, and after it comes Home again
//
// Drag it up or down (a flick keeps it rolling), and it settles on the
// nearest pill. Tap a pill above or below to roll it into the middle.
//
// How the loop works: `pos` is a number that just counts up or down
// (… 5, 6, 7 …) and never wraps. Each pill works out how far it is from `pos`
// *around the circle*, so after the last pill the first one comes round again.

import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  interpolateColor,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from '../lib/haptics';

import { colors, fonts, radius, shadow, space } from '../theme';
import { useSheetGesture } from './Sheet';

const ROW = 60; // the distance between pills
const VISIBLE = 5; // rows you can see: the middle one plus two each side
const HEIGHT = ROW * VISIBLE;
const FLICK = 0.18; // how far a flick carries on (seconds' worth of its speed)
// Settling onto a pill: quick, no bounce. Longer rolls take a little longer.
// ('worklet' because the drag code calls it on the animation thread, where only worklets can run.)
function settle(rows: number) {
  'worklet';
  return { duration: Math.min(220 + rows * 45, 480), easing: Easing.out(Easing.cubic) };
}

export type WheelItem<K extends string> = { key: K; label: string; dot: string };

type Props<K extends string> = {
  items: WheelItem<K>[];
  value: K;
  onChange: (key: K) => void;
};

// "How far is pill i from pos, going the short way round the circle?"
// e.g. with 6 pills, pill 0 is 1 step AFTER pill 5, not 5 steps before it.
function distanceAround(i: number, pos: number, n: number) {
  'worklet';
  const d = (((i - pos) % n) + n) % n; // 0 … n
  return d > n / 2 ? d - n : d; // -n/2 … n/2
}

export function StatusWheel<K extends string>({ items, value, onChange }: Props<K>) {
  const n = items.length;
  const pos = useSharedValue(Math.max(0, items.findIndex((it) => it.key === value)));
  const start = useSharedValue(0); // pos when the finger went down
  const dragging = useSharedValue(false);
  const sheetPan = useSheetGesture();

  // Each time a new pill reaches the middle: a tiny tick, like a dial, and tell the screen.
  const pick = (index: number) => {
    Haptics.selectionAsync().catch(() => {});
    onChange(items[index].key);
  };
  useAnimatedReaction(
    () => ((Math.round(pos.value) % n) + n) % n,
    (now, before) => {
      if (before !== null && now !== before) scheduleOnRN(pick, now);
    },
  );

  // Stop a roll that's still going if the screen closes.
  useEffect(() => () => cancelAnimation(pos), [pos]);

  const pan = usePanGesture({
    activeOffsetY: [-5, 5], // a small up/down drag is ours (before the page or the sheet take it)
    failOffsetX: [-20, 20], // sideways isn't
    block: sheetPan, // the sheet waits to see if this is a wheel drag
    onBegin: () => {
      'worklet';
      cancelAnimation(pos); // catch a rolling wheel
      start.set(pos.get());
    },
    onActivate: () => {
      'worklet';
      dragging.set(true);
    },
    onUpdate: (e) => {
      'worklet';
      pos.set(start.get() - e.translationY / ROW);
    },
    onDeactivate: (e) => {
      'worklet';
      const target = Math.round(pos.get() - (e.velocityY * FLICK) / ROW);
      pos.set(withTiming(target, settle(Math.abs(target - pos.get()))));
    },
    onFinalize: () => {
      'worklet';
      // Touched a rolling wheel without dragging: it stopped, so settle on the nearest pill.
      if (!dragging.get()) {
        const target = Math.round(pos.get());
        if (target !== pos.get()) pos.set(withTiming(target, settle(1)));
      }
      dragging.set(false);
    },
  });

  // Tapping a row above or below rolls it to the middle. One tap gesture for the
  // whole wheel (rather than a button per pill), so a drag that starts on a pill
  // still turns the wheel, on web too.
  const tap = useTapGesture({
    onActivate: (e) => {
      'worklet';
      const rows = Math.round((e.y - HEIGHT / 2) / ROW); // -2 … 2
      if (rows === 0 || Math.abs(rows) > 2) return;
      pos.set(withTiming(Math.round(pos.get()) + rows, settle(Math.abs(rows))));
    },
  });
  // A drag wins; a tap only counts if there was no drag.
  const gesture = useExclusiveGestures(pan, tap);

  // For screen readers: picking a pill rolls it to the middle, the short way round.
  const rollTo = (i: number) => {
    const target = Math.round(pos.get() + distanceAround(i, pos.get(), n));
    pos.set(withTiming(target, settle(Math.abs(target - pos.get()))));
  };

  return (
    <GestureDetector gesture={gesture}>
      <View style={styles.wheel} accessibilityRole="radiogroup">
        <View style={styles.band} />
        {items.map((item, i) => (
          <WheelPill
            key={item.key}
            item={item}
            index={i}
            count={n}
            pos={pos}
            selected={item.key === value}
            onPick={() => rollTo(i)}
          />
        ))}
      </View>
    </GestureDetector>
  );
}

type PillProps<K extends string> = {
  item: WheelItem<K>;
  index: number;
  count: number;
  pos: SharedValue<number>;
  selected: boolean;
  onPick: () => void;
};

function WheelPill<K extends string>({ item, index, count, pos, selected, onPick }: PillProps<K>) {
  // Where am I, how big, how see-through: all from my distance to the middle.
  const placeStyle = useAnimatedStyle(() => {
    const d = distanceAround(index, pos.value, count);
    const far = Math.abs(d);
    return {
      opacity: interpolate(far, [0, 1, 2, 2.6], [1, 1, 0.4, 0], 'clamp'),
      transform: [{ translateY: d * ROW }, { scale: interpolate(far, [0, 1, 2], [1.08, 1, 0.92], 'clamp') }],
    };
  });

  // Black in the middle, white elsewhere, blending as it rolls through.
  const pillStyle = useAnimatedStyle(() => {
    const on = interpolate(Math.abs(distanceAround(index, pos.value, count)), [0, 1], [1, 0], 'clamp');
    return { backgroundColor: interpolateColor(on, [0, 1], [colors.card, colors.primary]) };
  });
  // The label flips colour at the halfway point, so it's never grey-on-grey.
  const textStyle = useAnimatedStyle(() => ({
    color: Math.abs(distanceAround(index, pos.value, count)) < 0.5 ? colors.onPrimary : colors.text,
  }));

  return (
    <Animated.View style={[styles.slot, placeStyle]}>
      <Animated.View
        style={[styles.pill, pillStyle]}
        accessible
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={item.label}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={onPick}
      >
        <View style={[styles.dot, { backgroundColor: item.dot }]} />
        <Animated.Text style={[styles.label, textStyle]} numberOfLines={1}>
          {item.label}
        </Animated.Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wheel: {
    height: HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  // The soft grey strip behind the middle row.
  band: {
    position: 'absolute',
    top: (HEIGHT - ROW) / 2,
    width: '78%',
    maxWidth: 300,
    height: ROW,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
  },
  // Every pill sits in the middle row; translateY moves it up or down from there.
  slot: {
    position: 'absolute',
    top: (HEIGHT - ROW) / 2,
    left: 0,
    right: 0,
    height: ROW,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    height: 50,
    paddingHorizontal: space.xl + 2,
    borderRadius: radius.pill,
    ...shadow.card,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 18,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: radius.pill,
  },
});
