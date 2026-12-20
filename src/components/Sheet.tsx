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
//
// Content taller than the screen goes in a <SheetScrollView>. Swiping down then
// scrolls the content back up first; it only drags the sheet once you're at the top.
// Anything with its own drag inside (like the status wheel) can grab
// `useSheetGesture()` and `block` it, so the sheet waits for it.

import { createContext, useContext, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { ComponentProps, ComponentRef, ReactNode, Ref, RefObject } from 'react';
import { Platform, Pressable, ScrollView as WebScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { ViewStyle } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { WithTimingConfig } from 'react-native-reanimated';
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';
import type { PanGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useIsBoard } from '../lib/useIsBoard';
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

// Shared with things inside the sheet: its drag gesture, and ways to tell it how far the
// SheetScrollView is scrolled (0 = at the top) and where it starts (its top edge in the sheet).
type SheetGestureInfo = {
  pan: PanGesture;
  setScrollTop: (y: number) => void;
  setScrollEdge: (y: number) => void;
  body: RefObject<HostView | null>; // the sheet's inside, to measure the scroll area against
};
type HostView = ComponentRef<typeof View>; // an on-screen view itself (what a View's ref holds)

// Anything that can say where it sits inside another view (every on-screen view can).
type Measurable = {
  measureLayout: (relativeTo: HostView, onSuccess: (x: number, y: number) => void, onFail?: () => void) => void;
};
const SheetGestureContext = createContext<SheetGestureInfo | null>(null);

export const useSheetGesture = () => useContext(SheetGestureContext)?.pan;

// A scroll area for inside a Sheet. It and the sheet's drag listen together. A drag that
// starts ON it only moves the sheet when it's scrolled to the very top (otherwise it scrolls).
// A drag that starts ABOVE it (grabber, title…) always moves the sheet.
// Its top edge is measured against the sheet itself (measureLayout), not against its parent:
// on phones the gesture library wraps its scroll view in an invisible box of its own, so
// "my y inside my parent" there is always 0. (That was the bug where only a scrolled-to-the-top
// grid could be dragged.)
//
// Web, with a finger: the browser grabs any drag that starts on a scroll area for its own
// scrolling, and the sheet never hears about it. So while this is at the very top, we tell
// the browser (CSS touch-action) it may only scroll it one way, the finger moving UP
// ('pan-down' = scrolling towards the content below). A finger pulling DOWN is then left
// for the sheet. Once scrolled, the browser gets both ways back. (Phones don't need this.)
export function SheetScrollView(props: ComponentProps<typeof ScrollView>) {
  const info = useContext(SheetGestureContext);
  const [atTop, setAtTop] = useState(true);

  // Our own handle on the scroll view, passed along to whoever else wants one (FlatList does).
  const scroller = useRef<unknown>(null);
  const { ref: outerRef } = props as { ref?: Ref<unknown> };
  const setRef = (instance: unknown) => {
    scroller.current = instance;
    if (typeof outerRef === 'function') outerRef(instance);
    else if (outerRef) (outerRef as { current: unknown }).current = instance;
  };

  // Where its top edge is inside the sheet. (A ScrollView hands out its real on-screen view
  // through getNativeScrollRef; on the web the handle is already that view.)
  const measureEdge = () => {
    const handle = scroller.current as { getNativeScrollRef?: () => unknown } | null;
    const view = (handle?.getNativeScrollRef?.() ?? handle) as Measurable | null;
    const body = info?.body.current;
    if (!view?.measureLayout || !body) return;
    view.measureLayout(body, (_x, y) => info?.setScrollEdge(y), () => {});
  };

  const Scroller = Platform.OS === 'web' ? WebScrollView : ScrollView;
  return (
    <Scroller
      {...props}
      ref={setRef}
      style={[props.style, Platform.OS === 'web' && ({ touchAction: atTop ? 'pan-down' : 'pan-y' } as ViewStyle)]}
      simultaneousWith={info?.pan}
      bounces={false} // iOS: no rubber-band at the top, so pulling down moves the sheet instead
      overScrollMode="never"
      scrollEventThrottle={16}
      onLayout={(e) => {
        measureEdge();
        props.onLayout?.(e);
      }}
      onScroll={(e) => {
        const y = e.nativeEvent.contentOffset.y;
        info?.setScrollTop(y);
        if (y <= 1 !== atTop) setAtTop(y <= 1);
        props.onScroll?.(e);
      }}
    />
  );
}

type Props = {
  ref?: Ref<SheetHandle>;
  onClosed: () => void;
  children: ReactNode;
};

const SHEET_MAX_WIDTH = 560; // desktop board only

export function Sheet({ ref, onClosed, children }: Props) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isBoard = useIsBoard(); // wide browser window: a centred sheet, not one stretched edge to edge

  // How far below its resting place the sheet is. Starts off-screen.
  const offset = useSharedValue(height);
  const closing = useRef(false);
  const afterClose = useRef<(() => void) | undefined>(undefined);
  // How far the SheetScrollView (if any) is scrolled, where its top edge is in the sheet,
  // where this drag started, and whether this drag moves the sheet (decided as it starts:
  // yes if it started above the scroll area, or on it while it's scrolled to the top).
  const scrollTop = useRef(0);
  const scrollEdge = useRef(Infinity); // no scroll area: every drag moves the sheet
  const draggingSheet = useRef(false);
  const body = useRef<HostView>(null);
  const setScrollTop = (y: number) => {
    scrollTop.current = y;
  };
  const setScrollEdge = (y: number) => {
    scrollEdge.current = y;
  };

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
    onActivate: (e) => {
      // Where the finger went down, measured from the sheet's top: where it is now, minus how far it's come.
      const startY = e.y - e.translationY;
      draggingSheet.current = startY < scrollEdge.current || scrollTop.current <= 1;
    },
    onUpdate: (e) => {
      if (closing.current || !draggingSheet.current) return;
      offset.set(Math.max(0, e.translationY)); // can't drag it above its resting place
    },
    onDeactivate: (e) => {
      if (closing.current || !draggingSheet.current) return;
      draggingSheet.current = false;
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
    <SheetGestureContext.Provider value={{ pan, setScrollTop, setScrollEdge, body }}>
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
          <Animated.View
            style={[styles.sheet, { marginTop: insets.top + space.md }, isBoard && styles.sheetBoard, sheetStyle]}
          >
            {/* collapsable={false}: Android keeps this view, so there's something to measure against. */}
            <View ref={body} style={styles.fill} collapsable={false}>
              <View style={styles.grabber} />
              {children}
            </View>
          </Animated.View>
        </GestureDetector>
      </View>
    </SheetGestureContext.Provider>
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
  sheetBoard: {
    width: '100%',
    maxWidth: SHEET_MAX_WIDTH,
    alignSelf: 'center',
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
