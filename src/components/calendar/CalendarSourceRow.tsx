// One phone calendar on Profile → Calendar:
//
//   ●  Classes                     Shared · titles  ›
//
// The dot is the calendar's own colour (from the phone). Tapping opens ModeSheet.

import { StyleSheet, View } from 'react-native';

import type { SourceSetting } from '../../lib/calendar/merge';
import { modeLabel } from '../../lib/calendarCopy';
import { radius, space } from '../../theme';
import { Row } from '../settings/SettingsList';

export function CalendarSourceRow({ source, onPress }: { source: SourceSetting; onPress?: () => void }) {
  return (
    <Row
      title={source.name}
      value={modeLabel(source.mode)}
      leading={<View style={[styles.dot, { backgroundColor: source.color }]} />}
      onPress={onPress}
      chevron={!!onPress}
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
