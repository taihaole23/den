// Making a plan, step 2: when. A strip of seven days, that day as a calendar (DayCalendar), who
// it clashes with, and the button that asks everyone.
//
//   (‹) when's good?
//       Tap an open spot for Dinner
//   [Today][Wed][Thu][Fri][Sat][Sun][Mon]
//   ┌ calendar ─────────────────────────┐
//   ● Sam has Chem lab until 8:00.          ← only a heads-up: it never stops you
//   (        Ask Jordan and Sam        )

import { StyleSheet, Text, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { ChevronLeft } from 'lucide-react-native';

import { moreClashes, newPlanCopy as copy } from '../../lib/planCopy';
import { clashLines, dayStart, endOf, hasRoom, hourOf, isClear, isSameDay, moveTime } from '../../lib/plans/pick';
import { pressed } from '../../lib/pressed';
import { colors, fonts, radius, space, statusColors, touchTarget, type } from '../../theme';
import { PressableScale } from '../PressableScale';
import { DayCalendar } from './DayCalendar';
import type { Column, PlanTime } from './DayCalendar';

const DAYS = 7;
const MAX_LINES = 2; // more clashes than this become "And 3 more."

type Props = {
  columns: Column[];
  title: string;
  hint: string;
  start: Date;
  length: number;
  now: Date;
  onChange: (time: PlanTime) => void;
  onBack: () => void;
  button: string;
  busy: boolean;
  problem: string | null;
  onSend: () => void;
};

export function WhenStep({ columns, title, hint, start, length, now, onChange, onBack, button, busy, problem, onSend }: Props) {
  const days = Array.from({ length: DAYS }, (_, i) => dayStart(now, i));
  return (
    <View style={styles.fill}>
      <View style={styles.header}>
        <PressableScale onPress={onBack} style={styles.back} accessibilityRole="button" accessibilityLabel={copy.back}>
          <ChevronLeft size={24} color={colors.text} strokeWidth={2.3} />
        </PressableScale>
        <View style={styles.fill}>
          <Text style={styles.title} accessibilityRole="header">
            {copy.whenTitle}
          </Text>
          <Text style={styles.hint} numberOfLines={1} accessibilityLiveRegion="polite">
            {hint}
          </Text>
        </View>
      </View>

      <View style={styles.days}>
        {days.map((day, i) => (
          <DayButton
            key={+day}
            day={day}
            isToday={i === 0}
            selected={isSameDay(day, start)}
            disabled={!hasRoom(day, now)}
            onPress={() => onChange(moveTime(day, hourOf(start), length, now))}
          />
        ))}
      </View>

      <DayCalendar columns={columns} title={title} start={start} length={length} now={now} onChange={onChange} />

      <Fit columns={columns} start={start} length={length} problem={problem} />

      <PressableScale
        onPress={onSend}
        disabled={busy}
        style={[styles.button, busy && styles.busy]}
        accessibilityRole="button"
        accessibilityLabel={button}
        accessibilityState={{ busy, disabled: busy }}
      >
        <Text style={type.button} numberOfLines={1}>
          {button}
        </Text>
      </PressableScale>
    </View>
  );
}

type DayProps = { day: Date; isToday: boolean; selected: boolean; disabled: boolean; onPress: () => void };

function DayButton({ day, isToday, selected, disabled, onPress }: DayProps) {
  const duration = useReducedMotion() ? 0 : 180;
  return (
    <View style={styles.fill}>
      <PressableScale
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`${isToday ? 'Today' : day.toLocaleDateString('en', { weekday: 'long' })} ${day.getDate()}`}
        {...pressed(selected, disabled)}
      >
        <Animated.View
          style={[
            styles.day,
            disabled && styles.dayOver,
            { backgroundColor: selected ? colors.primary : colors.card, transitionProperty: 'backgroundColor', transitionDuration: duration },
          ]}
        >
          <Text style={[styles.dayName, selected && styles.dayOn]} numberOfLines={1}>
            {isToday ? 'Today' : day.toLocaleDateString('en', { weekday: 'short' })}
          </Text>
          <Text style={[styles.dayNumber, selected && styles.dayOn]}>{day.getDate()}</Text>
        </Animated.View>
      </PressableScale>
    </View>
  );
}

// Always two lines tall, so the calendar doesn't change size under your finger.
function Fit({ columns, start, length, problem }: { columns: Column[]; start: Date; length: number; problem: string | null }) {
  let lines: string[];
  let dot: string = statusColors.studying.dot;
  if (problem) {
    lines = [problem];
    dot = statusColors.hang.dot;
  } else if (columns.some((c) => c.loading)) {
    lines = [copy.checking];
    dot = colors.hairline;
  } else {
    const end = endOf(start, length);
    lines = clashLines(columns, start, end);
    if (isClear(columns, start, end)) dot = statusColors.home.dot;
    if (lines.length > MAX_LINES) lines = [...lines.slice(0, MAX_LINES - 1), moreClashes(lines.length - MAX_LINES + 1)];
  }
  return (
    <View style={styles.fit} accessibilityLiveRegion="polite" accessibilityRole={problem ? 'alert' : undefined}>
      {lines.map((line, i) => (
        <View key={i} style={styles.fitRow}>
          <View style={[styles.dot, { backgroundColor: dot }]} />
          <Text style={[styles.fitText, problem !== null && styles.problem]} numberOfLines={lines.length === 1 ? 2 : 1}>
            {line}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  back: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.card,
  },
  title: {
    ...type.title,
    fontSize: 28,
    lineHeight: 32,
  },
  hint: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    lineHeight: 21,
    color: colors.textMuted,
  },
  days: {
    flexDirection: 'row',
    gap: 5,
    marginTop: space.md + 2,
  },
  day: {
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  dayOver: {
    opacity: 0.4,
  },
  dayName: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textMuted,
  },
  dayNumber: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 22,
    color: colors.text,
  },
  dayOn: {
    color: colors.onPrimary,
  },
  fit: {
    minHeight: 64,
    justifyContent: 'center',
    paddingHorizontal: space.xs,
  },
  fitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
  },
  fitText: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  problem: {
    color: statusColors.hang.tagText,
  },
  button: {
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  busy: {
    opacity: 0.6,
  },
});
