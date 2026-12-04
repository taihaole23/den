// Onboarding step 0: Welcome. "your suite, in sync."
// "Continue with email" and "Sign in" go to the email-code sign-in (email.tsx → code.tsx).
// Google sign-in isn't real yet: that button still skips straight to the profile step.

import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Mail } from 'lucide-react-native';

import { FloatingPills } from '../../components/onboarding/FloatingPills';
import { Wordmark } from '../../components/onboarding/Wordmark';
import { PressableScale } from '../../components/PressableScale';
import { useLoopClock } from '../../lib/useLoopClock';
import { colors, fonts, motion, radius, shadow, space, touchTarget, type } from '../../theme';

const SCREEN_PADDING = 20;
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

export default function WelcomeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const clock = useLoopClock(); // drives the floating pills and the wordmark dot

  const startWithGoogle = () => router.push('/onboarding/profile'); // fake for now
  const startWithEmail = () => router.push('/onboarding/email');
  // Already in a suite: same email code, then straight into the app.
  const signIn = () => router.push({ pathname: '/onboarding/email', params: { returning: '1' } });

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.lg },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <Animated.View entering={FadeIn.duration(motion.slow)}>
        <Wordmark clock={clock} />
      </Animated.View>

      <Animated.View entering={enter(40)} style={styles.hero}>
        <FloatingPills clock={clock} />
      </Animated.View>

      <Animated.View entering={enter(120)} style={styles.copy}>
        <Text style={styles.title}>your suite,{'\n'}in sync.</Text>
        <Text style={styles.subtitle}>
          See who&apos;s home, who&apos;s asleep, and who&apos;s down to hang. No group chat spam.
        </Text>
      </Animated.View>

      {/* Pushes the buttons to the bottom on tall screens. */}
      <View style={styles.spacer} />

      <Animated.View entering={enter(200)} style={styles.buttons}>
        <PressableScale
          style={[styles.button, styles.googleButton]}
          onPress={startWithGoogle}
          accessibilityRole="button"
          accessibilityLabel="Continue with Google"
        >
          <GoogleMark />
          <Text style={[styles.buttonText, styles.googleText]}>Continue with Google</Text>
        </PressableScale>

        <PressableScale
          style={[styles.button, styles.emailButton]}
          onPress={startWithEmail}
          accessibilityRole="button"
          accessibilityLabel="Continue with email"
        >
          <Mail size={22} color={colors.onPrimary} strokeWidth={2.2} />
          <Text style={styles.buttonText}>Continue with email</Text>
        </PressableScale>
      </Animated.View>

      <Animated.View entering={enter(260)}>
        <Pressable
          onPress={signIn}
          style={styles.signInRow}
          accessibilityRole="link"
          accessibilityLabel="Already in a suite? Sign in"
        >
          <Text style={styles.signInText}>
            Already in a suite? <Text style={styles.signInLink}>Sign in</Text>
          </Text>
        </Pressable>
      </Animated.View>
    </ScrollView>
  );
}

// A simple circled "G", like the design. (The real Google logo comes with real sign-in.)
function GoogleMark() {
  return (
    <View style={styles.gCircle}>
      <Text style={styles.gLetter}>G</Text>
    </View>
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
  hero: {
    marginTop: space.lg,
  },
  copy: {
    marginTop: space.xxl,
    gap: space.md,
  },
  title: {
    ...type.title,
    fontSize: 40, // the welcome title is a touch bigger than other screens'
    lineHeight: 42,
    letterSpacing: -1.2,
  },
  subtitle: {
    ...type.bodyLarge,
    color: colors.textMuted,
  },
  spacer: {
    flexGrow: 1,
    minHeight: space.xxl,
  },
  buttons: {
    gap: space.md - 2,
  },
  button: {
    height: 56,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
  },
  googleButton: {
    backgroundColor: colors.card,
    ...shadow.card,
  },
  emailButton: {
    backgroundColor: colors.primary,
  },
  buttonText: {
    ...type.button,
    fontSize: 17,
  },
  googleText: {
    color: colors.text,
  },
  gCircle: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gLetter: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.text,
  },
  signInRow: {
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.sm,
  },
  signInText: {
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.textMuted,
  },
  signInLink: {
    fontFamily: fonts.bold,
    color: colors.text,
    textDecorationLine: 'underline',
  },
});
