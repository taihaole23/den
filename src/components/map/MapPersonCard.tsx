// The card that rises above the avatar row when you pick someone:
//   (P)  Priya  ( ● Guests over )
//        at home · 1 min ago
// Your own card also gets a button on the right that opens Settings → Location sharing, the one
// place where you choose Precise, Approximate or Off.
// It slides in from below; picking someone else cross-fades to their card
// (the screen gives each person's card its own `key`).

import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOutDown } from 'react-native-reanimated';

import type { MapPerson } from '../../data/mockMap';
import { colors, fonts, motion, radius, shadow, space } from '../../theme';
import { Avatar } from '../Avatar';
import { PressableScale } from '../PressableScale';
import { StatusPill } from '../StatusPill';

// Plain presets only (see the note in components/roommate/TomorrowCard.tsx);
// on web, layout animations need a bezier easing, not Easing.out(...).
const enter = FadeInDown.duration(motion.normal).easing(Easing.bezier(0.33, 1, 0.68, 1));
const leave = FadeOutDown.duration(motion.fast);

type Props = {
  person: MapPerson;
  line: string; // "at home · 1 min ago"
  bottom: number; // distance from the bottom of the screen
  action?: { label: string; main: boolean; onPress: () => void }; // only on your own card. main = black
};

export function MapPersonCard({ person, line, bottom, action }: Props) {
  return (
    <Animated.View entering={enter} exiting={leave} style={[styles.card, { bottom }]}>
      <Avatar person={person} size={46} letterSize={18} />
      <View style={styles.text}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>
            {person.name}
          </Text>
          {person.status && <StatusPill status={person.status} />}
        </View>
        <Text style={styles.line}>{line}</Text>
      </View>
      {action && (
        <PressableScale
          onPress={action.onPress}
          accessibilityRole="button"
          accessibilityLabel={`${action.label}: location sharing`}
          style={[styles.button, action.main && styles.buttonMain]}
        >
          <Text style={[styles.buttonText, action.main && styles.buttonTextMain]}>{action.label}</Text>
        </PressableScale>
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
  button: {
    minHeight: 44,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonMain: {
    backgroundColor: colors.primary,
  },
  buttonText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  buttonTextMain: {
    color: colors.onPrimary,
  },
});
