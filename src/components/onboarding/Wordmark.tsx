// The "den." logo, where the period is a little status dot that slowly
// cycles through the status colours (holds each one, then cross-fades).
//
//   <Wordmark clock={clock} />   clock comes from useLoopClock()

import { StyleSheet, Text, View } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';

import { colors, fonts, radius, statusColors } from '../../theme';

// "Out" (grey) is skipped: it looks like the logo switched off.
const DOT_COLOURS = [
  statusColors.home.dot,
  statusColors.sleeping.dot,
  statusColors.studying.dot,
  statusColors.guests.dot,
  statusColors.hang.dot,
];
const HOLD_MS = 1800; // time resting on each colour
const FADE_MS = 600; // cross-fade to the next one
const STEP_MS = HOLD_MS + FADE_MS;

const DOT = 10;

export function Wordmark({ clock }: { clock: SharedValue<number> }) {
  const dotStyle = useAnimatedStyle(() => {
    const steps = clock.value / STEP_MS;
    const i = Math.floor(steps) % DOT_COLOURS.length;
    const next = (i + 1) % DOT_COLOURS.length;
    // How far through the cross-fade we are: 0 while holding, then 0 → 1.
    const intoStep = (steps - Math.floor(steps)) * STEP_MS;
    const fade = Math.max(0, (intoStep - HOLD_MS) / FADE_MS);
    const eased = fade * fade * (3 - 2 * fade); // smooth start and finish

    return {
      backgroundColor: interpolateColor(eased, [0, 1], [DOT_COLOURS[i], DOT_COLOURS[next]]),
      // A tiny swell mid-change, so the eye catches it.
      transform: [{ scale: 1 + 0.18 * Math.sin(eased * Math.PI) }],
    };
  });

  return (
    <View style={styles.row} accessible accessibilityRole="header" accessibilityLabel="den.">
      <Text style={styles.word}>den</Text>
      <Animated.View style={[styles.dot, dotStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  word: {
    fontFamily: fonts.extraBold,
    fontSize: 30,
    lineHeight: 34,
    letterSpacing: -0.9,
    color: colors.text,
  },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: radius.pill,
    marginLeft: 2,
    marginBottom: 7, // sits on the text's baseline, like a full stop
  },
});
