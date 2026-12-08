// A scroll view with our own playful pull-to-refresh.
//
// React Native's built-in RefreshControl shows a plain spinner on phones and
// does nothing at all on web, so we build our own with Gesture Handler:
//
//   pull down at the top  →  "pull to check in…"     (dots grow as you pull)
//   pull far enough       →  "let go to check ✨"    (light haptic tick)
//   let go                →  "checking who's around…" (dots bob in a wave)
//   done                  →  "all caught up."         (then everything glides back)
//
// If the refresh didn't work, onRefresh can hand back its own line to show instead
// of "all caught up." (e.g. "couldn't check. try again?"), with a warning buzz.
//
// On a computer, click and drag down to pull. The mouse wheel only scrolls.

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';
import * as Haptics from '../lib/haptics';

import { colors, fonts, motion, radius, shadow, space, statusColors } from '../theme';

const THRESHOLD = 70; // how far (after stretch) you must pull to refresh
const HOLD = 64; // content stays pushed down this much while refreshing
const MAX_PULL = 130; // can't pull further than this
const STRETCH = 0.5; // content moves half as far as your finger: feels stretchy

// Shown while refreshing. One is picked at random each time.
const REFRESH_LINES = ["checking who's around…", 'knocking on doors…', 'peeking down the hall…'];
const DONE_LINE = 'all caught up.';

type Phase = 'idle' | 'pulling' | 'armed' | 'refreshing' | 'done';

const ease = { duration: motion.slow, easing: Easing.out(Easing.cubic) };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Props = {
  onRefresh: () => Promise<string | void>; // a string = it failed; shown instead of "all caught up."
  topInset: number; // where the message pill sits (below the phone's status bar)
  contentStyle?: StyleProp<ViewStyle>; // padding, gap etc. for the content
  children: ReactNode;
};

