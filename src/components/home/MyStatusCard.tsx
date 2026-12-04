// The black card showing MY status, with a white "Change" pill.
//
//   ┌────────────────────────────────────────┐
//   │ (📖)  Maya, you're                      │
//   │   (M) studying              [ Change ] │
//   │       until 11:00 pm                    │
//   └────────────────────────────────────────┘
//
// (M) is my avatar: my initial in the colour I picked during onboarding,
// tucked onto the corner of the status circle.
//
// When my status changes, the circle fades to the new colour and the words
// swap with a little fade instead of snapping.

import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { Person } from '../../data/mock';
import { statusPhrases } from '../../lib/statusCopy';
import { avatarColors, colors, fonts, radius, shadow, space, statusColors, touchTarget } from '../../theme';
import { PressableScale } from '../PressableScale';
import { statusIcons } from '../statusIcons';
import { SwapText } from '../SwapText';

type Props = {
  me: Person;
  onChange: () => void;
};

export function MyStatusCard({ me, onChange }: Props) {
  const c = statusColors[me.status];
  const Icon = statusIcons[me.status];
  const phrase = statusPhrases[me.status];
  const avatar = avatarColors[me.color];
  const initial = Array.from(me.name)[0]?.toUpperCase() ?? '?'; // Array.from keeps emoji whole

  return (
    <View style={styles.card}>
      {/* A CSS-style transition (Reanimated 4): the colour fades whenever it changes. */}
      <Animated.View
        style={[
          styles.iconCircle,
          { backgroundColor: c.tagBg, transitionProperty: 'backgroundColor', transitionDuration: 250 },
        ]}
      >
        <Icon size={26} color={c.tagText} strokeWidth={2.2} />

        <Animated.View
          style={[
            styles.avatar,
            { backgroundColor: avatar.bg, transitionProperty: 'backgroundColor', transitionDuration: 250 },
          ]}
          accessible
          accessibilityLabel={`${me.name}, your avatar`}
        >
          <Text style={[styles.avatarText, { color: avatar.text }]}>{initial}</Text>
        </Animated.View>
      </Animated.View>

      <View style={styles.text}>
        <SwapText style={styles.small} numberOfLines={1}>{`${me.name}, ${phrase.you}`}</SwapText>
        <SwapText style={styles.status} numberOfLines={1}>{phrase.word}</SwapText>
        <SwapText style={styles.small} numberOfLines={1}>{me.note}</SwapText>
      </View>

      <PressableScale
        onPress={onChange}
        style={styles.changeButton}
        accessibilityRole="button"
        accessibilityLabel="Change your status"
      >
        <Text style={styles.changeText}>Change</Text>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    padding: space.lg + 2,
    borderRadius: radius.cardLg,
    backgroundColor: colors.primary,
    ...shadow.floating,
  },
  iconCircle: {
    width: 54,
    height: 54,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.primary, // same as the card, so it looks cut out
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: fonts.extraBold,
    fontSize: 12,
    lineHeight: 15,
  },
  text: {
    flex: 1,
  },
  small: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.55)', // muted text, but readable on black
  },
  status: {
    fontFamily: fonts.extraBold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.5,
    color: colors.onPrimary,
  },
  changeButton: {
    height: touchTarget,
    paddingHorizontal: space.lg + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  changeText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
});
