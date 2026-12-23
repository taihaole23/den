// A sheet that slides up from the bottom over a dimmed background. It's only as tall as
// what's inside (size="full" makes it reach the top whatever's inside).
//
//   - Opens: glides up as soon as it appears.
//   - Swipe down: follows your finger. Let go far enough (or flick) to close,
//     otherwise it glides back up.
//   - Tap the dimmed area above it to close.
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
import { IS_WEB, cssEase, webTransition } from '../lib/webMotion';
import { colors, motion, radius, space } from '../theme';

const CLOSE_DISTANCE = 120; // drag at least this far down to close…
const CLOSE_VELOCITY = 900; // …or flick down at least this fast (points per second)

const openEase = { duration: motion.slow, easing: Easing.out(Easing.cubic) };
const closeEase: WithTimingConfig = { duration: motion.normal, easing: Easing.in(Easing.cubic) };
// After a swipe the sheet is already moving, so keep going instead of starting slow.
const flickEase: WithTimingConfig = { duration: 180, easing: Easing.out(Easing.quad) };

// The same three moves, for the website: handed to the browser as CSS transitions so they stay
// smooth while the new screen is still being built (see lib/webMotion.ts). Same timings, same curves.
type WebMove = 'open' | 'close' | 'flick';
const WEB_MOVES: Record<WebMove, { duration: number; curve: (typeof cssEase)[keyof typeof cssEase] }> = {
  open: { duration: motion.slow, curve: cssEase.outCubic },
  close: { duration: motion.normal, curve: cssEase.inCubic },
  flick: { duration: 180, curve: cssEase.outQuad },
};
const webSheetMove = (move: WebMove) => webTransition(['transform'], WEB_MOVES[move].duration, WEB_MOVES[move].curve);
const webBackdropMove = (move: WebMove) => webTransition(['opacity'], WEB_MOVES[move].duration, WEB_MOVES[move].curve);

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

  // A fresh scroll area starts at its top, even if the one before it (another step of the same
  // sheet) was scrolled down when it left.
  const resetTop = info?.setScrollTop;
  const isNew = useRef(true);
  useEffect(() => {
    if (isNew.current) resetTop?.(0);
    isNew.current = false;
  }, [resetTop]);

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
  // 'fit' (default): only as tall as what's inside, sitting on the bottom edge. If that's taller
  // than the screen, it stops just below the top and the inside shrinks (so use a SheetScrollView).
  // 'full': always reaches up to just below the top, for content that changes height (search results).
  size?: 'fit' | 'full';
};

const SHEET_MAX_WIDTH = 560; // desktop board only

export function Sheet({ ref, onClosed, children, size = 'fit' }: Props) {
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

  // Web only: which CSS move is switched on (null while a finger is dragging the sheet, so it
  // follows the finger exactly), and where to send the sheet once that move is in place.
  // The target is set in an effect, after the screen has updated: the browser has to know
  // about the transition BEFORE the position changes, or it just jumps.
  const [web, setWeb] = useState<{ move: WebMove | null; to?: number }>({ move: 'open' });
  const webDone = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (IS_WEB) {
      // Let the browser draw the sheet below the screen once, so it has a "before" to glide from.
      const id = requestAnimationFrame(() => setWeb({ move: 'open', to: 0 }));
      return () => cancelAnimationFrame(id);
    }
    offset.set(withTiming(0, openEase));
  }, [offset]);

  useEffect(() => {
    if (web.to !== undefined) offset.set(web.to);
  }, [web, offset]);

  useEffect(() => () => clearTimeout(webDone.current), []);

  const finish = () => {
    onClosed();
    afterClose.current?.();
  };

  const slideOut = (ease: WithTimingConfig, move: WebMove) => {
    if (IS_WEB) {
      setWeb({ move, to: height });
      webDone.current = setTimeout(finish, WEB_MOVES[move].duration);
      return;
    }
    offset.set(
      withTiming(height, ease, (finished) => {
        // This runs on the animation thread; hop back to normal JavaScript.
        if (finished) scheduleOnRN(finish);
      }),
    );
  };

  const close = (then?: () => void, ease = closeEase, move: WebMove = 'close') => {
    if (closing.current) return; // already on its way out
    closing.current = true;
    afterClose.current = then;
    slideOut(ease, move);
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
      if (IS_WEB && draggingSheet.current && !closing.current) setWeb({ move: null }); // follow the finger, no easing
    },
    onUpdate: (e) => {
      if (closing.current || !draggingSheet.current) return;
      offset.set(Math.max(0, e.translationY)); // can't drag it above its resting place
    },
    onDeactivate: (e) => {
      if (closing.current || !draggingSheet.current) return;
      draggingSheet.current = false;
      if (e.translationY > CLOSE_DISTANCE || e.velocityY > CLOSE_VELOCITY) {
        close(undefined, flickEase, 'flick');
      } else if (IS_WEB) {
        setWeb({ move: 'open', to: 0 }); // not far enough: glide back up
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
      <View style={[styles.fill, styles.bottom]}>
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle, web.move && webBackdropMove(web.move)]}
        >
          <Pressable
            style={styles.fill}
            onPress={() => close()}
            accessibilityRole="button"
            accessibilityLabel="Close"
          />
        </Animated.View>

        <GestureDetector gesture={pan}>
          <Animated.View
            style={[
              styles.sheet,
              size === 'full' && styles.fill,
              { marginTop: insets.top + space.md },
              isBoard && styles.sheetBoard,
              sheetStyle,
              web.move && webSheetMove(web.move),
            ]}
          >
            {/* collapsable={false}: Android keeps this view, so there's something to measure against. */}
            <View ref={body} style={size === 'full' ? styles.fill : styles.shrink} collapsable={false}>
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
  // Take what the content needs, and give some back if the screen is too short.
  shrink: {
    flexShrink: 1,
  },
  bottom: {
    justifyContent: 'flex-end',
  },
  backdrop: {
    backgroundColor: 'rgba(17, 17, 20, 0.28)',
  },
  sheet: {
    flexShrink: 1,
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