export function PullToRefresh({ onRefresh, topInset, contentStyle, children }: Props) {
  const pull = useSharedValue(0); // how far the content is pushed down right now
  const [phase, setPhase] = useState<Phase>('idle');
  const [line, setLine] = useState(REFRESH_LINES[0]);
  const [doneLine, setDoneLine] = useState(DONE_LINE);

  // Refs hold values the gesture needs instantly, without waiting for a re-render.
  const phaseRef = useRef<Phase>('idle');
  const scrollY = useRef(0);
  const pullingFromTop = useRef(false);

  const updatePhase = (next: Phase) => {
    if (phaseRef.current === next) return; // avoid re-rendering on every finger move
    phaseRef.current = next;
    setPhase(next);
  };

  // Keep the pill's current words ("all caught up.", "let go to check…") while it fades
  // out, and only switch to 'idle' once it's gone. Switching straight away made the
  // fading pill flash "pull to check in…".
  const glideBack = () => {
    pull.set(withTiming(0, ease));
    setTimeout(() => updatePhase('idle'), ease.duration);
  };

  const refresh = async () => {
    updatePhase('refreshing');
    setLine(REFRESH_LINES[Math.floor(Math.random() * REFRESH_LINES.length)]);
    pull.set(withTiming(HOLD, ease));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    let problem: string | void = undefined;
    try {
      problem = await onRefresh();
    } finally {
      setDoneLine(problem || DONE_LINE);
      updatePhase('done');
      Haptics.notificationAsync(
        problem ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success
      ).catch(() => {});
      await wait(700); // let "all caught up." be read
      glideBack();
    }
  };

  const pan = usePanGesture({
    runOnJS: true, // run these callbacks as normal JavaScript so they can update state
    activeOffsetY: 10, // start after a 10px drag downwards…
    failOffsetY: -10, // …and give up straight away on an upward drag (that's scrolling)
    onActivate: () => {
      // Only a drag that starts with the list at the very top is a pull.
      pullingFromTop.current = scrollY.current <= 0 && phaseRef.current === 'idle';
    },
    onUpdate: (e) => {
      if (!pullingFromTop.current) return;
      const distance = Math.min(MAX_PULL, Math.max(0, e.translationY * STRETCH));
      pull.set(distance);

      const next = distance >= THRESHOLD ? 'armed' : 'pulling';
      if (next === 'armed' && phaseRef.current !== 'armed') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
      updatePhase(next);
    },
    onDeactivate: (e) => {
      if (!pullingFromTop.current) return;
      pullingFromTop.current = false;
      if (!e.canceled && phaseRef.current === 'armed') refresh();
      else glideBack();
    },
  });

  const contentMove = useAnimatedStyle(() => ({
    transform: [{ translateY: pull.value }],
  }));

  return (
    <GestureDetector gesture={pan}>
      <View style={styles.fill}>
        <ScrollView
          simultaneousWith={pan} // scrolling and pulling can both listen to the same finger
          style={styles.fill}
          onScroll={(e) => {
            scrollY.current = e.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          bounces={false} // iOS: our pull replaces the built-in rubber band
          overScrollMode="never" // Android: no glow, our pull replaces it
          showsVerticalScrollIndicator={false}
        >
          <RefreshMessage pull={pull} phase={phase} line={phase === 'done' ? doneLine : line} top={topInset} />
          <Animated.View style={[contentStyle, contentMove]}>{children}</Animated.View>
        </ScrollView>
      </View>
    </GestureDetector>
  );
}

// ─── The little pill that appears above the content ─────────────────────────
type MessageProps = {
  pull: SharedValue<number>;
  phase: Phase;
  line: string;
  top: number;
};

function RefreshMessage({ pull, phase, line, top }: MessageProps) {
  const text =
    phase === 'refreshing'
      ? line // the "checking…" line
      : phase === 'done'
        ? line
        : phase === 'armed'
          ? 'let go to check...'
          : 'pull to check in…';

  const style = useAnimatedStyle(() => ({
    opacity: interpolate(pull.value, [12, 48], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(pull.value, [0, HOLD], [-14, 0], Extrapolation.CLAMP) }],
  }));

  return (
    <Animated.View pointerEvents="none" style={[styles.messageHolder, { top: top + space.sm }, style]}>
      <View style={styles.message}>
        <View style={styles.dots}>
          {DOT_COLORS.map((color, i) => (
            <BobbingDot key={color} color={color} index={i} pull={pull} bobbing={phase === 'refreshing'} />
          ))}
        </View>
        <Text style={styles.messageText}>{text}</Text>
      </View>
    </Animated.View>
  );
}

// Home green, sleeping lavender, studying amber: a little suite of dots.
const DOT_COLORS = [statusColors.home.dot, statusColors.sleeping.dot, statusColors.studying.dot];

type DotProps = {
  color: string;
  index: number;
  pull: SharedValue<number>;
  bobbing: boolean;
};

function BobbingDot({ color, index, pull, bobbing }: DotProps) {
  const reduceMotion = useReducedMotion();
  const bob = useSharedValue(0);

  useEffect(() => {
    if (!bobbing || reduceMotion) {
      cancelAnimation(bob);
      bob.set(withTiming(0, { duration: motion.fast }));
      return;
    }
    // Up, down, repeat. Each dot starts a little later than the one before: a wave.
    bob.set(
      withDelay(
        index * 120,
        withRepeat(
          withSequence(
            withTiming(-5, { duration: 260, easing: Easing.out(Easing.quad) }),
            withTiming(0, { duration: 260, easing: Easing.in(Easing.quad) }),
          ),
          -1,
        ),
      ),
    );
  }, [bobbing, reduceMotion, index, bob]);

  const style = useAnimatedStyle(() => {
    // While pulling, the dots grow one after another as the pull gets longer.
    const start = 8 + index * 12;
    return {
      transform: [
        { translateY: bob.value },
        { scale: interpolate(pull.value, [start, start + 28], [0.3, 1], Extrapolation.CLAMP) },
      ],
    };
  });

  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  messageHolder: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  message: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    height: 40,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
  messageText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textMuted,
  },
});
