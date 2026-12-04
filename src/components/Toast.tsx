// A small black pill that rises above the island, says one short thing, and
// slips away on its own.
//
//   const toast = useToast();
//   toast.show("we'll poke you when Jordan's up");
//   ...
//   <Toast toast={toast.current} bottom={islandClearance} />

import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOutDown } from 'react-native-reanimated';

import { colors, fonts, motion, radius, shadow, space } from '../theme';

type ToastMessage = { id: number; text: string };

const SHOW_FOR = 2200; // ms on screen

// Plain presets only: see the note in components/roommate/TomorrowCard.tsx.
const enter = FadeInDown.duration(motion.normal).easing(Easing.out(Easing.cubic));
const leave = FadeOutDown.duration(motion.fast);

export function useToast() {
  const [current, setCurrent] = useState<ToastMessage | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const nextId = useRef(0);

  useEffect(() => () => clearTimeout(timer.current), []); // tidy up if the screen closes

  const show = useCallback((text: string) => {
    clearTimeout(timer.current);
    // A new id each time, so tapping again swaps in a fresh toast.
    nextId.current += 1;
    setCurrent({ id: nextId.current, text });
    timer.current = setTimeout(() => setCurrent(null), SHOW_FOR);
  }, []);

  return { current, show };
}

export function Toast({ toast, bottom }: { toast: ToastMessage | null; bottom: number }) {
  return (
    // pointerEvents="none": the toast never blocks taps on what's underneath.
    <View pointerEvents="none" style={[styles.holder, { bottom }]}>
      {toast && (
        <Animated.View key={toast.id} entering={enter} exiting={leave} style={styles.slot}>
          <View style={styles.pill} accessibilityLiveRegion="polite" accessibilityRole="alert">
            <Text style={styles.text}>{toast.text}</Text>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  holder: {
    position: 'absolute',
    left: space.xl,
    right: space.xl,
  },
  // Each toast gets its own full-width slot so an old one leaving and a new one
  // arriving overlap instead of stacking.
  slot: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
  },
  pill: {
    paddingVertical: space.md,
    paddingHorizontal: space.lg + 4,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    ...shadow.floating,
  },
  text: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.onPrimary,
    textAlign: 'center',
  },
});
