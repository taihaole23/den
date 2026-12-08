// What my black card shows once my status has run out (design/Status ran out — still studying@2x.png),
// or when an "until I change" status is over a day old ("home since yesterday / still home?").
//
//   (◯)  your status ran out at 11:00 pm
//        still studying?
//   keep going
//   [            Until I change            ]
//   [ 30 min ] [ 1 hour ] [ 2 hours ] [ Custom ]
//   ( −    until 11:45 pm    + )  [ Set ]        ← only after tapping Custom
//   ───────────────────────────────────────────
//   Doing something else                      >
//
// The ring is hollow, in the old status's colour: "this was your status, but it's over".
// Tapping a time saves the same status again, ending that long from now.

import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn } from 'react-native-reanimated';
import * as Haptics from '../../lib/haptics';
import { ChevronRight } from 'lucide-react-native';

import { formatUntil, ranOutCopy, untilIChange } from '../../lib/statusCopy';
import type { StatusKey } from '../../theme';
import { colors, fonts, motion, radius, space, statusColors, touchTarget } from '../../theme';
import { PressableScale } from '../PressableScale';
import { startingTime, TimeStepper } from '../TimeStepper';
import { statusIcons } from '../statusIcons';

// Plain preset only (see memory note on web entering animations).
const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000);

const appear = FadeIn.duration(motion.normal).delay(motion.fast).easing(Easing.bezier(0.33, 1, 0.68, 1));

type Props = {
  statusKey: StatusKey; // the status that ran out (or is being checked on)
  topLine: string; // "your status ran out at 11:00 pm", or "home since yesterday"
  onExtend: (until: Date | null) => void; // null = until I change
  onSomethingElse: () => void;
};

export function RanOutContent({ statusKey, topLine, onExtend, onSomethingElse }: Props) {
  const c = statusColors[statusKey];
  const Icon = statusIcons[statusKey];
  const [customUntil, setCustomUntil] = useState<Date | null>(null); // null = Custom row closed

  const extend = (until: Date | null) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onExtend(until);
  };

  const toggleCustom = () =>
    setCustomUntil((open) => (open ? null : startingTime()));

  return (
    <View style={styles.body}>
      <View style={styles.top}>
        <View style={[styles.ring, { borderColor: c.dot }]}>
          <Icon size={26} color={c.dot} strokeWidth={2.2} />
        </View>
        <View style={styles.topText}>
          <Text style={styles.small} numberOfLines={1}>
            {topLine}
          </Text>
          <Text style={styles.question} numberOfLines={1}>
            {ranOutCopy.still[statusKey]}
          </Text>
        </View>
      </View>

      <View style={styles.keepGoing}>
        <Text style={styles.small}>{ranOutCopy.keepGoing}</Text>
        <PressableScale
          onPress={() => extend(null)}
          haptic={false}
          style={styles.pill}
          accessibilityRole="button"
          accessibilityLabel={`Keep going until I change it`}
        >
          <Text style={styles.pillText} numberOfLines={1}>
            {untilIChange.chip}
          </Text>
        </PressableScale>
        <View style={styles.pills}>
          {/* Each pill sits in an equal-width slot (PressableScale styles its inside, not its outside). */}
          {ranOutCopy.options.map((option) => (
            <View key={option.label} style={styles.pillSlot}>
              <PressableScale
                onPress={() => extend(minutesFromNow(option.minutes))}
                haptic={false} // the success buzz in extend() replaces the usual tap
                style={styles.pill}
                accessibilityRole="button"
                accessibilityLabel={`Keep going for ${option.label}`}
              >
                <Text style={styles.pillText} numberOfLines={1}>
                  {option.label}
                </Text>
              </PressableScale>
            </View>
          ))}
          <View style={styles.pillSlot}>
            <PressableScale
              onPress={toggleCustom}
              style={[styles.pill, customUntil && styles.pillOpen]}
              accessibilityRole="button"
              accessibilityLabel="Keep going until a time you pick"
              accessibilityState={{ expanded: customUntil !== null }}
            >
              <Text style={[styles.pillText, customUntil && styles.pillTextOpen]} numberOfLines={1}>
                {ranOutCopy.custom}
              </Text>
            </PressableScale>
          </View>
        </View>

        {customUntil && (
          <Animated.View entering={appear} style={styles.customRow}>
            <TimeStepper value={customUntil} onChange={setCustomUntil} tone="dark" />
            <PressableScale
              onPress={() => extend(customUntil)}
              haptic={false}
              style={styles.setButton}
              accessibilityRole="button"
              accessibilityLabel={`Set, ${ranOutCopy.until(formatUntil(customUntil))}`}
            >
              <Text style={styles.setText}>{ranOutCopy.set}</Text>
            </PressableScale>
          </Animated.View>
        )}
      </View>

      <View style={styles.divider} />

      <PressableScale
        onPress={onSomethingElse}
        scaleTo={0.98}
        style={styles.elseRow}
        accessibilityRole="button"
        accessibilityLabel={ranOutCopy.somethingElse}
      >
        <Text style={styles.elseText}>{ranOutCopy.somethingElse}</Text>
        <ChevronRight size={22} color={colors.onPrimary} strokeWidth={2.2} />
      </PressableScale>
    </View>
  );
}

const PILL_FILL = 'rgba(255, 255, 255, 0.1)'; // a soft lift off the black card
const MUTED_ON_BLACK = 'rgba(255, 255, 255, 0.55)'; // same as the normal card's small text

const styles = StyleSheet.create({
  body: {
    gap: space.lg + 2,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
  },
  ring: {
    width: 54,
    height: 54,
    borderRadius: radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topText: {
    flex: 1,
  },
  small: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: MUTED_ON_BLACK,
  },
  question: {
    fontFamily: fonts.extraBold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.5,
    color: colors.onPrimary,
  },
  keepGoing: {
    gap: space.sm + 2,
  },
  pills: {
    flexDirection: 'row',
    gap: space.sm,
  },
  pillSlot: {
    flex: 1,
  },
  pill: {
    height: touchTarget,
    borderRadius: radius.pill,
    backgroundColor: PILL_FILL,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xs,
  },
  pillOpen: {
    backgroundColor: colors.card, // Custom, while its row is open
  },
  pillText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.onPrimary,
  },
  pillTextOpen: {
    color: colors.text,
  },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  setButton: {
    height: touchTarget,
    paddingHorizontal: space.xl,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  divider: {
    height: StyleSheet.hairlineWidth * 2,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  elseRow: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.xs,
    marginTop: -space.sm, // the design sits it close under the line
  },
  elseText: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.onPrimary,
  },
});
