// "Free this week": days across (Sunday → Saturday), parts of the day down.
//
//          S   M   T  (W)  T   F   S        (W) = today, a black circle
//   AM   [░] [░] [░] [■] [ ] [■] [■]
//   PM   [░] [░] [░]>[--] [■] [■] [ ]       >--- = now, in today's column
//   Eve  [░] [░] [░] [■] [ ] [■] [■]        ■ = busy (the person's colour), [ ] = free
//                         See exact times ›           ░ = already over (faded)
//
// The colours match the blocks everywhere else: busy wears the person's avatar colour, free
// is near-white with a hairline (tagStyle in TomorrowCard.tsx). Cells arrive in a quick
// diagonal wave from the top-left corner. Busy cells pop in with a small zoom; free ones just
// fade. The now marker fades in once the wave has passed.
//
// With onPress, the whole card is a button (it opens the detailed week, src/app/week/[id].tsx)
// and the "See exact times ›" line says so.

import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, ZoomIn } from 'react-native-reanimated';
import { ChevronRight } from 'lucide-react-native';

import { PressableScale } from '../PressableScale';
import { tagStyle, useTagColor } from './TomorrowCard';
import { weekPlace } from '../../lib/calendar/schedule';
import type { WeekGrid as WeekGridData } from '../../lib/calendar/types';
import { colors, fonts, motion, radius, shadow, space } from '../../theme';
import type { AvatarColorKey } from '../../theme';

const CELL_STAGGER = 25; // ms between each step of the wave
const CELL_HEIGHT = 24;

export const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const PARTS = [
  { key: 'am', label: 'AM', name: 'morning' },
  { key: 'pm', label: 'PM', name: 'afternoon' },
  { key: 'eve', label: 'Eve', name: 'evening' },
] as const;


const popIn = (delay: number) =>
  ZoomIn.duration(motion.normal).easing(Easing.bezier(0.33, 1, 0.68, 1)).delay(delay);
const fadeIn = (delay: number) => FadeIn.duration(motion.normal).delay(delay);

type Props = {
  week: WeekGridData;
  now: Date; // for today's circle, the faded past and the now marker
  delay?: number; // when the first cell starts, in ms
  onPress?: () => void; // opens the detailed week
  color?: AvatarColorKey; // whose week it is (their busy colour); left out = mine
};

export function WeekGrid({ week, now, delay = 0, onPress, color }: Props) {
  const tagColor = useTagColor(color);
  const busy = tagStyle('busy', tagColor);
  const free = tagStyle('free', tagColor);
  const place = weekPlace(now);
  const today = place.day;
  const markerDelay = delay + 8 * CELL_STAGGER + motion.normal; // after the wave

  const grid = (
    <>
      <View style={styles.row}>
        <View style={styles.labelCol} />
        {DAY_LETTERS.map((letter, i) => (
          <View key={i} style={styles.dayCol}>
            <View style={[styles.dayBadge, i === today && styles.todayBadge]}>
              <Text style={[styles.day, i === today && styles.todayText]}>{letter}</Text>
            </View>
          </View>
        ))}
      </View>

      {PARTS.map((part, r) => (
        <View key={part.key} style={styles.row}>
          <Text style={[styles.labelCol, styles.partLabel]}>{part.label}</Text>
          {week[part.key].map((isFree, c) => {
            const cellDelay = delay + (r + c) * CELL_STAGGER; // diagonal wave
            const past = c < today;
            const cellColors = isFree
              ? { backgroundColor: free.bg, borderWidth: 1, borderColor: free.border }
              : { backgroundColor: busy.bg };
            const here = c === today && part.key === place.part;
            return (
              <View key={c} style={[styles.cellCol, past && styles.pastCell]}>
                <Animated.View
                  entering={isFree ? fadeIn(cellDelay) : popIn(cellDelay)}
                  style={[styles.cell, cellColors]}
                  accessible
                  accessibilityLabel={`${DAY_NAMES[c]} ${part.name}: ${isFree ? 'free' : 'busy'}${here ? ', now' : ''}`}
                />
                {here && <NowMarker at={place.at} delay={markerDelay} />}
              </View>
            );
          })}
        </View>
      ))}
    </>
  );

  if (!onPress) return <View style={styles.card}>{grid}</View>;
  return (
    <PressableScale
      style={styles.card}
      scaleTo={0.98}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Free this week"
      accessibilityHint="Shows the exact times"
    >
      {grid}
      <View style={styles.more}>
        <Text style={styles.moreText}>See exact times</Text>
        <ChevronRight size={16} color={colors.textMuted} strokeWidth={2.4} />
      </View>
    </PressableScale>
  );
}

// >--- : a small black arrowhead pointing at a line across today's cell, `at` of the way down.
function NowMarker({ at, delay }: { at: number; delay: number }) {
  return (
    <Animated.View
      entering={FadeIn.duration(motion.normal).delay(delay)}
      pointerEvents="none"
      style={[styles.marker, { top: at * (CELL_HEIGHT - 2) - 4 }]}
    >
      <View style={styles.arrow} />
      <View style={styles.line} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.cardLg,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  labelCol: {
    width: 36,
  },
  dayCol: {
    flex: 1,
    alignItems: 'center',
  },
  dayBadge: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayBadge: {
    backgroundColor: colors.primary,
  },
  day: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textMuted,
  },
  todayText: {
    fontFamily: fonts.bold,
    color: colors.onPrimary,
  },
  partLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textMuted,
  },
  cellCol: {
    flex: 1,
  },
  cell: {
    height: CELL_HEIGHT,
    borderRadius: radius.sm - 2,
  },
  // Days already over: washed out towards the white card.
  pastCell: {
    opacity: 0.4,
  },
  // The marker box is 10 tall; the line sits in its middle, so `top` lines the line up with `at`.
  marker: {
    position: 'absolute',
    left: -5,
    right: 0,
    height: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  arrow: {
    width: 0,
    height: 0,
    borderTopWidth: 5,
    borderBottomWidth: 5,
    borderLeftWidth: 6,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: colors.primary,
  },
  line: {
    flex: 1,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.primary,
  },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 2,
    marginTop: space.xs,
  },
  moreText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textMuted,
  },
});
