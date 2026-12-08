// Sign-in, part 2: "check your email."
//
//   [4][7][1][_][ ][ ]      ← CodeBoxes: type, paste, or let the phone fill it in
//   Can't find it? Check your spam folder.
//   Resend code in 0:42     ← Supabase allows one email a minute
//
// No button: the moment the last digit is in, we ask Supabase if it's right.
//   right → boxes go green and hop, success buzz, then on to wherever you're up to
//           (src/state/startRoute.ts): Profile, Find your suite, or straight Home
//   wrong → boxes go red and shake, error buzz, then clear for another go

import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from '../../lib/haptics';

import { CodeBoxes, type CodeTone } from '../../components/onboarding/CodeBoxes';
import { OnboardingHeader } from '../../components/onboarding/OnboardingHeader';
import { SwapText } from '../../components/SwapText';
import { checkCode, EMAIL_CODE_LENGTH, RESEND_SECONDS, sendCode } from '../../lib/auth';
import { checkErrorCopy, sendErrorCopy } from '../../lib/authCopy';
import { useStartRoute } from '../../state/startRoute';
import { colors, fonts, motion, space, statusColors, touchTarget, type } from '../../theme';

const SCREEN_PADDING = 20;
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

const IDLE_HINT = "Can't find it? Check your spam folder.";
const RESENT_HINT = 'Fresh code on its way. Check your inbox.';
const SHAKE_THEN_CLEAR_MS = 450; // let the shake finish before the boxes empty
const CELEBRATE_MS = 650; // let the hop wave finish before moving on

type Hint = { text: string; problem: boolean };

export default function CodeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ email: string; wait?: string }>();
  const email = params.email ?? '';
  const start = useStartRoute();

  const [code, setCode] = useState('');
  const [tone, setTone] = useState<CodeTone>('idle');
  const [shakeKey, setShakeKey] = useState(0);
  const [bounceKey, setBounceKey] = useState(0);
  const [hint, setHint] = useState<Hint>({ text: IDLE_HINT, problem: false });
  const [resending, setResending] = useState(false);
  const [celebrated, setCelebrated] = useState(false); // has the green hop finished?

  // Counts down to when you're next allowed to ask for a code. Usually 60s, but if
  // the email screen was told "wait 42 seconds", we start from that instead.
  const [secondsLeft, restartCountdown] = useCountdown(Number(params.wait) || RESEND_SECONDS);

  const checking = useRef(false); // stops a double-submit
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []); // leaving the screen cancels pending steps

  // Signed in: once the hop has finished AND the app knows where you're up to
  // (it loads your profile and suite by itself after sign-in), move on.
  // Whichever takes longer decides when. '/onboarding' means the sign-in hasn't
  // reached the rest of the app yet, so keep waiting a moment.
  const next = start.loading ? null : start.href;
  const moved = useRef(false);
  useEffect(() => {
    if (!celebrated || !next || next === '/onboarding' || moved.current) return;
    moved.current = true;
    // replace, so "back" doesn't land on a used-up code screen.
    router.replace(next);
  }, [celebrated, next, router]);

  const submit = async (full: string) => {
    if (checking.current) return;
    checking.current = true;
    setTone('checking');

    const result = await checkCode(email, full);

    if (result.ok) {
      setTone('success');
      setBounceKey((n) => n + 1);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

      timer.current = setTimeout(() => setCelebrated(true), CELEBRATE_MS); // the effect above moves on
      return;
    }

    setTone('error');
    setShakeKey((n) => n + 1);
    setHint({ text: checkErrorCopy[result.reason], problem: true });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    timer.current = setTimeout(() => {
      setCode('');
      setTone('idle');
      checking.current = false;
    }, SHAKE_THEN_CLEAR_MS);
  };

  const changeCode = (next: string) => {
    setCode(next);
    if (hint.problem && next.length > 0) setHint({ text: IDLE_HINT, problem: false }); // typing again calms it down
    if (next.length === EMAIL_CODE_LENGTH) submit(next);
  };

  const resend = async () => {
    if (secondsLeft > 0 || resending) return;
    setResending(true);
    const result = await sendCode(email);
    setResending(false);

    if (result.ok) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      restartCountdown(RESEND_SECONDS);
      setHint({ text: RESENT_HINT, problem: false });
    } else if (result.reason === 'tooSoon') {
      restartCountdown(result.waitSeconds);
      setHint({ text: sendErrorCopy.tooSoon, problem: false });
    } else {
      setHint({ text: sendErrorCopy[result.reason], problem: true });
    }
  };

  const canResend = secondsLeft === 0 && !resending;
  const resendLabel = resending
    ? 'Sending…'
    : canResend
      ? 'Resend code'
      : `Resend code in ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.lg },
      ]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <OnboardingHeader />

      <Animated.View entering={enter(0)} style={styles.titleBlock}>
        <Text style={type.title}>check your email.</Text>
        <Text style={styles.subtitle}>
          We sent a {EMAIL_CODE_LENGTH}-digit code to{'\n'}
          <Text style={styles.email}>{email}</Text>
        </Text>
      </Animated.View>

      <Animated.View entering={enter(60)} style={styles.boxes}>
        <CodeBoxes
          length={EMAIL_CODE_LENGTH}
          value={code}
          onChange={changeCode}
          tone={tone}
          shakeKey={shakeKey}
          bounceKey={bounceKey}
          disabled={tone === 'checking' || tone === 'success'}
        />
        <SwapText style={[styles.hint, hint.problem && styles.hintProblem]}>{hint.text}</SwapText>
      </Animated.View>

      <Animated.View entering={enter(120)}>
        <Pressable
          onPress={resend}
          disabled={!canResend}
          style={styles.resendRow}
          accessibilityRole="button"
          accessibilityLabel={resendLabel}
          accessibilityState={{ disabled: !canResend }}
        >
          <Text style={[styles.resendText, canResend && styles.resendReady]}>{resendLabel}</Text>
        </Pressable>
      </Animated.View>
    </ScrollView>
  );
}

// A countdown in whole seconds: [secondsLeft, restart(seconds)].
// It works from "ends at" times instead of subtracting 1 every second,
// so it stays right even if the phone paused the app for a while.
function useCountdown(startSeconds: number) {
  const [endsAt, setEndsAt] = useState(() => Date.now() + startSeconds * 1000);
  const [now, setNow] = useState(() => Date.now());
  const secondsLeft = Math.max(0, Math.ceil((endsAt - now) / 1000));

  useEffect(() => {
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= endsAt) clearInterval(id); // reached 0: stop ticking
    }, 250);
    return () => clearInterval(id);
  }, [endsAt]);

  const restart = (seconds: number) => {
    const t = Date.now();
    setNow(t);
    setEndsAt(t + seconds * 1000);
  };

  return [secondsLeft, restart] as const;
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
  email: {
    fontFamily: fonts.bold,
    color: colors.text,
  },
  boxes: {
    marginTop: space.xxl,
    gap: space.lg,
  },
  hint: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
    textAlign: 'center',
  },
  hintProblem: {
    color: statusColors.hang.tagText,
  },
  resendRow: {
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.md,
  },
  resendText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'], // digits all the same width, so the timer doesn't jiggle
  },
  resendReady: {
    fontFamily: fonts.bold,
    color: colors.text,
    textDecorationLine: 'underline',
  },
});
