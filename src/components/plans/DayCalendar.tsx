// One day, one column per person, with the plan as a black block across all of them.
//
//           (E)    (J)    (S)
//           You   Jordan  Sam
//   5 pm  |      |▒▒▒▒▒▒|      |     ▒ = busy, in that person's colour
//   6 pm  |      |      |▒▒▒▒▒▒|     striped = no calendar shared (or it couldn't be loaded)
//   7 pm  |█ Dinner ███████████|     greyed out = already over
//   8 pm  |█ 7:00 – 9:00 pm ███|
//         |█████████▬██████████|  ← pull here for the length
//
//   Tap an empty spot → the plan goes there.   Drag the block → it moves.
//   Keyboard (web): up/down moves it, shift + up/down changes the length.
//   Screen readers: Earlier, Later, Longer, Shorter.
//
// Everything lands on half hours: the rules are in src/lib/plans/pick.ts.
//
// Who gets the finger: a drag on the block wins over both the scrolling (`requireToFail`: the
// scroll area waits for the block to say no) and the sheet's swipe-down (`block`).

import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ScrollView, ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { GestureDetector, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Svg, { Path } from 'react-native-svg';

import * as Haptics from '../../lib/haptics';
import { blockCopy, planCopy, spanLine } from '../../lib/planCopy';
import { FIRST_HOUR, LAST_HOUR, dayStart, hourOf, isSameDay, moveTime, snapLength } from '../../lib/plans/pick';
import type { PersonDay, Slot } from '../../lib/plans/pick';
import { clock } from '../../lib/plans/time';
import { IS_WEB, cssEase } from '../../lib/webMotion';
import { avatarColors, colors, fonts, motion, radius, shadow, space, touchTarget } from '../../theme';
import { Avatar } from '../Avatar';
import type { AvatarPerson } from '../Avatar';
import { useSheetGesture, SheetScrollView } from '../Sheet';

const HOUR = 46; // px
const GUTTER = 48; // the hour labels
const EDGE = 8;
const COL_GAP = 4;
const GRID_HEIGHT = (LAST_HOUR - FIRST_HOUR) * HOUR;
const HOURS = Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, i) => FIRST_HOUR + i);
const HANDLE = 18; // the part of the block you pull for length…
const NARROW = 44; // columns thinner than this don't show names of things…
const THIN = 64; // …and thinner than this, only one line: wrapping would break words in half
const ROOM_ABOVE = 3; // hours shown above the plan when it opens

export type Column = PersonDay & { face: AvatarPerson; loading: boolean };
export type PlanTime = { start: Date; length: number };

type Props = {
  columns: Column[];
  title: string;
  start: Date;
  length: number; // minutes
  now: Date;
  onChange: (time: PlanTime) => void;
};

const y = (hour: number) => (hour - FIRST_HOUR) * HOUR;
const forWeb = (style: object) => (IS_WEB ? (style as ViewStyle) : null);

