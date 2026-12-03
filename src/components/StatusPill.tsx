// A pastel status pill:  ( ● Sleeping )
// For "Home" and "Down to hang" the dot gently pulses: a soft ring grows
// out of it and fades, then rests before the next pulse.

import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { fonts, radius, statusColors } from '../theme';
import type { StatusKey } from '../theme';
import { statusLabels } from './statusIcons';

// Statuses that mean "come find me", so they get a little heartbeat.
const PULSING: StatusKey[] = ['home', 'hang'];

const DOT_SIZE = 7;
const PULSE_MS = 2000; // one full cycle, including the rest at the end

export function StatusPill({ status }: { status: StatusKey }) {
  const c = statusColors[status];
  const reduceMotion = useReducedMotion(); // respect the phone's "reduce motion" setting
  const shouldPulse = PULSING.includes(status) && !reduceMotion;

  // Goes 0 → 1 over and over. The ring's size and fade are worked out from it.
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!shouldPulse) return;
    progress.set(withRepeat(withTiming(1, { duration: PULSE_MS, easing: Easing.linear }), -1));
    return () => {
      cancelAnimation(progress);
      progress.set(0);
    };
  }, [shouldPulse, progress]);

  const ringStyle = useAnimatedStyle(() => ({
    // Grow and fade during the first 70% of the cycle, then stay hidden (the rest).
    opacity: interpolate(progress.value, [0, 0.7, 1], [0.55, 0, 0]),
    transform: [{ scale: interpolate(progress.value, [0, 0.7, 1], [1, 2.6, 2.6]) }],
  }));

  return (
    <View style={[styles.pill, { backgroundColor: c.tagBg }]}>
      <View style={styles.dotHolder}>
        {shouldPulse && (
          <Animated.View style={[styles.dot, styles.ring, { backgroundColor: c.dot }, ringStyle]} />
        )}
        <View style={[styles.dot, { backgroundColor: c.dot }]} />
      </View>
      <Text style={[styles.label, { color: c.tagText }]} numberOfLines={1}>
        {statusLabels[status]}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
  },
  dotHolder: {
    width: DOT_SIZE,
    height: DOT_SIZE,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: radius.pill,
  },
  ring: {
    position: 'absolute',
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
});
