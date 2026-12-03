// A selectable pill. Selected = black with white text, and a little bigger.
//
//   size "large":  ( ● Studying )   status chips, white, with a coloured dot
//   size "small":  ( 1 hour )       duration chips, outlined
//
// The colour fades over ~180ms; the size change uses a well-damped spring:
// it settles with at most a hair of overshoot, no wobble.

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
import * as Haptics from 'expo-haptics';

import { colors, fonts, radius, shadow, space, touchTarget } from '../theme';
import { PressableScale } from './PressableScale';

const GROW = { large: 1.06, small: 1.04 }; // how much bigger the selected chip gets
const sizeSpring = { duration: 200, dampingRatio: 0.8 }; // springy but settled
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
    scale.set(withSpring(selected ? GROW[size] : 1, sizeSpring));
    on.set(withTiming(selected ? 1 : 0, colourEase));
  }, [selected, size, scale, on]);

  const offBg = large ? colors.card : 'transparent';
  const offBorder = large ? colors.card : colors.hairline;

  const chipStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.value, [0, 1], [offBg, colors.primary]),
    borderColor: interpolateColor(on.value, [0, 1], [offBorder, colors.primary]),
    transform: [{ scale: scale.value }],
  }));

  const textStyle = useAnimatedStyle(() => ({
    color: interpolateColor(on.value, [0, 1], [colors.text, colors.onPrimary]),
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
      <Animated.View
        style={[
          large ? styles.large : styles.small,
          // The selected chip gets a soft shadow so it lifts off the page.
          selected ? shadow.floating : large && shadow.card,
          chipStyle,
        ]}
      >
        {dot && <View style={[styles.dot, { backgroundColor: dot }]} />}
        <Animated.Text style={[large ? styles.largeText : styles.smallText, textStyle]} numberOfLines={1}>
          {label}
        </Animated.Text>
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
