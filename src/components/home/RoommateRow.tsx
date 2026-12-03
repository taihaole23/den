// One roommate:  (J)  Jordan              ( ● Sleeping )
//                     until 9:00 am
// The whole row shrinks slightly when pressed.

import { StyleSheet, Text, View } from 'react-native';

import type { Person } from '../../data/mock';
import { avatarColors, colors, fonts, radius, shadow, space } from '../../theme';
import { PressableScale } from '../PressableScale';
import { StatusPill } from '../StatusPill';
import { statusLabels } from '../statusIcons';

type Props = {
  person: Person;
  onPress?: () => void;
};

export function RoommateRow({ person, onPress }: Props) {
  const avatar = avatarColors[person.color];

  return (
    <PressableScale
      onPress={onPress}
      style={styles.row}
      scaleTo={0.97} // big cards need less shrink than small buttons
      accessibilityRole="button"
      accessibilityLabel={`${person.name}, ${statusLabels[person.status]}, ${person.note}`}
    >
      <View style={[styles.avatar, { backgroundColor: avatar.bg }]}>
        <Text style={[styles.initial, { color: avatar.text }]}>{person.name.charAt(0)}</Text>
      </View>

      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={1}>
          {person.name}
        </Text>
        <Text style={styles.note} numberOfLines={1}>
          {person.note}
        </Text>
      </View>

      <StatusPill status={person.status} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md + 2,
    paddingVertical: space.md,
    paddingLeft: space.md + 2,
    paddingRight: space.lg,
    borderRadius: radius.cardLg,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
  },
  text: {
    flex: 1,
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 22,
    color: colors.text,
  },
  note: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 20,
    color: colors.textMuted,
  },
});
