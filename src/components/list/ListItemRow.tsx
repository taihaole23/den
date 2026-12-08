// One item on the shared list.
//
//   Need:    ( ○ )  Dish soap                    ( Sam )     ← white card
//   Got it:  ( ✓ )  D̶i̶s̶h̶ ̶s̶o̶a̶p̶                       Sam       ← no card, faded
//
// Tap to check it off:
//   circle squishes, fills black and pops → the check draws itself left to
//   right → a line slides through the name → the card fades away → then we
//   tell the list, which glides the row down into "Got it".
// Tap again to uncheck: everything eases back quietly (no pop) and it moves up.
//
// Swipe left to delete: a peach strip with a bin shows underneath. Past the
// line (or with a quick flick) the row slides off and is deleted.
//
// Roommates' changes (live updates, src/state/ShoppingList.tsx):
//   checkingFromAfar → someone else checked it off: the same check-off plays (no buzz:
//                      it wasn't my finger), then the list moves it down CHECK_HOLD later
//   highlight        → it just arrived from someone else: the card starts tinted in the
//                      colour of whoever added it, then softly fades to white
//
// Tap and swipe both use Gesture Handler, so they can share the finger:
// whichever one recognises its gesture first wins.

import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import * as Haptics from '../../lib/haptics';
import { Check, Trash2 } from 'lucide-react-native';

import type { ListItem } from '../../lib/list';
import { avatarColors, colors, fonts, motion, radius, shadow, space, statusColors } from '../../theme';
import type { AvatarColorKey } from '../../theme';

const CIRCLE = 26;
const TICK = 16; // size of the check icon inside the circle
export const CHECK_HOLD = 450; // ms the checked row stays put (so you see it) before it moves down
const GLOW_WAIT = 350; // ms a new arrival stays fully tinted (while it drops in)
const GLOW_FADE = 1100; // ms for the tint to fade to white
const DELETE_AT = 90; // px: swipe further than this and letting go deletes
const FLICK = -800; // px/s: a fast leftward flick deletes even if it's short

const ease = (duration: number) => ({ duration, easing: Easing.out(Easing.cubic) });

// Haptics aren't available everywhere (e.g. web), so failures are ignored.
const tick = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
};

type Props = {
  item: ListItem;
  person: { name: string; color: AvatarColorKey }; // who added it
  onToggle: (id: string, done: boolean) => void;
  onDelete: (id: string) => void;
  checkingFromAfar?: boolean;
  highlight?: boolean;
};

