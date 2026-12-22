// A small black pill that rises above the island, says one short thing, and
// slips away on its own.
//
//   const toast = useToast();
//   toast.show("we'll poke you when Jordan's up");
//   toast.show('Milk is off the list.', { action: { label: 'Undo', onPress: putItBack } });
//   ...
//   <Toast toast={toast.current} bottom={islandClearance} />

import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOutDown } from 'react-native-reanimated';
import * as Haptics from '../lib/haptics';

import { colors, fonts, motion, radius, shadow, space } from '../theme';

type ToastAction = { label: string; onPress: () => void };
type ToastMessage = { id: number; text: string; action?: ToastAction };

const SHOW_FOR = 2200; // ms on screen
const SHOW_LONGER_FOR = 4000; // when there's a button (time to reach it) or two sentences to read

// Plain presets only: see the note in components/roommate/TomorrowCard.tsx.
const enter = FadeInDown.duration(motion.normal).easing(Easing.out(Easing.cubic));
const leave = FadeOutDown.duration(motion.fast);

export function useToast() {
  const [current, setCurrent] = useState<ToastMessage | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const nextId = useRef(0);

  useEffect(() => () => clearTimeout(timer.current), []); // tidy up if the screen closes

  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setCurrent(null);
  }, []);

  const show = useCallback((text: string, options?: { action?: ToastAction; long?: boolean }) => {
    clearTimeout(timer.current);
    const action = options?.action;
    // A new id each time, so tapping again swaps in a fresh toast.
    nextId.current += 1;
    setCurrent({ id: nextId.current, text, action });
    timer.current = setTimeout(() => setCurrent(null), action || options?.long ? SHOW_LONGER_FOR : SHOW_FOR);
  }, []);

  return { current, show, hide };
}

type ToastProps = {
  toast: ToastMessage | null;
  bottom: number;
  onDismiss?: () => void; // called after the action button is tapped (pass toast.hide)
};

export function Toast({ toast, bottom, onDismiss }: ToastProps) {
  return (
    // "box-none": the empty space around the pill never blocks taps on what's
    // underneath. The pill itself only catches taps when it has a button.
    <View pointerEvents="box-none" style={[styles.holder, { bottom }]}>
      {toast && (
        <Animated.View key={toast.id} entering={enter} exiting={leave} pointerEvents="box-none" style={styles.slot}>
          <View
            pointerEvents={toast.action ? 'auto' : 'none'}
            style={[styles.pill, toast.action && styles.pillWithAction]}
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
          >
            {/* With a button, long text trims to one line so the button always fits */}
            <Text style={[styles.text, toast.action && styles.textWithAction]} numberOfLines={toast.action ? 1 : undefined}>
              {toast.text}
            </Text>
            {toast.action && <ActionButton action={toast.action} onDone={onDismiss} />}
          </View>
        </Animated.View>
      )}
    </View>
  );
}

// "Undo" etc. A white label in a slightly lighter pill, with a 44px tap area.
function ActionButton({ action, onDone }: { action: ToastAction; onDone?: () => void }) {
  return (
    <Pressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        action.onPress();
        onDone?.();
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={action.label}
      style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
    >
      <Text style={styles.actionText}>{action.label}</Text>
    </Pressable>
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
  pillWithAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.xs + 2,
    paddingRight: space.xs + 2,
  },
  text: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.onPrimary,
    textAlign: 'center',
  },
  textWithAction: {
    flexShrink: 1,
    textAlign: 'left',
  },
  action: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  actionPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  actionText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.onPrimary,
  },
});
