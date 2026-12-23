// Onboarding step 0: Welcome. "your suite, in sync."
// "Continue with email" goes to the email-code sign-in (email.tsx → code.tsx), for new and
// returning people alike.
// "Continue with Google" signs in right here (signInWithGoogle in src/lib/auth.ts):
//   phone → Android's account sheet pops up over this screen
//   web   → the page goes to Google and comes back here, signed in
// Either way, once you're in we move on like the code screen does: Profile, Find your suite,
// or straight Home (src/state/startRoute.ts). Backing out of Google just leaves you here.
// The small line under the buttons is how people agree to the terms (Google Play wants that
// before anyone can post a name, photo, plan...). Don't remove it.

import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { Mail } from 'lucide-react-native';
import * as Haptics from '../../lib/haptics';

import { FloatingPills } from '../../components/onboarding/FloatingPills';
import { Wordmark } from '../../components/onboarding/Wordmark';
import { PressableScale } from '../../components/PressableScale';
import { SwapText } from '../../components/SwapText';
import { finishGoogleRedirect, signInWithGoogle, type GoogleResult } from '../../lib/auth';
import { googleErrorCopy } from '../../lib/authCopy';
import { PRIVACY_URL, TERMS_URL, openPage } from '../../lib/support';
import { useLoopClock } from '../../lib/useLoopClock';
import { useStartRoute } from '../../state/startRoute';
import { colors, fonts, motion, radius, shadow, space, statusColors, type } from '../../theme';

const SCREEN_PADDING = 20;
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

export default function WelcomeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const clock = useLoopClock(); // drives the floating pills and the wordmark dot
  const start = useStartRoute();

  const [googleBusy, setGoogleBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(false); // signed in with Google on this screen
  const [problem, setProblem] = useState<string | null>(null); // friendly error, if any
  const busy = useRef(false); // ignores double taps (state updates are a frame too slow)

  const handleGoogle = useCallback((result: GoogleResult) => {
    if (result.ok) {
      if (result.via === 'here') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setSignedIn(true); // stay "busy" until the effect below moves on
      }
      return; // 'redirect': the page is leaving for Google, so stay busy
    }
    if (result.reason === 'busy') return; // the first tap's sign-in is still going
    busy.current = false;
    setGoogleBusy(false);
    if (result.reason === 'cancelled') return; // changed your mind: not an error, say nothing
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    setProblem(googleErrorCopy[result.reason]);
  }, []);

  const startWithGoogle = async () => {
    if (busy.current) return;
    busy.current = true;
    setGoogleBusy(true);
    setProblem(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    handleGoogle(await signInWithGoogle());
  };

  // New or returning, it's the same email code; where you land depends on your account.
  const startWithEmail = () => {
    if (busy.current) return; // a Google sign-in is under way
    router.push('/onboarding/email');
  };

  // Web: did we just come back from Google? (Always "no" on a phone.)
  useEffect(() => {
    let alive = true;
    finishGoogleRedirect().then((result) => {
      if (!alive || !result) return;
      // Tidy "?error=access_denied&…" out of the address bar, so a reload doesn't repeat it.
      if (!result.ok) router.setParams({ error: undefined, error_code: undefined, error_description: undefined });
      busy.current = true;
      setGoogleBusy(true);
      handleGoogle(result);
    });
    return () => {
      alive = false;
    };
  }, [handleGoogle, router]);

  // Web: pressing the browser's back button on Google's page can bring this page back
  // exactly as it was left (the "back/forward cache"), spinner and all. Reset it.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      busy.current = false;
      setGoogleBusy(false);
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  // Signed in: once the app knows where you're up to (it loads your profile and suite by
  // itself after sign-in), move on. '/onboarding' = the sign-in hasn't reached the rest of
  // the app yet, so keep waiting a moment. Same rule as the email code screen.
  const next = start.loading ? null : start.href;
  const moved = useRef(false);
  useEffect(() => {
    if (!signedIn || !next || next === '/onboarding' || moved.current) return;
    moved.current = true;
    router.replace(next); // replace, so "back" doesn't land on Welcome while signed in
  }, [signedIn, next, router]);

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
          accessibilityLabel={googleBusy ? 'Continue with Google, signing in' : 'Continue with Google'}
          accessibilityState={{ busy: googleBusy }}
        >
          <View style={styles.markSlot}>
            {googleBusy ? (
              <Animated.View entering={FadeIn.duration(motion.normal)} key="spinner">
                <ActivityIndicator size="small" color={colors.text} />
              </Animated.View>
            ) : (
              <Animated.View entering={FadeIn.duration(motion.normal)} key="mark">
                <GoogleMark />
              </Animated.View>
            )}
          </View>
          <SwapText style={[styles.buttonText, styles.googleText]}>
            {googleBusy ? 'Signing in…' : 'Continue with Google'}
          </SwapText>
        </PressableScale>

        <PressableScale
          style={[styles.button, styles.emailButton, googleBusy && styles.dimmed]}
          onPress={startWithEmail}
          accessibilityRole="button"
          accessibilityLabel="Continue with email"
          accessibilityState={{ disabled: googleBusy }}
        >
          <Mail size={22} color={colors.onPrimary} strokeWidth={2.2} />
          <Text style={styles.buttonText}>Continue with email</Text>
        </PressableScale>

        {problem !== null && (
          <Animated.View entering={FadeIn.duration(motion.normal)} exiting={FadeOut.duration(motion.fast)}>
            <SwapText style={styles.problem}>{problem}</SwapText>
          </Animated.View>
        )}

        <Text style={styles.legal}>
          By continuing, you agree to den.&apos;s{' '}
          <Text style={styles.legalLink} accessibilityRole="link" onPress={() => openPage(TERMS_URL)}>
            terms
          </Text>{' '}
          and{' '}
          <Text style={styles.legalLink} accessibilityRole="link" onPress={() => openPage(PRIVACY_URL)}>
            privacy policy
          </Text>
          .
        </Text>
      </Animated.View>
    </ScrollView>
  );
}

// Google's own four-colour "G". Their branding rules ask for the real mark on a
// "sign in with Google" button, so this is the one splash of non-den. colour on Welcome.
function GoogleMark() {
  return (
    <Svg width={22} height={22} viewBox="0 0 48 48">
      <Path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <Path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <Path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <Path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </Svg>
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
  markSlot: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dimmed: {
    opacity: 0.5,
  },
  legal: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 20,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: space.xs,
  },
  legalLink: {
    fontFamily: fonts.bold,
    color: colors.text,
  },
  problem: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: statusColors.hang.tagText, // same "something's off" colour as the email screen
    textAlign: 'center',
    marginTop: space.xs,
  },
});
