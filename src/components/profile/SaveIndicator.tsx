// The little "saving… → saved ✓" next to the Profile page's title.
//   saving → fades in
//   saved  → the word swaps to "saved" with a tick, stays a moment, then fades away
//   idle   → hidden (a save failed: the toast says what happened instead)

import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { Check } from 'lucide-react-native';

import { SwapText } from '../SwapText';
import { editCopy } from '../../lib/profileCopy';
import { colors, fonts, motion, radius, space } from '../../theme';

export type SaveState = 'idle' | 'saving' | 'saved';

const SHOW_SAVED_MS = 1400; // how long "saved" stays before fading
const ease = { duration: motion.normal, easing: Easing.out(Easing.cubic) };

// `count` goes up with every save, so two "saved"s in a row each get their moment.
export function SaveIndicator({ state, count }: { state: SaveState; count: number }) {
  const opacity = useSharedValue(0);
  const tick = useSharedValue(0);

  useEffect(() => {
    if (state === 'saving') {
      opacity.set(withTiming(1, ease));
      tick.set(withTiming(0, { duration: motion.fast }));
    } else if (state === 'saved') {
      opacity.set(withSequence(withTiming(1, ease), withDelay(SHOW_SAVED_MS, withTiming(0, { duration: motion.slow }))));
      tick.set(withTiming(1, ease));
    } else {
      opacity.set(withTiming(0, ease));
    }
  }, [state, count, opacity, tick]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const tickStyle = useAnimatedStyle(() => ({ opacity: tick.value, transform: [{ scale: 0.6 + 0.4 * tick.value }] }));

  return (
    <Animated.View
      style={[styles.pill, style]}
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      accessibilityLabel={state === 'idle' ? undefined : state === 'saving' ? editCopy.saving : editCopy.saved}
    >
      <Animated.View style={tickStyle}>
        <Check size={14} color={colors.textMuted} strokeWidth={3} />
      </Animated.View>
      <View>
        <SwapText style={styles.text}>{state === 'saving' ? editCopy.saving : editCopy.saved}</SwapText>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    height: 30,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
  },
  text: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textMuted,
  },
});
