// The time picker on "quiet hours.": opens under the From / Until cards.
//
//   ┌──────────────────────────────────────┐
//   │ (12) (1) (2) (3) (4) (5)             │  hour
//   │ (6)  (7) (8) (9) (10) (11)           │
//   │ [ :00 ][ :15 ][ :30 ][ :45 ]         │  minutes
//   │ [ am ][ pm ]                  Done   │
//   └──────────────────────────────────────┘
//
// Why buttons and not a scroll wheel: any time is 3 taps or fewer, every target is 44 px or
// more, it works the same on the phone and the web (a wheel needs drag handling that fights the
// page's scrolling there), and it needs no new native library, so no new build. Quiet hours don't
// need minute-by-minute precision: quarter hours are plenty.
//
// value / onChange are minutes after midnight (23:00 = 1380).

import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import * as Haptics from '../../lib/haptics';
import { colors, fonts, radius, space, touchTarget } from '../../theme';
import { PressableScale } from '../PressableScale';

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES = [0, 15, 30, 45];
const ease = { duration: 180, easing: Easing.out(Easing.quad) };

type Props = {
  value: number;
  onChange: (minutes: number) => void;
  onDone: () => void;
  label: string; // "From" / "Until", for screen readers
};

export function QuietTimePicker({ value, onChange, onDone, label }: Props) {
  const h24 = Math.floor(value / 60) % 24;
  const minute = value % 60;
  const pm = h24 >= 12;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;

  const set = (next: { h12?: number; minute?: number; pm?: boolean }) => {
    const hour12 = next.h12 ?? h12;
    const isPm = next.pm ?? pm;
    const hour = (hour12 % 12) + (isPm ? 12 : 0);
    const total = hour * 60 + (next.minute ?? minute);
    if (total === value) return;
    Haptics.selectionAsync().catch(() => {});
    onChange(total);
  };

  return (
    <View style={styles.panel}>
      <View style={styles.hours} accessibilityLabel={`${label} hour`}>
        {HOURS.map((h) => (
          <View key={h} style={styles.hourCell}>
            <Cell label={String(h)} selected={h === h12} round onPress={() => set({ h12: h })} a11y={`${h} o'clock`} />
          </View>
        ))}
      </View>
      <View style={styles.row}>
        {MINUTES.map((m) => (
          <Cell
            key={m}
            label={`:${String(m).padStart(2, '0')}`}
            selected={m === minute}
            onPress={() => set({ minute: m })}
            a11y={`${m} minutes past`}
            grow
          />
        ))}
      </View>
      <View style={styles.row}>
        <Cell label="am" selected={!pm} onPress={() => set({ pm: false })} a11y="a m" grow />
        <Cell label="pm" selected={pm} onPress={() => set({ pm: true })} a11y="p m" grow />
        <PressableScale onPress={onDone} style={styles.done} accessibilityRole="button" accessibilityLabel="Done">
          <Text style={styles.doneText}>Done</Text>
        </PressableScale>
      </View>
    </View>
  );
}

// One button: black when picked (it eases in, no bounce), grey otherwise.
function Cell({
  label,
  selected,
  onPress,
  a11y,
  round = false,
  grow = false,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  a11y: string;
  round?: boolean;
  grow?: boolean;
}) {
  const on = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    on.set(withTiming(selected ? 1 : 0, ease));
  }, [selected, on]);
  const fill = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.value, [0, 1], [colors.subtleFill, colors.primary]),
    transform: [{ scale: 1 + on.value * 0.04 }],
  }));
  const ink = useAnimatedStyle(() => ({
    color: interpolateColor(on.value, [0, 1], [colors.text, colors.onPrimary]),
  }));

  return (
    <PressableScale
      onPress={onPress}
      haptic={false} // the picker buzzes itself, only when the time really changes
      style={grow ? styles.grow : undefined}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={a11y}
    >
      <Animated.View style={[round ? styles.round : styles.pill, fill]}>
        <Animated.Text style={[styles.cellText, ink]}>{label}</Animated.Text>
      </Animated.View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: space.md,
  },
  hours: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: space.sm,
  },
  hourCell: {
    width: `${100 / 6}%`,
    alignItems: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  grow: {
    flex: 1,
  },
  round: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    height: touchTarget,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellText: {
    fontFamily: fonts.bold,
    fontSize: 16,
  },
  done: {
    minHeight: touchTarget,
    minWidth: 72,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
});
