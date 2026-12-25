// A settings row you have to press and HOLD (~3 s) to confirm. Used for "Leave suite",
// "Remove" (roommate page) and "Delete account" (profile page: `danger` + `hint`).
//
//   press down   → the warning shows, a fill sweeps across the row (getting redder and
//                  darker as it goes), haptic ticks start slow and speed up, and the row
//                  shakes harder the fuller it gets
//   keep holding → full: a strong success buzz, then it does the thing ("Leaving…")
//   let go early → the fill eases back, one soft haptic, nothing happens
//   it failed    → the fill eases back, error buzz, and the problem shows in red
//
// Screen readers: holding is awkward with TalkBack / VoiceOver, so when one is on, this
// row becomes a tap-twice ConfirmRow instead (same warning, same action). Phones only:
// on web, react-native-web always answers "yes, a screen reader is on", so we can't ask.
//
// (No haptics on web: you'll only feel the ticks on a phone.)

import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from '../lib/haptics';
import type { LucideIcon } from 'lucide-react-native';

import { colors, fonts, radius, shadow, space, statusColors, touchTarget } from '../theme';
import { ConfirmRow } from './ConfirmRow';
import { SwapText } from './SwapText';

const HOLD_MS = 3000; // how long to hold
const HOLD_STARTS_MS = 150; // finger down this long before anything happens, so scrolling past does nothing
const TICK_SLOW = 320; // ms between haptic ticks at the start…
const TICK_FAST = 60; // …and right before it fills
const MAX_SHAKE = 3; // px the row shakes side to side when nearly full
const LET_GO_MS = 250; // fill easing back after letting go
const PRESS_SCALE = 0.98; // a big row only needs to shrink a touch

// The fill deepens as it fills: pale pink → coral → strong red.
const FILL_STOPS = [0, 0.5, 1];
const FILL_COLORS = [statusColors.hang.tagBg, '#FFB4A2', '#EE6A52'];
// The words darken with it, so they stay readable on the deepest red (about 5:1 contrast).
const TEXT_COLORS = [statusColors.hang.tagText, '#4A0F06'];

type Props = {
  icon?: LucideIcon; // left out = no round icon (Settings' rows, like the design)
  title: string; // "Hold to leave"
  busyTitle: string; // "Leaving…"
  subtitle: string; // shown when calm
  warning: () => string; // shown while holding; worked out the moment you press
  onConfirm: () => Promise<string | void>; // a string = it failed, and that's what to show
  screenReaderConfirmTitle: string; // the tap-twice version's "Tap again to leave"
  screenReaderTitle: string; // the tap-twice version's calm title, e.g. "Leave suite"
  danger?: boolean; // red title even when calm (Delete account)
  hint?: string; // small muted words on the right while calm, e.g. "hold to confirm"
  resetWhenDone?: boolean; // worked → back to calm (for actions that keep you on the page, like Reset calendar)
};

type Phase = 'calm' | 'holding' | 'busy';

export function HoldToConfirmRow(props: Props) {
  const screenReader = useScreenReader();
  if (screenReader) {
    return (
      <ConfirmRow
        icon={props.icon}
        title={props.screenReaderTitle}
        confirmTitle={props.screenReaderConfirmTitle}
        busyTitle={props.busyTitle}
        subtitle={props.subtitle}
        warning={props.warning}
        onConfirm={props.onConfirm}
        resetWhenDone={props.resetWhenDone}
      />
    );
  }
  return <HoldRow {...props} />;
}