export function ListItemRow({ item, person, onToggle, onDelete, checkingFromAfar = false, highlight = false }: Props) {
  const tag = avatarColors[person.color];

  // ─── Checked or not ───
  // `checking` covers the moment between the tap and the move down: the row
  // already looks checked, but the list hasn't moved it yet.
  const [checking, setChecking] = useState(false);
  const checked = item.done || checking || checkingFromAfar;
  const holdTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // If the row disappears mid-check (e.g. you switch tabs), finish the job.
  const pendingToggle = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      clearTimeout(holdTimer.current);
      pendingToggle.current?.();
    },
    [],
  );

  const handleTap = () => {
    if (checking) return; // already on its way down
    tick();
    if (item.done) {
      onToggle(item.id, false); // uncheck: move straight back up
      return;
    }
    setChecking(true);
    const commit = () => {
      pendingToggle.current = null;
      setChecking(false);
      onToggle(item.id, true);
    };
    pendingToggle.current = commit;
    holdTimer.current = setTimeout(commit, CHECK_HOLD);
  };

  // ─── The check-off animation ───
  // Each part has its own 0 → 1 value so they can start one after another.
  const start = checked ? 1 : 0;
  const fill = useSharedValue(start); // circle: empty → black
  const draw = useSharedValue(start); // the check drawing itself
  const strike = useSharedValue(start); // line through the name
  const fade = useSharedValue(start); // card fading away, text going grey
  const pop = useSharedValue(1); // circle size

  const wasChecked = useRef(checked);
  useEffect(() => {
    if (wasChecked.current === checked) return; // only animate real changes
    wasChecked.current = checked;

    if (checked) {
      fill.set(withTiming(1, ease(140)));
      // Squish, pop, settle: the same bounce as the tab bar icons, no wobble.
      pop.set(
        withSequence(
          withTiming(0.8, { duration: 70, easing: Easing.out(Easing.quad) }),
          withTiming(1.15, { duration: 110, easing: Easing.out(Easing.quad) }),
          withTiming(1, { duration: 130, easing: Easing.inOut(Easing.quad) }),
        ),
      );
      draw.set(withDelay(90, withTiming(1, ease(200))));
      strike.set(withDelay(160, withTiming(1, ease(220))));
      fade.set(withDelay(200, withTiming(1, ease(250))));
    } else {
      // Going away: everything eases out together, quietly.
      const back = ease(motion.normal);
      fill.set(withTiming(0, back));
      draw.set(withTiming(0, back));
      strike.set(withTiming(0, back));
      fade.set(withTiming(0, back));
    }
  }, [checked, fill, draw, strike, fade, pop]);

  const circleStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(fill.value, [0, 1], ['rgba(17, 17, 20, 0)', colors.primary]),
    borderColor: interpolateColor(fill.value, [0, 1], [colors.hairline, colors.primary]),
    transform: [{ scale: pop.value }],
  }));
  // A window that widens from the left, uncovering the check bit by bit.
  const drawStyle = useAnimatedStyle(() => ({ width: draw.value * TICK }));
  const strikeStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: strike.value }] }));

  // ─── Just arrived from a roommate: a soft tint that fades away ───
  const glow = useSharedValue(highlight ? 1 : 0);
  useEffect(() => {
    if (!highlight) return;
    glow.set(withSequence(withTiming(1, { duration: 0 }), withDelay(GLOW_WAIT, withTiming(0, ease(GLOW_FADE)))));
  }, [highlight, glow]);
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value }));
  const cardStyle = useAnimatedStyle(() => ({ opacity: 1 - fade.value }));
  const nameStyle = useAnimatedStyle(() => ({
    color: interpolateColor(fade.value, [0, 1], [colors.text, colors.textMuted]),
  }));
  const tagBgStyle = useAnimatedStyle(() => ({ opacity: 1 - fade.value }));
  const tagTextStyle = useAnimatedStyle(() => ({
    color: interpolateColor(fade.value, [0, 1], [tag.text, colors.textMuted]),
  }));

  // ─── Swipe to delete ───
  const swipe = useSharedValue(0); // how far the row is pushed left (≤ 0)
  const width = useSharedValue(0); // row width, so a delete can slide it fully off
  const armed = useSharedValue(false); // past the delete line?
  const press = useSharedValue(1); // shrinks a little while held

  const onLayout = (e: LayoutChangeEvent) => width.set(e.nativeEvent.layout.width);

  const pan = usePanGesture({
    activeOffsetX: -12, // start after a 12px drag to the left…
    failOffsetY: [-10, 10], // …but a vertical drag is scrolling, not swiping
    onUpdate: (e) => {
      swipe.set(Math.min(0, e.translationX));
      const nowArmed = -swipe.value > DELETE_AT;
      if (nowArmed !== armed.value) {
        armed.set(nowArmed);
        if (nowArmed) scheduleOnRN(tick); // a little "you can let go now"
      }
    },
    onDeactivate: (e) => {
      const remove = !e.canceled && (armed.value || e.velocityX < FLICK);
      armed.set(false);
      if (!remove) {
        swipe.set(withTiming(0, ease(motion.normal)));
        return;
      }
      swipe.set(
        withTiming(-width.value, { duration: 180, easing: Easing.in(Easing.quad) }, (finished) => {
          if (finished) scheduleOnRN(onDelete, item.id);
        }),
      );
    },
  });

  const tap = useTapGesture({
    runOnJS: true, // plain JavaScript, so it can update React state
    onBegin: () => press.set(withTiming(0.97, { duration: motion.fast, easing: Easing.out(Easing.quad) })),
    onFinalize: () => press.set(withTiming(1, ease(motion.normal))),
    onActivate: handleTap,
  });

  const gesture = useCompetingGestures(pan, tap);

  const rowStyle = useAnimatedStyle(() => ({
    // Fades as it slides the last stretch off, so it doesn't just blink out.
    opacity: width.value
      ? interpolate(-swipe.value, [width.value * 0.6, width.value], [1, 0], Extrapolation.CLAMP)
      : 1,
    transform: [{ translateX: swipe.value }, { scale: press.value }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(-swipe.value, [0, 40], [0, 1], Extrapolation.CLAMP),
  }));
  const binStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(-swipe.value, [DELETE_AT - 30, DELETE_AT], [0.75, 1], Extrapolation.CLAMP) }],
  }));

  return (
    <View onLayout={onLayout}>
      {/* Underneath: shows as the row slides left */}
      <Animated.View style={[styles.backdrop, backdropStyle]}>
        <Animated.View style={binStyle}>
          <Trash2 size={22} color={statusColors.hang.tagText} strokeWidth={2.2} />
        </Animated.View>
      </Animated.View>

      <GestureDetector gesture={gesture}>
        <Animated.View
          style={[styles.row, rowStyle]}
          accessible
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          accessibilityLabel={`${item.name}, added by ${person.name}`}
          accessibilityActions={[{ name: 'activate' }, { name: 'delete', label: 'Delete' }]}
          onAccessibilityAction={(e) => {
            if (e.nativeEvent.actionName === 'activate') handleTap();
            if (e.nativeEvent.actionName === 'delete') onDelete(item.id);
          }}
        >
          {/* The white card, as its own layer so it can fade away (shadow too).
              The tint sits inside it, so checking the item off fades that too. */}
          <Animated.View style={[styles.card, cardStyle]}>
            <Animated.View style={[styles.glow, { backgroundColor: tag.bg }, glowStyle]} />
          </Animated.View>

          <Animated.View style={[styles.circle, circleStyle]}>
            <Animated.View style={[styles.tickWindow, drawStyle]}>
              <Check size={TICK} color={colors.onPrimary} strokeWidth={3.4} />
            </Animated.View>
          </Animated.View>

          <View style={styles.nameHolder}>
            <Animated.Text style={[styles.name, nameStyle]} numberOfLines={1}>
              {item.name}
            </Animated.Text>
            {/* The line sits on top of the name: let touches pass through it */}
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Animated.View style={[styles.strike, strikeStyle]} />
            </View>
          </View>

          <View style={styles.spacer} />

          <View style={styles.tag}>
            <Animated.View style={[styles.tagBg, { backgroundColor: tag.bg }, tagBgStyle]} />
            <Animated.Text style={[styles.tagText, tagTextStyle]}>{person.name}</Animated.Text>
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.card,
    backgroundColor: statusColors.hang.tagBg,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: space.xl,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 58,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: space.md + 2,
  },
  card: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  glow: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.card,
  },
  circle: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: radius.pill,
    borderWidth: 2,
  },
  tickWindow: {
    position: 'absolute',
    left: (CIRCLE - 4 - TICK) / 2, // centred inside the 2px border
    top: (CIRCLE - 4 - TICK) / 2,
    height: TICK,
    overflow: 'hidden',
  },
  nameHolder: {
    flexShrink: 1,
    justifyContent: 'center',
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 22,
  },
  strike: {
    position: 'absolute',
    left: -2,
    right: -2,
    top: '50%',
    height: 2,
    marginTop: -1,
    borderRadius: 1,
    backgroundColor: colors.textMuted,
    transformOrigin: 'left', // grows from the start of the word
  },
  spacer: {
    flex: 1,
  },
  tag: {
    paddingVertical: space.xs + 1,
    paddingHorizontal: space.md,
  },
  tagBg: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.pill,
  },
  tagText: {
    fontFamily: fonts.bold,
    fontSize: 15,
  },
});
