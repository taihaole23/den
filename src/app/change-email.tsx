// Settings → Profile → Email → Change.
//
// Two steps on one screen, built from the sign-in pieces:
//   1. "new email."         type the new address, tap Send code.
//                           Supabase emails a 6-digit code to the NEW address only
//                           (startEmailChange in src/lib/auth.ts). Nothing has changed yet.
//   2. "check your email."  the same code boxes as sign-in. The moment the last digit is in,
//                           we check it (confirmEmailChange):
//                             right → boxes go green and hop, success buzz, the screen fades
//                                     away, and Profile says "you'll sign in with … now".
//                             wrong → boxes go red and shake, error buzz, then clear.
//
// Problems it handles, each with its own short line (changeEmailCopy in src/lib/authCopy.ts):
// that's already your email · another account has it · "wait 42s" (one email a minute) ·
// the project's emails-per-hour limit · offline · wrong or expired code · too many guesses.
//
// Back on step 2 goes to step 1 (with the email still typed, to fix a typo). Back on step 1
// closes the screen. Like Profile, this screen is see-through (src/app/_layout.tsx) and fades
// its own grey background in and out, so Profile underneath never has to re-draw.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from '../lib/haptics';

import { CodeBoxes, FOCUS_AFTER_SLIDE_MS, type CodeTone } from '../components/onboarding/CodeBoxes';
import { OnboardingHeader } from '../components/onboarding/OnboardingHeader';
import { ReadyButton } from '../components/onboarding/ReadyButton';
import { SwapText } from '../components/SwapText';
import {
  confirmEmailChange,
  EMAIL_CODE_LENGTH,
  looksLikeEmail,
  RESEND_SECONDS,
  startEmailChange,
  type ChangeEmailResult,
} from '../lib/auth';
import { changeEmailCopy, changeEmailHints, checkErrorCopy } from '../lib/authCopy';
import { formatCountdown, useCountdown } from '../lib/useCountdown';
import { useSession } from '../state/Session';
import { colors, fonts, motion, radius, shadow, space, statusColors, touchTarget, type } from '../theme';

const SCREEN_PADDING = 20;
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);
const SHAKE_THEN_CLEAR_MS = 450; // let the shake finish before the boxes empty
const CELEBRATE_MS = 650; // let the hop wave finish before closing

type Hint = { text: string; problem: boolean };

// Any "couldn't send" result → the line to show.
const sendProblem = (result: Extract<ChangeEmailResult, { ok: false }>) =>
  result.reason === 'tooSoon' ? changeEmailCopy.tooSoon(result.waitSeconds) : changeEmailCopy[result.reason];

export default function ChangeEmailScreen() {
  const { userId, email } = useSession();
  // Signed out (say, this page was open in a browser tab): the tabs know where to go.
  if (!userId) return <Redirect href="/" />;
  return <ChangeEmail currentEmail={email} />;
}

function ChangeEmail({ currentEmail }: { currentEmail: string | null }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const [step, setStep] = useState<'pick' | 'code'>('pick');
  const [newEmail, setNewEmail] = useState('');
  const [codeRound, setCodeRound] = useState(0); // a fresh code step (and countdown) each time we get there

  // ─── Opening and closing (same as Profile) ───
  const backdrop = useSharedValue(0);
  const content = useSharedValue(1);
  useEffect(() => {
    backdrop.set(withTiming(1, { duration: motion.fast }));
  }, [backdrop]);

  const closing = useRef(false);
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const go = () => (router.canGoBack() ? router.back() : router.replace('/profile'));
    content.set(withTiming(0, { duration: motion.fast }));
    backdrop.set(
      withTiming(0, { duration: motion.normal }, (finished) => {
        if (finished) scheduleOnRN(go);
      })
    );
  }, [router, content, backdrop]);

  const back = useCallback(() => (step === 'code' ? setStep('pick') : close()), [step, close]);

  // Android's back button, while this screen is the one on top.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        back();
        return true;
      });
      return () => sub.remove();
    }, [back])
  );

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));
  const contentStyle = useAnimatedStyle(() => ({ opacity: content.value }));

  return (
    <View style={styles.screen}>
      <Animated.View pointerEvents="none" style={[styles.backdrop, backdropStyle]} />
      <Animated.View style={[styles.fill, contentStyle]}>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.lg },
          ]}
          keyboardShouldPersistTaps="handled" // Send works on the first tap with the keyboard up
          showsVerticalScrollIndicator={false}
        >
          <OnboardingHeader onBack={back} />
          {step === 'pick' ? (
            <PickStep
              currentEmail={currentEmail}
              value={newEmail}
              onChange={setNewEmail}
              onSent={() => {
                setCodeRound((n) => n + 1);
                setStep('code');
              }}
            />
          ) : (
            <CodeStep key={codeRound} currentEmail={currentEmail} newEmail={newEmail.trim()} onDone={close} />
          )}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

