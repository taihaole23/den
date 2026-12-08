// A pressable that shrinks a little while held, then eases back.
// Use it for anything tappable: rows, buttons, cards.
//
//   <PressableScale onPress={...} style={styles.card}>...</PressableScale>

import type { ReactNode } from 'react';
import { Pressable } from 'react-native';
import type { PressableProps, StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import * as Haptics from '../lib/haptics';

import { motion } from '../theme';

type Props = Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>; // applied to the part that shrinks
  scaleTo?: number; // how small it gets while pressed (1 = no shrink)
  haptic?: boolean; // light tap on press (default on)
};

export function PressableScale({
  children,
  style,
  scaleTo = motion.pressScale,
  haptic = true,
  onPressIn,
  onPressOut,
  ...rest
}: Props) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      {...rest}
      onPressIn={(e) => {
        scale.set(withTiming(scaleTo, { duration: motion.fast, easing: Easing.out(Easing.quad) }));
        if (haptic) {
          // Haptics aren't available everywhere (e.g. web), so failures are ignored.
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.set(withTiming(1, { duration: motion.normal, easing: Easing.out(Easing.cubic) }));
        onPressOut?.(e);
      }}
    >
      <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
    </Pressable>
  );
}
