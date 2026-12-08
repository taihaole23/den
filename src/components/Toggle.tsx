// An on/off switch drawn to match den. (React Native's built-in Switch looks
// different on every platform). Black track when on, grey when off; the white
// knob glides across.
//
// `disabled` = shown but can't be flipped (Settings' "coming soon" notifications): the screen
// fades the whole row, so the switch itself just stops listening.

import { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from '../lib/haptics';

import { colors, radius } from '../theme';

const WIDTH = 56;
const HEIGHT = 34;
const PAD = 4;
const KNOB = HEIGHT - PAD * 2;
const glide = { duration: 200, easing: Easing.out(Easing.cubic) };

type Props = {
  value: boolean;
  onChange: (next: boolean) => void;
  label: string; // read out by screen readers
  disabled?: boolean;
};

export function Toggle({ value, onChange, label, disabled = false }: Props) {
  const on = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    on.set(withTiming(value ? 1 : 0, glide));
  }, [value, on]);

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.value, [0, 1], [colors.hairline, colors.primary]),
  }));

  const knobStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(on.value, [0, 1], [0, WIDTH - KNOB - PAD * 2]) }],
  }));

  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onChange(!value);
      }}
      disabled={disabled}
      hitSlop={8} // a bit easier to hit than it looks
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={label}
    >
      <Animated.View style={[styles.track, trackStyle]}>
        <Animated.View style={[styles.knob, knobStyle]} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    width: WIDTH,
    height: HEIGHT,
    padding: PAD,
    borderRadius: radius.pill,
  },
  knob: {
    width: KNOB,
    height: KNOB,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    boxShadow: '0px 1px 3px rgba(17, 17, 20, 0.20)',
  },
});
