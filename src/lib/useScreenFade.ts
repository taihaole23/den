// The open/close fade shared by the see-through screens on top of Settings
// (Profile, Change email, and every SubPage: notifications, quiet hours…).
//
//   const fade = useScreenFade();
//   <Animated.View style={[styles.backdrop, fade.backdropStyle]} />   ← grey background
//   <Animated.View style={[styles.fill, fade.contentStyle]}>…          ← everything else
//   fade.fadeOut(() => router.back());                                   ← leave
//
// Opening: the grey background fades in (the content rises in on its own entrance).
// Leaving: the content fades out quickly, the background a little slower, then `go` runs.
// Phones animate with withTiming; the website hands the same fades to the browser as CSS
// transitions (see webMotion.ts), so they stay smooth while the screen is being built.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { motion } from '../theme';
import { IS_WEB, cssEase, setAfterFirstFrame, webTransition } from './webMotion';

// withTiming's default curve is ease-in-out quad, so the CSS twin is too.
const webIn = webTransition(['opacity'], motion.fast, cssEase.inOutQuad);
const webOutBackdrop = webTransition(['opacity'], motion.normal, cssEase.inOutQuad);
const webOutContent = webTransition(['opacity'], motion.fast, cssEase.inOutQuad);

export function useScreenFade() {
  const backdrop = useSharedValue(0);
  const content = useSharedValue(1);
  const [leaving, setLeaving] = useState(false); // web: switches to the fade-out timings
  const go = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    if (IS_WEB) return setAfterFirstFrame(backdrop, 1);
    backdrop.set(withTiming(1, { duration: motion.fast }));
  }, [backdrop]);

  // Web: the fade-out timings are on the screen now, so start fading, and leave once it's done.
  useEffect(() => {
    if (!IS_WEB || !leaving) return;
    content.set(0);
    backdrop.set(0);
    const timer = setTimeout(() => go.current?.(), motion.normal);
    return () => clearTimeout(timer);
  }, [leaving, content, backdrop]);

  const fadeOut = useCallback(
    (then: () => void) => {
      if (IS_WEB) {
        go.current = then;
        setLeaving(true);
        return;
      }
      content.set(withTiming(0, { duration: motion.fast }));
      backdrop.set(
        withTiming(0, { duration: motion.normal }, (finished) => {
          if (finished) scheduleOnRN(then);
        }),
      );
    },
    [content, backdrop],
  );

  const backdropAnimated = useAnimatedStyle(() => ({ opacity: backdrop.value }));
  const contentAnimated = useAnimatedStyle(() => ({ opacity: content.value }));

  return {
    backdropStyle: [backdropAnimated, leaving ? webOutBackdrop : webIn],
    contentStyle: [contentAnimated, leaving && webOutContent],
    fadeOut,
  };
}
