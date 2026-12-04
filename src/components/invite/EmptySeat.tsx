// A dashed, empty avatar circle: a spot in the suite nobody has taken yet.
// It slowly "breathes" (fades and swells a touch), like it's waiting for someone.
// Give each seat a different `index` so they breathe one after the other.

import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { colors, radius } from '../../theme';

const BREATH_MS = 1300; // one way (in or out)
const STAGGER_MS = 350; // gap between neighbouring seats

export function EmptySeat({ size, index }: { size: number; index: number }) {
  const reduceMotion = useReducedMotion();
  const breath = useSharedValue(0); // 0 = resting, 1 = fully "in"

  useEffect(() => {
    if (reduceMotion) return;
    // withRepeat(…, -1, true) = forever, reversing each time (in, out, in, out…).
    breath.set(
      withDelay(
        index * STAGGER_MS,
        withRepeat(withTiming(1, { duration: BREATH_MS, easing: Easing.inOut(Easing.sin) }), -1, true),
      ),
    );
  }, [reduceMotion, index, breath]);

  const style = useAnimatedStyle(() => ({
    opacity: 0.55 + 0.45 * breath.value,
    transform: [{ scale: 0.95 + 0.05 * breath.value }],
  }));

  return (
    <Animated.View
      style={[styles.seat, { width: size, height: size }, style]}
      accessible
      accessibilityLabel="Empty seat"
    />
  );
}

const styles = StyleSheet.create({
  seat: {
    borderRadius: radius.pill,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.hairline,
  },
});
