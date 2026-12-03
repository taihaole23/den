// The black card showing MY status, with a white "Change" pill.
//
//   ┌────────────────────────────────────────┐
//   │ (📖)  you're                            │
//   │       studying              [ Change ] │
//   │       until 11:00 pm                    │
//   └────────────────────────────────────────┘

//
// When my status changes, the circle fades to the new colour and the words
// swap with a little fade instead of snapping.

import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { Person } from '../../data/mock';
import { statusPhrases } from '../../lib/statusCopy';
import { colors, fonts, radius, shadow, space, statusColors, touchTarget } from '../../theme';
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
      </Animated.View>

      <View style={styles.text}>
        <SwapText style={styles.small}>{phrase.you}</SwapText>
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