export function DayCalendar({ columns, title, start, length, now, onChange }: Props) {
  const reduceMotion = useReducedMotion();
  const sheetPan = useSheetGesture();
  const day = dayStart(start);
  const hour = hourOf(start);
  const top = y(hour);
  const height = (length / 60) * HOUR;

  const [gridWidth, setGridWidth] = useState(0);
  const columnWidth = (gridWidth - COL_GAP * (columns.length - 1)) / columns.length; // before it's measured: no names

  const change = (next: PlanTime) => {
    if (+next.start === +start && next.length === length) return;
    Haptics.selectionAsync().catch(() => {}); // a tiny tick per half hour, like a dial
    onChange(next);
  };
  const moveTo = (toHour: number, keepLength = length) => change(moveTime(day, toHour, keepLength, now));
  const stretchTo = (minutes: number) => change({ start, length: snapLength(start, minutes) });

  // ─── Dragging ───
  const [held, setHeld] = useState(false);
  const from = useRef({ hour, length }); // where the block was when the finger took it
  const take = () => {
    from.current = { hour, length };
    setHeld(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };
  const letGo = () => setHeld(false);
  // (Written out twice: the worklets plugin can't read shared options spread into these.)
  const move = usePanGesture({
    runOnJS: true,
    activeOffsetY: [-4, 4],
    block: sheetPan,
    onActivate: take,
    onUpdate: (e) => moveTo(from.current.hour + e.translationY / HOUR, from.current.length),
    onFinalize: letGo,
  });
  const stretch = usePanGesture({
    runOnJS: true,
    activeOffsetY: [-4, 4],
    block: sheetPan,
    onActivate: take,
    onUpdate: (e) => stretchTo(from.current.length + (e.translationY / HOUR) * 60),
    onFinalize: letGo,
  });

  // ─── Tapping an empty spot ───
  const pop = useSharedValue(1);
  const place = useTapGesture({
    runOnJS: true,
    maxDistance: 10, // further than that is a scroll, not a tap
    // In a browser, a finger here may still scroll (the default stops it). It belongs on the
    // detector, but Gesture Handler 3.3 forgets it there as soon as this gesture's settings change.
    // @ts-expect-error: it works here, it's just not in the types
    touchAction: IS_WEB ? 'pan-y' : undefined,
    onActivate: (e) => {
      const tapped = FIRST_HOUR + e.y / HOUR;
      if (tapped >= hour && tapped < hour + length / 60) return; // the block itself
      moveTo(Math.floor(tapped * 2) / 2);
      if (reduceMotion) return;
      pop.set(withSequence(withTiming(0.96, { duration: 0 }), withTiming(1, { duration: motion.normal, easing: Easing.out(Easing.cubic) })));
    },
  });
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));

  // ─── Scrolling ───
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const view = useRef({ y: 0, height: 0 }); // what part of the day is on screen
  const opened = useRef(false);
  const openAtPlan = (viewHeight: number) => {
    view.current.height = viewHeight;
    if (opened.current) return;
    opened.current = true;
    scroller.current?.scrollTo({ y: Math.max(0, top - ROOM_ABOVE * HOUR), animated: false });
  };

  // Moved with keys or a screen reader: keep the block on screen.
  const follow = useRef(false);
  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    const { y: at, height: tall } = view.current;
    if (top < at) scroller.current?.scrollTo({ y: top, animated: !reduceMotion });
    else if (top + height > at + tall) scroller.current?.scrollTo({ y: top + height - tall + space.xl, animated: !reduceMotion });
  }, [top, height, reduceMotion]);

  const step = (action: string) => {
    follow.current = true;
    if (action === 'earlier' || action === 'decrement') moveTo(hour - 0.5);
    if (action === 'later' || action === 'increment') moveTo(hour + 0.5);
    if (action === 'longer') stretchTo(length + 30);
    if (action === 'shorter') stretchTo(length - 30);
  };
  // Web only: not in React Native's types.
  const keys: object = IS_WEB
    ? {
        tabIndex: 0,
        onKeyDown: (e: { key: string; shiftKey: boolean; preventDefault: () => void }) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault(); // or the page scrolls too
          const down = e.key === 'ArrowDown';
          step(e.shiftKey ? (down ? 'longer' : 'shorter') : down ? 'later' : 'earlier');
        },
      }
    : {};

  // The block glides the short way to each half hour instead of jumping.
  const glide = {
    transitionProperty: ['transform', 'height'] as ('transform' | 'height')[],
    transitionDuration: reduceMotion ? 0 : 120,
    transitionTimingFunction: cssEase.outCubic,
  };
  const inside = Math.min(HANDLE, height * 0.4); // a half-hour block is short: leave some of it for moving
  const passed = isSameDay(day, now) ? Math.max(0, y(hourOf(now))) : 0;

  return (
    <View style={styles.card}>
      <View style={styles.people}>
        {columns.map((c) => (
          <View key={c.userId} style={styles.person}>
            <Avatar person={c.face} size={32} />
            <Text style={styles.personName} numberOfLines={1}>
              {c.me ? planCopy.you : c.name}
            </Text>
          </View>
        ))}
      </View>

      <SheetScrollView
        ref={scroller}
        requireToFail={[move, stretch]}
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        onLayout={(e) => openAtPlan(e.nativeEvent.layout.height)}
        onScroll={(e) => {
          view.current.y = e.nativeEvent.contentOffset.y;
        }}
      >
        <GestureDetector gesture={place}>
          <View style={[styles.grid, forWeb({ cursor: 'pointer' })]} onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}>
            {HOURS.map((h) => (
              <View key={h} pointerEvents="none" style={[styles.hour, { top: y(h) }]}>
                <Text style={styles.hourText}>{`${h % 12 || 12} ${h % 24 < 12 ? 'am' : 'pm'}`}</Text>
              </View>
            ))}

            <View pointerEvents="none" style={styles.columns}>
              {columns.map((c) => (
                <View key={c.userId} style={styles.column}>
                  {!c.loading && c.calendar !== 'shared' && <Stripes />}
                  {c.slots.map((slot, i) => (
                    <BusyBlock key={i} slot={slot} day={day} column={c} width={columnWidth} />
                  ))}
                </View>
              ))}
            </View>

            {passed > 0 && <View pointerEvents="none" style={[styles.passed, { height: Math.min(passed, GRID_HEIGHT) }]} />}

            <GestureDetector gesture={move}>
              <Animated.View
                style={[styles.block, { height, transform: [{ translateY: top }, { scale: held ? 1.02 : 1 }] }, glide, forWeb({ cursor: held ? 'grabbing' : 'grab', userSelect: 'none' })]}
                accessible
                accessibilityRole="adjustable"
                accessibilityLabel={blockCopy.label(title)}
                accessibilityHint={blockCopy.hint}
                aria-valuemin={FIRST_HOUR}
                aria-valuemax={LAST_HOUR}
                aria-valuenow={hour}
                aria-valuetext={spanLine(start, length)}
                accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, ...blockCopy.actions]}
                onAccessibilityAction={(e) => step(e.nativeEvent.actionName)}
                {...keys}
              >
                <Animated.View style={[styles.blockFill, height < HOUR && styles.blockShort, popStyle]}>
                  <Text style={[styles.blockTitle, height < HOUR && styles.blockTitleShort]} numberOfLines={1}>
                    {title}
                  </Text>
                  <Text style={styles.blockTime} numberOfLines={1}>
                    {spanLine(start, length)}
                  </Text>
                  {height >= HOUR && <View style={styles.grip} />}
                </Animated.View>
              </Animated.View>
            </GestureDetector>

            {/* The block's bottom edge. A neighbour of the block, not inside it: it reaches a bit
                below, and Android ignores fingers outside a view's parent. */}
            <GestureDetector gesture={stretch}>
              <Animated.View
                style={[styles.handle, { transform: [{ translateY: top + height - inside }] }, glide, forWeb({ cursor: 'ns-resize' })]}
              />
            </GestureDetector>
          </View>
        </GestureDetector>
      </SheetScrollView>
    </View>
  );
}

