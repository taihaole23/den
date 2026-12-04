// A clock for "always gently moving" animations (floating pills, the wordmark dot).
//
// Returns a shared value that counts up in milliseconds, every frame.
// Animations read it and work out where they should be with Math.sin(), so they
// loop smoothly forever without ever "restarting".
//
// It pauses while the screen isn't visible (e.g. another screen is on top),
// and doesn't run at all if the phone's "reduce motion" setting is on.

import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { useFrameCallback, useReducedMotion, useSharedValue } from 'react-native-reanimated';

export function useLoopClock() {
  const reduceMotion = useReducedMotion();
  const time = useSharedValue(0);

  const frame = useFrameCallback((info) => {
    // Add the time since the last frame (rather than reading a start time),
    // so after a pause it carries on from where it stopped.
    time.set(time.get() + (info.timeSincePreviousFrame ?? 0));
  }, false);

  useFocusEffect(
    useCallback(() => {
      if (reduceMotion) return;
      frame.setActive(true);
      return () => frame.setActive(false);
    }, [reduceMotion, frame]),
  );

  return time;
}
