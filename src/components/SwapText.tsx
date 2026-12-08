// Text that animates when it changes instead of snapping:
// the old words fade out upwards, then the new words fade in from below.
//
//   <SwapText style={styles.bold}>{word}</SwapText>
//
// styleFor: extra style that depends on the text itself (e.g. an emoji drawn bigger than a
// letter). It follows the text that's ON SCREEN, so the old text keeps its own look while
// it fades out.

import { useEffect, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const SHIFT = 6; // how far (px) the words drift while swapping
const outEase = { duration: 90, easing: Easing.in(Easing.quad) };
const inEase = { duration: 160, easing: Easing.out(Easing.cubic) };

type TextStyle = ComponentProps<typeof Animated.Text>['style']; // plain or animated styles

type Props = {
  children: string;
  style?: TextStyle;
  styleFor?: (shown: string) => TextStyle;
  numberOfLines?: number;
};

export function SwapText({ children: text, style, styleFor, numberOfLines }: Props) {
  // What's on screen right now. Lags behind `text` while the old words fade out.
  const [shown, setShown] = useState(text);
  const opacity = useSharedValue(1);
  const y = useSharedValue(0);
  const mounted = useRef(false);

  // 1. Text changed: fade the old words out, then show the new ones.
  useEffect(() => {
    if (text === shown) return;
    y.set(withTiming(-SHIFT, outEase));
    opacity.set(
      withTiming(0, outEase, (finished) => {
        if (finished) scheduleOnRN(setShown, text);
      }),
    );
    // (If you tap again mid-fade, this runs again and the newest text wins.)
  }, [text, shown, opacity, y]);

  // 2. New words are on screen: bring them in from just below.
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true; // first appearance: no animation needed
      return;
    }
    y.set(withSequence(withTiming(SHIFT, { duration: 0 }), withTiming(0, inEase)));
    opacity.set(withTiming(1, inEase));
  }, [shown, opacity, y]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: y.value }],
  }));

  return (
    <Animated.Text style={[style, styleFor?.(shown), animatedStyle]} numberOfLines={numberOfLines}>
      {shown}
    </Animated.Text>
  );
}
