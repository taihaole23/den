// The pieces Settings is built from (design/Settings extended.png):
//
//   <SectionLabel note="only in dev builds">developer</SectionLabel>
//   <Group>                       ← one white rounded card…
//     <Row title="Haptics" right={<Toggle … />} />
//     <Row title="Motion" value="Match my phone" onPress={…} />   ← …rows split by hairlines
//   </Group>
//
// Row: a bold title, an optional muted line under it, and on the right either a muted value
// with a chevron (tappable rows) or anything you pass in `right` (a switch). Rows with
// `onPress` shrink a little when pressed, like every other tappable thing in den.
//
// <Group dashed> is the developer card: see-through with a dashed outline, so it reads as
// "not really part of the app".

import { Children, Fragment, isValidElement } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { ChevronRight } from 'lucide-react-native';

import { colors, fonts, radius, shadow, space, touchTarget, type } from '../../theme';
import { PressableScale } from '../PressableScale';

export const ROW_INSET = 20; // left/right padding inside a card

export function SectionLabel({ children, note }: { children: string; note?: string }) {
  return (
    <View style={styles.labelRow}>
      <Text style={styles.label} accessibilityRole="header">
        {children}
      </Text>
      {note && <Text style={styles.labelNote}>{note}</Text>}
    </View>
  );
}

// Children are rows; a hairline goes between each pair. (`false` / null children are skipped,
// so `{isOwner && <Row … />}` works.)
export function Group({ children, dashed = false, style }: { children: ReactNode; dashed?: boolean; style?: StyleProp<ViewStyle> }) {
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={[styles.group, dashed ? styles.groupDashed : shadow.card, style]}>
      {rows.map((row, i) => (
        <Fragment key={row.key ?? i}>
          {i > 0 && <View style={styles.hairline} />}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

type RowProps = {
  title: string;
  subtitle?: string;
  value?: string; // muted text on the right, e.g. "Match my phone"
  right?: ReactNode; // instead of value + chevron, e.g. a <Toggle>
  leading?: ReactNode; // on the left, e.g. an avatar
  onPress?: () => void;
  chevron?: boolean; // default: shown when the row is tappable
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

export function Row({ title, subtitle, value, right, leading, onPress, chevron, accessibilityLabel, accessibilityHint }: RowProps) {
  const inside = (
    <>
      {leading}
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {value ? (
        <Text style={styles.value} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {(chevron ?? !!onPress) && <ChevronRight size={20} color={colors.textMuted} strokeWidth={2.2} />}
    </>
  );

  if (!onPress) return <View style={styles.row}>{inside}</View>;
  return (
    <PressableScale
      style={styles.row}
      scaleTo={0.98}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? [title, value].filter(Boolean).join(', ')}
      accessibilityHint={accessibilityHint ?? subtitle}
    >
      {inside}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  labelRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: space.sm,
    marginLeft: space.xs,
    marginBottom: space.sm,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.textMuted,
  },
  labelNote: {
    ...type.caption,
    fontFamily: fonts.medium,
  },
  group: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    overflow: 'hidden', // pressed rows stay inside the rounded corners
  },
  groupDashed: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.hairline,
  },
  hairline: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.hairline,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: touchTarget + space.xl,
    paddingVertical: space.lg,
    paddingHorizontal: ROW_INSET,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.text,
  },
  subtitle: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textMuted,
  },
  value: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
    flexShrink: 1,
    maxWidth: '45%',
  },
});
