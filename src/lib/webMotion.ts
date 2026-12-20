// Smooth motion on the website.
//
// On phones, Reanimated runs animations on their own thread, so they stay smooth even while
// the app is busy. In a browser that thread doesn't exist: every frame of a withTiming is
// worked out in JavaScript, on the same thread that is building the screen. When a sheet
// opens, building the new screen blocks that thread for a moment and the slide stutters
// (fewer frames than a 120Hz phone can show).
//
// The fix, for the web only: let the browser animate. A CSS transition is handed to the
// browser's compositor (its own drawing thread), which keeps it moving at the screen's full
// refresh rate whatever JavaScript is doing. Reanimated supports this directly: put
// transitionProperty / transitionDuration / transitionTimingFunction in an Animated.View's
// style, then just SET the value (no withTiming) and the browser glides to it.
//
// The curves below are the exact CSS twins of the Reanimated easings we use on phones,
// so the motion looks the same on both. Only transform and opacity are handed off:
// those are the two the compositor can animate by itself.

import { Platform } from 'react-native';
import { cubicBezier } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';

export const IS_WEB = Platform.OS === 'web';

// Easing.out(Easing.cubic) → cubicBezier(0.33, 1, 0.68, 1), and so on.
export const cssEase = {
  outCubic: cubicBezier(0.33, 1, 0.68, 1),
  inCubic: cubicBezier(0.32, 0, 0.67, 0),
  outQuad: cubicBezier(0.5, 1, 0.89, 1),
  inQuad: cubicBezier(0.11, 0, 0.5, 0),
  inOutQuad: cubicBezier(0.45, 0, 0.55, 1),
  inOutCubic: cubicBezier(0.65, 0, 0.35, 1),
  // Easing.out(Easing.back(1.6)): overshoots once, then settles (the + menu's "pop").
  outBack: cubicBezier(0.34, 1.56, 0.64, 1),
};

type Curve = (typeof cssEase)[keyof typeof cssEase];
type Animatable = 'transform' | 'opacity';

// The style bit that tells the browser to animate these properties. Phones get nothing.
// Give lists to time each property differently: webTransition(['opacity', 'transform'], [220, 280], [a, b]).
export function webTransition(
  properties: Animatable[],
  duration: number | number[],
  curve: Curve | Curve[],
  delay: number | number[] = 0,
) {
  if (!IS_WEB) return null;
  return {
    transitionProperty: properties,
    transitionDuration: duration,
    transitionTimingFunction: curve,
    transitionDelay: delay,
  };
}

// The browser only animates a change it has seen the "before" of. A view that has just
// appeared hasn't been drawn yet, so wait one frame before setting its "after" value.
export function setAfterFirstFrame(value: SharedValue<number>, to: number) {
  const id = requestAnimationFrame(() => value.set(to));
  return () => cancelAnimationFrame(id);
}