// ─── Step 1: "new email." ───
function PickStep({
  currentEmail,
  value,
  onChange,
  onSent,
}: {
  currentEmail: string | null;
  value: string;
  onChange: (email: string) => void;
  onSent: () => void;
}) {
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ready = looksLikeEmail(value) && !sending;

  // Open the keyboard once the screen is in (focusing mid-fade can get ignored).
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), FOCUS_AFTER_SLIDE_MS);
    return () => clearTimeout(t);
  }, []);

  const send = async () => {
    if (!ready) return;
    setSending(true);
    setProblem(null);
    const result = await startEmailChange(value, currentEmail);
    setSending(false);

    if (result.ok) return onSent();
    // Unlike sign-in, "wait 42s" doesn't jump ahead to the code boxes: the code we sent a
    // moment ago might have gone to a different address than the one typed now.
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    setProblem(sendProblem(result));
  };

  return (
    <>
      <Animated.View entering={enter(0)} style={styles.titleBlock}>
        <Text style={type.title}>new email.</Text>
        <Text style={styles.subtitle}>
          You sign in with{'\n'}
          <Text style={styles.bold}>{currentEmail ?? 'your email'}</Text>
        </Text>
      </Animated.View>

      <Animated.View entering={enter(60)} style={styles.card}>
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={(text) => {
            onChange(text);
            if (problem) setProblem(null); // typing again clears the message
          }}
          onSubmitEditing={send}
          placeholder="new@school.ca"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          keyboardType="email-address"
          textContentType="emailAddress"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="send"
          editable={!sending}
          accessibilityLabel="New email address"
        />
        <ReadyButton label={sending ? 'Sending…' : 'Send code'} enabled={ready} onPress={send} />
        <SwapText style={[styles.cardHint, problem !== null && styles.problem]}>
          {problem ?? changeEmailHints.pickIdle}
        </SwapText>
      </Animated.View>
    </>
  );
}

// ─── Step 2: "check your email." ───
function CodeStep({
  currentEmail,
  newEmail,
  onDone,
}: {
  currentEmail: string | null;
  newEmail: string;
  onDone: () => void;
}) {
  const [code, setCode] = useState('');
  const [tone, setTone] = useState<CodeTone>('idle');
  const [shakeKey, setShakeKey] = useState(0);
  const [bounceKey, setBounceKey] = useState(0);
  const [hint, setHint] = useState<Hint>({ text: changeEmailHints.codeIdle, problem: false });
  const [resending, setResending] = useState(false);
  const [secondsLeft, restartCountdown] = useCountdown(RESEND_SECONDS);

  const checking = useRef(false); // stops a double-submit
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []); // leaving cancels pending steps

  const submit = async (full: string) => {
    if (checking.current) return;
    checking.current = true;
    setTone('checking');

    const result = await confirmEmailChange(newEmail, full);

    if (result.ok) {
      // The new email is live. Supabase sent a fresh session, so the email on Profile
      // updates by itself (src/state/Session.tsx), and Profile shows a toast when we're back.
      setTone('success');
      setBounceKey((n) => n + 1);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      timer.current = setTimeout(onDone, CELEBRATE_MS);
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
    if (hint.problem && next.length > 0) setHint({ text: changeEmailHints.codeIdle, problem: false });
    if (next.length === EMAIL_CODE_LENGTH) submit(next);
  };

  // Asking again sends a NEW code; the old one stops working.
  const resend = async () => {
    if (secondsLeft > 0 || resending) return;
    setResending(true);
    const result = await startEmailChange(newEmail, currentEmail);
    setResending(false);

    if (result.ok) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      restartCountdown(RESEND_SECONDS);
      setHint({ text: changeEmailHints.resent, problem: false });
    } else if (result.reason === 'tooSoon') {
      restartCountdown(result.waitSeconds);
      setHint({ text: sendProblem(result), problem: false });
    } else {
      setHint({ text: sendProblem(result), problem: true });
    }
  };

  const canResend = secondsLeft === 0 && !resending;
  const resendLabel = resending ? 'Sending…' : canResend ? 'Resend code' : `Resend code in ${formatCountdown(secondsLeft)}`;

  return (
    <>
      <Animated.View entering={enter(0)} style={styles.titleBlock}>
        <Text style={type.title}>check your email.</Text>
        <Text style={styles.subtitle}>
          We sent a {EMAIL_CODE_LENGTH}-digit code to{'\n'}
          <Text style={styles.bold}>{newEmail}</Text>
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
        <SwapText style={[styles.hint, hint.problem && styles.problem]}>{hint.text}</SwapText>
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
    </>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1, // no background of its own: see `backdrop`
  },
  fill: {
    flex: 1,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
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
  bold: {
    fontFamily: fonts.bold,
    color: colors.text,
  },
  card: {
    marginTop: space.xl,
    backgroundColor: colors.card,
    borderRadius: radius.cardLg,
    padding: space.lg + 4,
    gap: space.md + 2,
    ...shadow.card,
  },
  input: {
    height: 60,
    borderRadius: radius.pill,
    backgroundColor: colors.background,
    paddingHorizontal: space.xl,
    fontFamily: fonts.semiBold,
    fontSize: 17,
    color: colors.text,
  },
  cardHint: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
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
  problem: {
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
