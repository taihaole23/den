// One roommate:  (J)  Jordan              ( ● Sleeping )
//                     until 9:00 am
// The whole row shrinks slightly when pressed.
//
// On press it also measures where its avatar is on screen, so the roommate
// page can fly the avatar from right here into place.

import { useRef } from 'react';
import type { ComponentRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { Person } from '../../data/mock';
import { avatarColors, colors, fonts, radius, shadow, space } from '../../theme';
import { PressableScale } from '../PressableScale';
import type { Anchor } from './PlusMenu';
import { StatusPill } from '../StatusPill';
import { statusLabels } from '../statusIcons';

type Props = {
  person: Person;
  onPress?: (avatar: Anchor | null) => void; // where the avatar is, if it could be measured
};

export function RoommateRow({ person, onPress }: Props) {
  const avatar = avatarColors[person.color];
  const avatarRef = useRef<ComponentRef<typeof View>>(null);

  const handlePress = () => {
    if (!onPress) return;
    const node = avatarRef.current;
    if (!node) return onPress(null);
    node.measureInWindow((x, y, width, height) => onPress({ x, y, width, height }));
  };

  return (
    <PressableScale
      onPress={handlePress}
      style={styles.row}
      scaleTo={0.97} // big cards need less shrink than small buttons
      accessibilityRole="button"
      accessibilityLabel={`${person.name}, ${statusLabels[person.status]}, ${person.note}`}
    >
      {/* collapsable={false} makes sure this View really exists on Android, so it can be measured */}
      <View ref={avatarRef} collapsable={false} style={[styles.avatar, { backgroundColor: avatar.bg }]}>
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
