// A box whose height glides to fit whatever is inside it, instead of snapping.
//
//   <AutoHeight style={styles.card}>...</AutoHeight>
//
// How: the content sits inside, measuring itself (onLayout). Whenever its height changes,
// the outer box animates its own height to match, and hides whatever pokes out meanwhile.
// (Reanimated's ready-made "layout" animations do this with a stretch on the web, which
// squashes text, so we animate the height ourselves.)

import { useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { LayoutChangeEvent, StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { motion } from '../theme';

type Props = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>; // the outer box (background, corners, shadow)
  contentStyle?: StyleProp<ViewStyle>; // the inside (padding, gaps)
};

export function AutoHeight({ children, style, contentStyle }: Props) {
  const height = useSharedValue(0);
  const [measured, setMeasured] = useState(false);

  const onLayout = (e: LayoutChangeEvent) => {
    const next = e.nativeEvent.layout.height;
    if (!measured) {
      height.set(next); // first time: just be the right size, no animation
      setMeasured(true);
    } else {
      height.set(withTiming(next, { duration: motion.slow, easing: Easing.out(Easing.cubic) }));
    }
  };

  const animatedHeight = useAnimatedStyle(() => ({ height: height.value }));

  return (
    // Until the first measurement, the box is simply as tall as its content.
    <Animated.View style={[style, styles.clip, measured && animatedHeight]}>
      <View onLayout={onLayout} style={[contentStyle, measured && styles.free]}>
        {children}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  // Lets the content take its natural height while the box animates around it.
  free: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
});
