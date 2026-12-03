// A sheet that slides up from the bottom over a dimmed background.
//
//   - Opens: glides up as soon as it appears.
//   - Swipe down: follows your finger. Let go far enough (or flick) to close,
//     otherwise it glides back up.
//   - Tap the dimmed strip at the top to close.
//
// The screen using it can also close it from code (e.g. the X button):
//
//   const sheet = useRef<SheetHandle>(null);
//   <Sheet ref={sheet} onClosed={() => router.back()}>…</Sheet>
//   sheet.current?.close();
//
// onClosed runs once the slide-out has finished, so the screen never just vanishes.

import { useEffect, useImperativeHandle, useRef } from 'react';
import type { ReactNode, Ref } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { WithTimingConfig } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { colors, motion, radius, space } from '../theme';

const CLOSE_DISTANCE = 120; // drag at least this far down to close…
const CLOSE_VELOCITY = 900; // …or flick down at least this fast (points per second)

const openEase = { duration: motion.slow, easing: Easing.out(Easing.cubic) };
const closeEase: WithTimingConfig = { duration: motion.normal, easing: Easing.in(Easing.cubic) };
// After a swipe the sheet is already moving, so keep going instead of starting slow.
const flickEase: WithTimingConfig = { duration: 180, easing: Easing.out(Easing.quad) };

export type SheetHandle = {
  // Slide out, then call onClosed. `then` runs right after onClosed.
  close: (then?: () => void) => void;
};

type Props = {
  ref?: Ref<SheetHandle>;
  onClosed: () => void;
  children: ReactNode;
};

export function Sheet({ ref, onClosed, children }: Props) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  // How far below its resting place the sheet is. Starts off-screen.
  const offset = useSharedValue(height);
  const closing = useRef(false);
  const afterClose = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    offset.set(withTiming(0, openEase));
  }, [offset]);

  const finish = () => {
    onClosed();
    afterClose.current?.();
  };

  const slideOut = (ease: WithTimingConfig) => {
    offset.set(
      withTiming(height, ease, (finished) => {
        // This runs on the animation thread; hop back to normal JavaScript.
        if (finished) scheduleOnRN(finish);
      }),
    );
  };

  const close = (then?: () => void, ease = closeEase) => {
    if (closing.current) return; // already on its way out
    closing.current = true;
    afterClose.current = then;
    slideOut(ease);
  };

  useImperativeHandle(ref, () => ({ close }));

  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetY: 10, // only a downward drag of 10px+ moves the sheet; taps still work
    failOffsetX: [-20, 20], // sideways drags aren't ours
    onUpdate: (e) => {
      if (closing.current) return;
      offset.set(Math.max(0, e.translationY)); // can't drag it above its resting place
    },
    onDeactivate: (e) => {
      if (closing.current) return;
      if (e.translationY > CLOSE_DISTANCE || e.velocityY > CLOSE_VELOCITY) {
        close(undefined, flickEase);
      } else {
        offset.set(withTiming(0, openEase)); // not far enough: glide back up
      }
    },
  });

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.value }],
  }));

  // The background darkens as the sheet comes up, and lightens as it's dragged away.
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(offset.value, [0, height], [1, 0]),
  }));

  return (
    <View style={styles.fill}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
        <Pressable
          style={styles.fill}
          onPress={() => close()}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
      </Animated.View>

      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.sheet, { marginTop: insets.top + space.md }, sheetStyle]}>
          <View style={styles.grabber} />
          {children}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  backdrop: {
    backgroundColor: 'rgba(17, 17, 20, 0.28)',
  },
  sheet: {
    flex: 1,
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.cardLg,
    borderTopRightRadius: radius.cardLg,
    boxShadow: '0px -8px 24px rgba(17, 17, 20, 0.10)',
  },
  // The little bar at the top that says "you can drag this".
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    marginTop: space.sm + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.hairline,
  },
});
