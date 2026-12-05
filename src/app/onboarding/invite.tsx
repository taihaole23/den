// Onboarding, last screen (after "name your suite."): "Suite 4B is live."
//
//   "<your suite's name> is live."
//   [ QR + code + Copy, Share, In the suite ]   ← InvitePanel, with the real code
//
//            I'll invite them later
//
// The suite exists now, so there's no going back into setup: the back arrow goes Home too.

import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { InvitePanel } from '../../components/invite/InvitePanel';
import { OnboardingHeader } from '../../components/onboarding/OnboardingHeader';
import { PressableScale } from '../../components/PressableScale';
import { useMyProfile } from '../../state/MyStatus';
import { useSuite } from '../../state/Suite';
import { colors, fonts, motion, space, touchTarget, type } from '../../theme';

const SCREEN_PADDING = 20;
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

export default function InviteScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { me } = useMyProfile();
  const { suite } = useSuite(); // just created on the step before

  // Replace, so "back" from Home doesn't land in onboarding.
  const finish = () => router.replace('/');

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.md },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <OnboardingHeader onBack={finish} />

      <Animated.View entering={enter(0)} style={styles.titleBlock}>
        <Text style={type.title}>{suite.name} is live.</Text>
        <Text style={styles.subtitle}>Now round up the roommates.</Text>
      </Animated.View>

      <View style={styles.panel}>
        <InvitePanel suite={suite} members={[me]} emptySeats={2} note="just you so far…" />
      </View>

      <View style={styles.spacer} />

      <Animated.View entering={enter(240)}>
        <PressableScale
          style={styles.laterButton}
          onPress={finish}
          haptic={false}
          accessibilityRole="button"
          accessibilityLabel="I'll invite them later"
        >
          <Text style={styles.laterText}>I&apos;ll invite them later</Text>
        </PressableScale>
      </Animated.View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: SCREEN_PADDING,
  },
  titleBlock: {
    marginTop: space.xl + 4,
    gap: space.sm,
  },
  subtitle: {
    ...type.bodyLarge,
    color: colors.textMuted,
  },
  panel: {
    marginTop: space.xl,
  },
  spacer: {
    flexGrow: 1,
    minHeight: space.xl,
  },
  laterButton: {
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  laterText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.textMuted,
  },
});
