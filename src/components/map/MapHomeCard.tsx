// The card about the suite's home spot (Map step 5). Same place and look as MapPersonCard:
//   [⌂]  unit 4b                        ( Move )   ← tapped the home pin (Move: owner only)
//        the suite's home base
//   [⌂]  no home spot yet.              ( Set it ) ← owner, before there is one
//        pin your building so the map…
// Slides in from below; the screen gives each kind its own `key`, so they cross-fade.

import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOutDown } from 'react-native-reanimated';

import { colors, fonts, motion, radius, shadow, space } from '../../theme';
import { PressableScale } from '../PressableScale';
import { HomeMark } from './MapPin';

// Plain presets only, with a bezier easing on web (see MapPersonCard.tsx).
const enter = FadeInDown.duration(motion.normal).easing(Easing.bezier(0.33, 1, 0.68, 1));
const leave = FadeOutDown.duration(motion.fast);

type Props = {
  title: string;
  line: string;
  bottom: number; // distance from the bottom of the screen
  action?: { label: string; onPress: () => void };
};

export function MapHomeCard({ title, line, bottom, action }: Props) {
  return (
    <Animated.View entering={enter} exiting={leave} style={[styles.card, { bottom }]}>
      <HomeMark />
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.line}>{line}</Text>
      </View>
      {action && (
        <PressableScale
          onPress={action.onPress}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          style={styles.button}
        >
          <Text style={styles.buttonText}>{action.label}</Text>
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
  title: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 22,
    color: colors.text,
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
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.onPrimary,
  },
});
