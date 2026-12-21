// "Free this week": days across, parts of the day down.
//
//         M   T   W   T   F   S   S
//   AM   [ ] [■] [ ] [■] [ ] [■] [■]
//   PM   [■] [ ] [ ] [■] [■] [■] [ ]
//   Eve  [■] [■] [ ] [ ] [■] [■] [■]      ■ = free (lavender)
//
// Cells arrive in a quick diagonal wave from the top-left corner. Free cells
// pop in with a small zoom; busy ones just fade, so the free ones stand out.

import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, ZoomIn } from 'react-native-reanimated';

import type { WeekGrid as WeekGridData } from '../../lib/calendar/types';
import { colors, fonts, motion, radius, shadow, space, statusColors } from '../../theme';

const CELL_STAGGER = 25; // ms between each step of the wave

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const PARTS = [
  { key: 'am', label: 'AM', name: 'morning' },
  { key: 'pm', label: 'PM', name: 'afternoon' },
  { key: 'eve', label: 'Eve', name: 'evening' },
] as const;

const FREE = statusColors.sleeping.dot; // the lavender from the design

const popIn = (delay: number) =>
  ZoomIn.duration(motion.normal).easing(Easing.out(Easing.cubic)).delay(delay);
const fadeIn = (delay: number) => FadeIn.duration(motion.normal).delay(delay);

type Props = {
  week: WeekGridData;
  delay?: number; // when the first cell starts, in ms
};

export function WeekGrid({ week, delay = 0 }: Props) {
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={styles.labelCol} />
        {DAY_LETTERS.map((letter, i) => (
          <Text key={i} style={styles.day}>
            {letter}
          </Text>
        ))}
      </View>

      {PARTS.map((part, r) => (
        <View key={part.key} style={styles.row}>
          <Text style={[styles.labelCol, styles.partLabel]}>{part.label}</Text>
          {week[part.key].map((free, c) => {
            const cellDelay = delay + (r + c) * CELL_STAGGER; // diagonal wave
            return (
              <Animated.View
                key={c}
                entering={free ? popIn(cellDelay) : fadeIn(cellDelay)}
                style={[styles.cell, { backgroundColor: free ? FREE : colors.subtleFill }]}
                accessible
                accessibilityLabel={`${DAY_NAMES[c]} ${part.name}: ${free ? 'free' : 'busy'}`}
              />
            );
          })}
        </View>
      ))}
    </View>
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
  day: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textMuted,
  },
  partLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textMuted,
  },
  cell: {
    flex: 1,
    height: 24,
    borderRadius: radius.sm - 2,
  },
});
