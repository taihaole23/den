// The + in the Home header.
// Closed: see-through with a black +, just like the bell next to it.
// Open:   fills black and the + turns 45° into a ×.

import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from 'react-native-reanimated';
import { Plus } from 'lucide-react-native';

import { colors, motion, radius, touchTarget } from '../../theme';
import { PressableScale } from '../PressableScale';

type Props = {
  open: boolean;
  onPress: () => void;
};

const ease = { duration: motion.normal, easing: Easing.out(Easing.cubic) };

export function PlusButton({ open, onPress }: Props) {
  // 0 = closed, 1 = open. Glides between the two whenever `open` changes.
  const progress = useDerivedValue(() => withTiming(open ? 1 : 0, ease), [open]);

  const circleStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], ['rgba(17,17,20,0)', colors.primary]),
  }));

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${progress.value * 45}deg` }],
  }));

  // A black and a white icon sit on top of each other and cross-fade,
  // so the icon colour changes in step with the circle.
  const darkIconStyle = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));
  const lightIconStyle = useAnimatedStyle(() => ({ opacity: progress.value }));

  return (
    <PressableScale
      onPress={onPress}
      haptic={false} // the menu gives its own light tap when it opens
      accessibilityRole="button"
      accessibilityLabel={open ? 'Close menu' : 'Add something'}
      accessibilityState={{ expanded: open }}
    >
      <Animated.View style={[styles.circle, circleStyle]}>
        <Animated.View style={iconStyle}>
          <Animated.View style={darkIconStyle}>
            <Plus size={24} color={colors.text} strokeWidth={2.4} />
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, lightIconStyle]}>
            <Plus size={24} color={colors.onPrimary} strokeWidth={2.4} />
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  circle: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
