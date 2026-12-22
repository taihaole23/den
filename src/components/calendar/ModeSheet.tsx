// Profile → Calendar → a calendar: "what roommates see from this calendar."
//
//   ┌─────────────────────────────────────────────┐
//   │ Classes                                     │
//   │ What roommates see from this calendar.      │
//   │ ┌─────────────────────────────────────────┐ │
//   │ │ ◉ Shared · titles                       │ │
//   │ │   Event names and times.                │ │
//   │ │   they see  10:00  Chem lab    ( Busy ) │ │  ← a real event name when there is one
//   │ └─────────────────────────────────────────┘ │
//   │   …Not shared / Shared · "Busy" / team      │
//   └─────────────────────────────────────────────┘
//
// Each choice shows one example row, drawn like the roommate page's Tomorrow list, so the four
// are easy to tell apart. Picking one hands it back (onPick) and the sheet slides away.
//
// A calendar added by link (onRemove is given) also gets "Remove calendar", tapped twice, and its
// "Busy" line differs: den.'s server does see those names, it just never saves them.

import type { Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import Animated, { Easing, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CalendarMode, EventKind } from '../../lib/calendar/types';
import { calendarCopy as copy, modeOptions } from '../../lib/calendarCopy';
import { calendarLinkCopy } from '../../lib/calendarLinkCopy';
import { colors, fonts, motion, radius, shadow, space } from '../../theme';
import { ConfirmRow } from '../ConfirmRow';
import { PressableScale } from '../PressableScale';
import { Sheet, SheetScrollView } from '../Sheet';
import type { SheetHandle } from '../Sheet';
import { KindTag } from '../roommate/TomorrowCard';

type Props = {
  ref?: Ref<SheetHandle>;
  name: string; // the calendar's name
  mode: CalendarMode; // how it's shared now
  sampleTitle: string | null; // a real event name from this calendar, if den. has one
  onPick: (mode: CalendarMode) => void;
  onRemove?: () => Promise<string | void>; // calendars added by link only; a string = it failed
  onClosed: () => void;
};

export function ModeSheet({ ref, name, mode, sampleTitle, onPick, onRemove, onClosed }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Sheet ref={ref} onClosed={onClosed}>
      <SheetScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + space.lg }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={styles.title} numberOfLines={1}>
            {copy.modeSheetTitle(name)}
          </Text>
          <Text style={styles.line}>{copy.modeSheetLine}</Text>
        </View>
        <View accessibilityRole="radiogroup" style={styles.options}>
          {modeOptions.map((option) => (
            <Option
              key={option.mode}
              selected={option.mode === mode}
              label={option.label}
              line={onRemove && option.mode === 'busy' ? calendarLinkCopy.busyLine : option.line}
              example={
                option.example && {
                  title: option.example.title === 'real' ? (sampleTitle ?? copy.exampleFallbackTitle) : 'Busy',
                  kind: option.example.kind,
                }
              }
              onPress={() => onPick(option.mode)}
            />
          ))}
        </View>
        {onRemove && (
          <ConfirmRow
            icon={Trash2}
            title={calendarLinkCopy.remove}
            confirmTitle={calendarLinkCopy.removeConfirm}
            busyTitle={calendarLinkCopy.removing}
            subtitle={calendarLinkCopy.removeSubtitle}
            warning={() => calendarLinkCopy.removeWarning}
            onConfirm={onRemove}
          />
        )}
      </SheetScrollView>
    </Sheet>
  );
}

const ring = { duration: motion.normal, easing: Easing.out(Easing.cubic) };

function Option({
  selected,
  label,
  line,
  example,
  onPress,
}: {
  selected: boolean;
  label: string;
  line: string;
  example: { title: string; kind: EventKind } | null;
  onPress: () => void;
}) {
  // The radio's inner dot grows in when picked (eased, no bounce).
  const dot = useAnimatedStyle(() => ({
    transform: [{ scale: withTiming(selected ? 1 : 0, ring) }],
  }));

  return (
    <PressableScale
      style={[styles.option, selected && styles.optionSelected]}
      scaleTo={0.98}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label}. ${line}`}
    >
      <View style={styles.optionTop}>
        <View style={[styles.radio, selected && styles.radioOn]}>
          <Animated.View style={[styles.radioDot, dot]} />
        </View>
        <View style={styles.optionText}>
          <Text style={styles.optionLabel}>{label}</Text>
          <Text style={styles.optionLine}>{line}</Text>
        </View>
      </View>
      {/* What one event looks like to a roommate with this choice. */}
      <View style={styles.example} importantForAccessibility="no-hide-descendants">
        <Text style={styles.exampleLabel}>{copy.exampleLabel}</Text>
        {example ? (
          <>
            <Text style={styles.exampleTime}>10:00</Text>
            <Text style={styles.exampleTitle} numberOfLines={1}>
              {example.title}
            </Text>
            <KindTag kind={example.kind} />
          </>
        ) : (
          <Text style={[styles.exampleTitle, styles.exampleNothing]}>{copy.exampleNothing}</Text>
        )}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 20,
    paddingTop: space.sm,
    gap: space.lg,
  },
  header: {
    gap: space.xs,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 24,
    letterSpacing: -0.5,
    color: colors.text,
  },
  line: {
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.textMuted,
  },
  options: {
    gap: space.sm,
  },
  option: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: space.lg,
    gap: space.md,
    borderWidth: 2,
    borderColor: colors.card, // same as the card, so picking one doesn't shift anything
    ...shadow.card,
  },
  optionSelected: {
    borderColor: colors.primary,
  },
  optionTop: {
    flexDirection: 'row',
    gap: space.md,
  },
  radio: {
    width: 22,
    height: 22,
    marginTop: 1,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: {
    borderColor: colors.primary,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  optionText: {
    flex: 1,
    gap: 2,
  },
  optionLabel: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.text,
  },
  optionLine: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textMuted,
  },
  example: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 44,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.background,
  },
  exampleLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.textMuted,
  },
  exampleTime: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textMuted,
  },
  exampleTitle: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  exampleNothing: {
    color: colors.textMuted,
  },
});
