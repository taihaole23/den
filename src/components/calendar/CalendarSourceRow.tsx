// One calendar on Profile → Calendar:
//
//   ●  Classes                     Shared · titles  ›
//      Link stopped working                              ← only when there's something to say
//
// The dot is the calendar's own colour. Tapping opens ModeSheet.

import { StyleSheet, View } from 'react-native';

import type { SourceSetting } from '../../lib/calendar/merge';
import { modeLabel } from '../../lib/calendarCopy';
import { radius, space } from '../../theme';
import { Row } from '../settings/SettingsList';

type Props = { source: SourceSetting; note?: string; onPress?: () => void };

export function CalendarSourceRow({ source, note, onPress }: Props) {
  return (
    <Row
      title={source.name}
      subtitle={note}
      value={modeLabel(source.mode)}
      leading={<View style={[styles.dot, { backgroundColor: source.color }]} />}
      onPress={onPress}
      chevron={!!onPress}
      accessibilityLabel={[source.name, modeLabel(source.mode), note].filter(Boolean).join(', ')}
      accessibilityHint={onPress ? 'Choose what roommates see from this calendar' : undefined}
    />
  );
}

const styles = StyleSheet.create({
  dot: {
    width: 14,
    height: 14,
    borderRadius: radius.pill,
    marginRight: space.xs,
  },
});
