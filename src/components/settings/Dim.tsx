// Fades a group back and stops it taking taps, e.g. every notification switch while
// "Status pings" is off. The fade is quick and eased (no bounce).
//
//   <Dim when={!prefs.pingsOn}>…</Dim>

import { useEffect } from 'react';
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { motion } from '../../theme';

const DIMMED = 0.4;

export function Dim({ when, children, style }: { when: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const opacity = useSharedValue(when ? DIMMED : 1);
  useEffect(() => {
    opacity.set(withTiming(when ? DIMMED : 1, { duration: motion.normal, easing: Easing.out(Easing.quad) }));
  }, [when, opacity]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      style={[style, animated]}
      pointerEvents={when ? 'none' : 'auto'}
      accessibilityState={{ disabled: when }}
    >
      {children}
    </Animated.View>
  );
}
