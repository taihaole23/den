// "Tomorrow": one row per time block.
//
//   10:00   Class            ( Busy )
//   11:30   Open             ( Free )
//    4:00   Practice         ( Team )
//    7:00   Dinner night     ( Plan )
//
// Rows rise in one after another when the screen opens.

import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeInDown } from 'react-native-reanimated';

import type { BlockKind, TimeBlock } from '../../lib/calendar/types';
import { colors, fonts, kindColors, motion, radius, shadow, space, statusColors } from '../../theme';

const ROW_STAGGER = 45; // ms between rows

const tagStyles: Record<BlockKind, { label: string; bg: string; text: string }> = {
  busy: { label: 'Busy', bg: colors.subtleFill, text: statusColors.out.tagText },
  free: { label: 'Free', bg: statusColors.home.tagBg, text: statusColors.home.tagText },
  team: { label: 'Team', bg: kindColors.team.tagBg, text: kindColors.team.tagText },
  plan: { label: 'Plan', bg: colors.primary, text: colors.onPrimary },
};

// A short fade + rise. (Stick to the preset as-is: on web, tweaking its
// starting values with .withInitialValues() makes Reanimated pin each row in
// place once it has arrived, and the rows pile up on the next re-render.)
const rowEnter = (delay: number) =>
  FadeInDown.duration(motion.normal).easing(Easing.out(Easing.cubic)).delay(delay);

type Props = {
  blocks: TimeBlock[];
  delay?: number; // when the first row starts, in ms
};

export function TomorrowCard({ blocks, delay = 0 }: Props) {
  if (blocks.length === 0) {
    return (
      <View style={styles.card}>
        <Text style={styles.empty}>Nothing planned. A blank slate.</Text>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      {blocks.map((block, i) => {
        const tag = tagStyles[block.kind];
        return (
          <Animated.View
            key={`${block.time}-${block.title}`}
            entering={rowEnter(delay + i * ROW_STAGGER)}
            style={[styles.row, i > 0 && styles.divider]}
            accessible
            accessibilityLabel={`${block.time}, ${block.title}, ${tag.label}`}
          >
            <Text style={styles.time}>{block.time}</Text>
            <Text style={styles.title} numberOfLines={1}>
              {block.title}
            </Text>
            <View style={[styles.tag, { backgroundColor: tag.bg }]}>
              <Text style={[styles.tagText, { color: tag.text }]}>{tag.label}</Text>
            </View>
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: space.lg,
    paddingVertical: space.xs,
    borderRadius: radius.cardLg,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 52,
    paddingVertical: space.sm,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.subtleFill,
  },
  time: {
    width: 52,
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
  },
  title: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.text,
  },
  tag: {
    height: 26,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    justifyContent: 'center',
  },
  tagText: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  empty: {
    paddingVertical: space.lg,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.textMuted,
  },
});
