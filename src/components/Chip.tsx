// A selectable pill. Selected = black with white text, and a little bigger.
//
//   size "large":  ( ● Studying )   status chips, white, with a coloured dot
//   size "small":  ( 1 hour )       duration chips, outlined
//
// The newly picked chip grows with a well-damped spring. The chip you picked
// AWAY from just eases back down (no spring), so only the new one draws the eye.
// Background and the "lifted" shadow fade over ~180ms; the label flips at the midpoint.

import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from '../lib/haptics';

import { colors, fonts, radius, shadow, space, touchTarget } from '../theme';
import { PressableScale } from './PressableScale';

const GROW = { large: 1.06, small: 1.04 }; // how much bigger the selected chip gets
const sizeSpring = { duration: 200, dampingRatio: 0.8 }; // springy but settled
const shrinkEase = { duration: 180, easing: Easing.out(Easing.cubic) }; // quiet, no bounce
const colourEase = { duration: 180, easing: Easing.out(Easing.quad) };

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
  size?: 'large' | 'small';
  dot?: string; // colour of the little dot (status chips only)
};

export function Chip({ label, selected, onPress, size = 'large', dot }: Props) {
  const large = size === 'large';
  const scale = useSharedValue(selected ? GROW[size] : 1);
  const on = useSharedValue(selected ? 1 : 0); // 0 = plain, 1 = selected (in between while fading)

  useEffect(() => {
    scale.set(selected ? withSpring(GROW[size], sizeSpring) : withTiming(1, shrinkEase));
    on.set(withTiming(selected ? 1 : 0, colourEase));
  }, [selected, size, scale, on]);

  // Outlined chips use the page colour rather than see-through, so fading to/from
  // black doesn't pass through a muddy semi-transparent grey.
  const offBg = large ? colors.card : colors.background;
  const offBorder = large ? colors.card : colors.hairline;

  const scaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const chipStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.value, [0, 1], [offBg, colors.primary]),
    borderColor: interpolateColor(on.value, [0, 1], [offBorder, colors.primary]),
  }));

  // The selected chip's soft shadow lives on its own layer underneath, so it
  // can fade in and out with the colour rather than switching on/off in one frame.
  const liftStyle = useAnimatedStyle(() => ({
    opacity: on.value,
  }));

  // The label switches colour in one step at the halfway point (instead of fading
  // alongside the background), so it's always dark-on-light or light-on-dark.
  // Fading both together made the label vanish into the grey mid-way: a flicker.
  const textStyle = useAnimatedStyle(() => ({
    color: on.value > 0.5 ? colors.onPrimary : colors.text,
  }));

  const chip = (
    <PressableScale
      onPress={() => {
        if (!selected) Haptics.selectionAsync().catch(() => {}); // a tiny tick, like a dial
        onPress();
      }}
      haptic={false}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
    >
      <Animated.View style={scaleStyle}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.lift, liftStyle]} />
        <Animated.View style={[large ? styles.large : styles.small, large && shadow.card, chipStyle]}>
          {dot && <View style={[styles.dot, { backgroundColor: dot }]} />}
          <Animated.Text style={[large ? styles.largeText : styles.smallText, textStyle]} numberOfLines={1}>
            {label}
          </Animated.Text>
        </Animated.View>
      </Animated.View>
    </PressableScale>
  );

  // Duration chips sit in a row and each stretch to fill their share of it.
  return large ? chip : <View style={styles.smallHolder}>{chip}</View>;
}

const styles = StyleSheet.create({
  large: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    height: 50,
    paddingHorizontal: space.xl + 2,
    borderRadius: radius.pill,
    borderWidth: 1.5,
  },
  largeText: {
    fontFamily: fonts.bold,
    fontSize: 18,
  },
  // Shadow-only layer under the chip. Its fill matches the page, so only the
  // shadow shows (even under the see-through duration chips).
  lift: {
    borderRadius: radius.pill,
    backgroundColor: colors.background,
    ...shadow.floating,
  },
  smallHolder: {
    flexGrow: 1,
  },
  small: {
    height: touchTarget,
    paddingHorizontal: space.md + 2,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallText: {
    fontFamily: fonts.bold,
    fontSize: 16,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: radius.pill,
  },
});
