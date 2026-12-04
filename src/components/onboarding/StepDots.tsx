// Onboarding progress dots:  ▬ •   (step 1 of 2)   • ▬   (step 2 of 2)
//
// One number, `position`, glides from the previous step to this one.
// Each dot is wider and darker the closer `position` is to it, so the
// long black pill seems to slide over from the dot before.

import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';

import { colors, radius } from '../../theme';

const DOT = 8; // a resting dot
const ACTIVE = 22; // the current step's pill
const slide = { duration: 300, easing: Easing.inOut(Easing.cubic) };

type Props = {
  count: number;
  step: number; // 0-based
  from?: number; // where the pill starts when this screen opens (default: the step before)
};

export function StepDots({ count, step, from = step - 1 }: Props) {
  const position = useSharedValue(from);

  useEffect(() => {
    position.set(withTiming(step, slide));
  }, [step, position]);

  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`Step ${step + 1} of ${count}`}
    >
      {Array.from({ length: count }, (_, i) => (
        <Dot key={i} index={i} position={position} />
      ))}
    </View>
  );
}

function Dot({ index, position }: { index: number; position: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    // 1 when the pill is right here, 0 when it's a whole step (or more) away.
    const closeness = Math.max(0, 1 - Math.abs(position.value - index));
    return {
      width: DOT + (ACTIVE - DOT) * closeness,
      backgroundColor: interpolateColor(closeness, [0, 1], [colors.hairline, colors.primary]),
    };
  });

  return <Animated.View style={[styles.dot, style]} />;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    height: DOT,
    borderRadius: radius.pill,
  },
});