function BusyBlock({ slot, day, column, width }: { slot: Slot; day: Date; column: Column; width: number }) {
  // Cut to the hours on show: it can start the day before, or run into tomorrow.
  const from = slot.start < day ? 0 : hourOf(slot.start);
  const to = slot.end >= dayStart(day, 1) ? LAST_HOUR : hourOf(slot.end);
  const top = y(Math.max(FIRST_HOUR, from));
  const height = y(to) - top;
  if (height <= 0) return null;
  const tone = avatarColors[column.face.color];
  const title = slot.title ?? 'Busy';
  return (
    <View
      style={[styles.busy, { top: top + 1, height: Math.max(height - 2, 6), backgroundColor: tone.bg }, width < THIN && styles.busyThin]}
      accessible
      accessibilityLabel={`${column.me ? planCopy.you : column.name}: ${title}, ${clock(slot.start)} to ${clock(slot.end)}`}
    >
      {width >= NARROW && height >= 22 && (
        <Text style={[styles.busyText, { color: tone.text }]} numberOfLines={width < THIN ? 1 : Math.max(1, Math.floor((height - 8) / 15))}>
          {title}
        </Text>
      )}
    </View>
  );
}

// Diagonal stripes, drawn as one long path. Wider than any column: the column cuts it off.
const STRIPE_WIDTH = 560;
const STRIPES = Array.from({ length: Math.ceil((GRID_HEIGHT + STRIPE_WIDTH) / 17) }, (_, i) => `M0 ${i * 17}L${STRIPE_WIDTH} ${i * 17 - STRIPE_WIDTH}`).join('');

function Stripes() {
  return (
    <View style={styles.stripes}>
      <Svg width={STRIPE_WIDTH} height={GRID_HEIGHT}>
        <Path d={STRIPES} stroke={colors.background} strokeWidth={6} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    marginTop: space.md,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    overflow: 'hidden',
  },
  people: {
    flexDirection: 'row',
    gap: COL_GAP,
    paddingTop: space.sm + 2,
    paddingBottom: space.sm,
    paddingLeft: GUTTER,
    paddingRight: EDGE,
    borderBottomWidth: 1,
    borderBottomColor: colors.subtleFill,
  },
  person: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  personName: {
    maxWidth: '100%',
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  scroll: {
    flex: 1,
  },
  grid: {
    height: GRID_HEIGHT,
    marginTop: space.sm + 2,
    marginBottom: touchTarget - HANDLE, // the handle of a plan that ends at midnight
    marginLeft: GUTTER,
    marginRight: EDGE,
  },
  hour: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: colors.subtleFill,
  },
  hourText: {
    position: 'absolute',
    left: -GUTTER,
    top: -9,
    width: GUTTER - space.sm,
    textAlign: 'right',
    fontFamily: fonts.semiBold,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textMuted,
  },
  columns: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    gap: COL_GAP,
  },
  column: {
    flex: 1,
  },
  stripes: {
    ...StyleSheet.absoluteFill,
    borderRadius: 10,
    overflow: 'hidden',
  },
  busy: {
    position: 'absolute',
    left: 0,
    right: 0,
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  busyThin: {
    paddingHorizontal: 4,
  },
  busyText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 15,
  },
  passed: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(242, 243, 245, 0.75)',
  },
  block: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    borderRadius: 14,
  },
  // Slightly see-through, so a clash underneath still shows.
  blockFill: {
    flex: 1,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(17, 17, 20, 0.9)',
    overflow: 'hidden',
    ...shadow.floating,
  },
  // A half hour: name and time on one line.
  blockShort: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: 0,
  },
  blockTitle: {
    flexShrink: 1,
    fontFamily: fonts.extraBold,
    fontSize: 16,
    lineHeight: 19,
    color: colors.onPrimary,
  },
  blockTitleShort: {
    fontSize: 13,
    lineHeight: 16,
  },
  blockTime: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.hairline,
  },
  grip: {
    position: 'absolute',
    bottom: 5,
    alignSelf: 'center',
    width: 28,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: '#8B8E96',
  },
  handle: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: touchTarget,
  },
});
