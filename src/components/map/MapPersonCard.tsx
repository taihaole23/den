// The card that rises above the avatar row when you pick someone:
//   (P)  Priya  ( ● Guests over )
//        at home · 1 min ago
// Your own card also gets the "share my location" switch on the right.
// It slides in from below; picking someone else cross-fades to their card
// (the screen gives each person's card its own `key`).

import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOutDown } from 'react-native-reanimated';

import type { MapPerson } from '../../data/mockMap';
import { avatarColors, colors, fonts, motion, radius, shadow, space } from '../../theme';
import { StatusPill } from '../StatusPill';
import { Toggle } from '../Toggle';

// Plain presets only (see the note in components/roommate/TomorrowCard.tsx);
// on web, layout animations need a bezier easing, not Easing.out(...).
const enter = FadeInDown.duration(motion.normal).easing(Easing.bezier(0.33, 1, 0.68, 1));
const leave = FadeOutDown.duration(motion.fast);

type Props = {
  person: MapPerson;
  line: string; // "at home · 1 min ago"
  bottom: number; // distance from the bottom of the screen
  sharingSwitch?: { value: boolean; onChange: (next: boolean) => void }; // only on your own card
};

export function MapPersonCard({ person, line, bottom, sharingSwitch }: Props) {
  const avatar = avatarColors[person.color];
  return (
    <Animated.View entering={enter} exiting={leave} style={[styles.card, { bottom }]}>
      <View style={[styles.avatar, { backgroundColor: avatar.bg }]}>
        <Text style={[styles.initial, { color: avatar.text }]}>{Array.from(person.name)[0]?.toUpperCase()}</Text>
      </View>
      <View style={styles.text}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>
            {person.name}
          </Text>
          {person.status && <StatusPill status={person.status} />}
        </View>
        <Text style={styles.line}>{line}</Text>
      </View>
      {sharingSwitch && (
        <Toggle value={sharingSwitch.value} onChange={sharingSwitch.onChange} label="Share my location" />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md + 2,
    paddingHorizontal: space.lg,
    borderRadius: radius.cardLg,
    backgroundColor: colors.card,
    ...shadow.floating,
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
    gap: 2,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 22,
    color: colors.text,
    flexShrink: 1,
  },
  line: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 20,
    color: colors.textMuted,
  },
});
