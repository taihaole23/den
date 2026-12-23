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
import { useMyStatus } from '../../state/MyStatus';
import { avatarColors, colors, fonts, kindColors, motion, radius, shadow, space } from '../../theme';
import type { AvatarColorKey } from '../../theme';

const ROW_STAGGER = 45; // ms between rows

export type TagStyle = { label: string; bg: string; text: string; border?: string };

// The colours of one kind of block. Busy wears the person's own avatar colour (whose week it
// is); Free is near-white with a hairline edge so it still shows on a white card.
export function tagStyle(kind: BlockKind, color: AvatarColorKey): TagStyle {
  switch (kind) {
    case 'busy':
      return { label: 'Busy', bg: avatarColors[color].bg, text: avatarColors[color].text };
    case 'free':
      return { label: 'Free', bg: kindColors.free.tagBg, text: kindColors.free.tagText, border: kindColors.free.dot };
    case 'team':
      return { label: 'Team', bg: kindColors.team.tagBg, text: kindColors.team.tagText };
    case 'plan':
      return { label: 'Plan', bg: colors.primary, text: colors.onPrimary };
  }
}

// Whose colour to use: the one passed in, or mine (my own calendar pages leave it out).
export function useTagColor(color: AvatarColorKey | undefined): AvatarColorKey {
  const { me } = useMyStatus();
  return color ?? me.color;
}

// A short fade + rise. (Stick to the preset as-is: on web, tweaking its
// starting values with .withInitialValues() makes Reanimated pin each row in
// place once it has arrived, and the rows pile up on the next re-render.)
const rowEnter = (delay: number) =>
  FadeInDown.duration(motion.normal).easing(Easing.out(Easing.cubic)).delay(delay);

type Props = {
  blocks: TimeBlock[];
  delay?: number; // when the first row starts, in ms
  color?: AvatarColorKey; // whose week it is (their Busy colour); left out = mine
};

export function TomorrowCard({ blocks, delay = 0, color }: Props) {
  const tagColor = useTagColor(color);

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
        const tag = tagStyle(block.kind, tagColor);
        // Two rows can say the same thing (two "Busy" at 7:00), so each also gets a count.
        const twin = blocks.slice(0, i).filter((b) => b.time === block.time && b.title === block.title).length;
        return (
          <Animated.View
            key={`${block.time}-${block.title}-${twin}`}
            entering={rowEnter(delay + i * ROW_STAGGER)}
            style={[styles.row, i > 0 && styles.divider]}
            accessible
            accessibilityLabel={`${block.time}, ${block.title}, ${tag.label}`}
          >
            <Text style={styles.time}>{block.time}</Text>
            <Text style={styles.title} numberOfLines={1}>
              {block.title}
            </Text>
            <KindTag kind={block.kind} color={tagColor} />
          </Animated.View>
        );
      })}
    </View>
  );
}

// The same little tag on its own (Profile → Calendar uses it for its event rows and examples).
export function KindTag({ kind, color }: { kind: BlockKind; color?: AvatarColorKey }) {
  const tag = tagStyle(kind, useTagColor(color));
  return (
    <View style={[styles.tag, { backgroundColor: tag.bg }, tag.border !== undefined && { borderWidth: 1, borderColor: tag.border }]}>
      <Text style={[styles.tagText, { color: tag.text }]}>{tag.label}</Text>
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