function HoldRow({ icon: Icon, title, busyTitle, subtitle, warning, onConfirm, danger, hint, resetWhenDone }: Props) {
  const [phase, setPhase] = useState<Phase>('calm');
  const [warningLine, setWarningLine] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [rowWidth, setRowWidth] = useState(0);

  const progress = useSharedValue(0); // 0 = empty, 1 = full
  const wobble = useSharedValue(0); // swings -1 ↔ 1 while holding; multiplied by how full it is
  const pressed = useSharedValue(1); // the row's scale

  const holding = useRef(false); // true from press until let go / full
  const tickTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(tickTimer.current), []);

  // One haptic tick, then the next one a little sooner (320 ms apart → 60 ms apart).
  const tick = () => {
    if (!holding.current) return;
    const p = progress.get(); // how full the fill is right now
    const style = p < 0.6 ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium;
    Haptics.impactAsync(style).catch(() => {});
    tickTimer.current = setTimeout(tick, TICK_SLOW - (TICK_SLOW - TICK_FAST) * p);
  };

  const stopHoldEffects = () => {
    holding.current = false;
    clearTimeout(tickTimer.current);
    cancelAnimation(wobble);
    wobble.set(withTiming(0, { duration: 100 }));
    pressed.set(withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) }));
  };

  const emptyFill = () => {
    cancelAnimation(progress);
    progress.set(withTiming(0, { duration: LET_GO_MS, easing: Easing.out(Easing.cubic) }));
  };

  // Held all the way: do it.
  const complete = async () => {
    if (!holding.current) return; // let go at the very last moment
    stopHoldEffects();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    setPhase('busy');

    const failed = await onConfirm();
    if (failed) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setProblem(failed);
      setPhase('calm');
      emptyFill();
    } else if (resetWhenDone) {
      setPhase('calm');
      emptyFill();
    }
    // Otherwise it worked and the screen goes away by itself (the tabs redirect).
  };

  const pressIn = () => {
    if (phase === 'busy') return;
    holding.current = true;
    setProblem(null);
    setWarningLine(warning());
    setPhase('holding');

    pressed.set(withTiming(PRESS_SCALE, { duration: 150, easing: Easing.out(Easing.quad) }));
    cancelAnimation(progress);
    progress.set(0);
    progress.set(
      withTiming(1, { duration: HOLD_MS, easing: Easing.linear }, (finished) => {
        if (finished) scheduleOnRN(complete);
      })
    );
    // A quick side-to-side swing, forever, until let go. How far it swings grows with the fill.
    wobble.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: 35, easing: Easing.linear }),
          withTiming(-1, { duration: 70, easing: Easing.linear }),
          withTiming(0, { duration: 35, easing: Easing.linear })
        ),
        -1
      )
    );
    tick();
  };

  const pressOut = () => {
    if (!holding.current) return; // already full (or never started)
    stopHoldEffects();
    emptyFill();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => {});
    setPhase('calm');
  };

  const rowStyle = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      // p * p: barely moves at first, shakes properly near the end
      transform: [{ translateX: wobble.value * MAX_SHAKE * p * p }, { scale: pressed.value }],
    };
  });
  const fillStyle = useAnimatedStyle(() => ({
    width: progress.value * rowWidth,
    backgroundColor: interpolateColor(progress.value, FILL_STOPS, FILL_COLORS),
  }));
  const textStyle = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], TEXT_COLORS),
  }));

  const red = phase !== 'calm';
  const shownTitle = phase === 'busy' ? busyTitle : title;
  const shownSubtitle = red ? warningLine : (problem ?? subtitle);

  return (
    <Pressable
      unstable_pressDelay={HOLD_STARTS_MS} // a scroll that starts here cancels the press before this
      onPressIn={pressIn}
      onPressOut={pressOut}
      accessibilityRole="button"
      accessibilityLabel={shownTitle}
      accessibilityHint={shownSubtitle}
    >
      {/* Outer: shadow, shake and press scale. Inner: clips the fill to the rounded corners. */}
      <Animated.View style={[styles.row, rowStyle]}>
        <View style={styles.clip} onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}>
          <Animated.View pointerEvents="none" style={[styles.fill, fillStyle]} />
          <View style={[styles.content, !Icon && styles.contentNoIcon]}>
            {Icon && (
              <View style={[styles.icon, red && styles.iconWarn]}>
                <Icon size={20} color={red ? statusColors.hang.tagText : colors.text} strokeWidth={2.2} />
              </View>
            )}
            <View style={styles.text}>
              <SwapText style={[styles.title, danger && styles.titleWarn, red && textStyle]}>{shownTitle}</SwapText>
              <SwapText
                style={[styles.subtitle, red && textStyle, problem !== null && !red && styles.titleWarn]}
                numberOfLines={2}
              >
                {shownSubtitle}
              </SwapText>
            </View>
            {hint && !red && <Text style={styles.hint}>{hint}</Text>}
          </View>
        </View>
      </Animated.View>
    </Pressable>
  );
}

// Is TalkBack / VoiceOver on? (Phones only; see the top of this file.)
function useScreenReader() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    AccessibilityInfo.isScreenReaderEnabled().then(setOn).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => sub.remove();
  }, []);
  return on;
}

const styles = StyleSheet.create({
  row: {
    borderRadius: radius.card,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  clip: {
    borderRadius: radius.card,
    overflow: 'hidden',
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
  },
  contentNoIcon: {
    paddingHorizontal: 20, // lines up with Settings' other rows
  },
  icon: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWarn: {
    backgroundColor: colors.card, // stays visible on top of the pink fill
  },
  text: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  titleWarn: {
    color: statusColors.hang.tagText,
  },
  subtitle: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textMuted,
  },
  hint: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textMuted,
  },
});
