// Sign-in, part 1: "what's your email."
// Type your email, tap Send code, and Supabase emails you a 6-digit code.
// Then the code screen (code.tsx) takes over.
//
// Both "Continue with email" and "Already in a suite? Sign in" come here.
// `returning=1` means the second one: it only changes the words on this screen. Where
// you go after the code depends on your account (src/state/startRoute.ts).

import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from '../../lib/haptics';

import { FOCUS_AFTER_SLIDE_MS } from '../../components/onboarding/CodeBoxes';
import { OnboardingHeader } from '../../components/onboarding/OnboardingHeader';
import { ReadyButton } from '../../components/onboarding/ReadyButton';
import { SwapText } from '../../components/SwapText';
import { EMAIL_CODE_LENGTH, looksLikeEmail, sendCode } from '../../lib/auth';
import { sendErrorCopy } from '../../lib/authCopy';
import { colors, fonts, motion, radius, shadow, space, statusColors, type } from '../../theme';

const SCREEN_PADDING = 20;
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);
const IDLE_HINT = `We'll email you a ${EMAIL_CODE_LENGTH}-digit code. No passwords to forget.`;

export default function EmailScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { returning } = useLocalSearchParams<{ returning?: string }>();
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null); // friendly error, if any
  const ready = looksLikeEmail(email) && !sending;

  // Open the keyboard once the screen has slid in (focusing mid-slide gets ignored).
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), FOCUS_AFTER_SLIDE_MS);
    return () => clearTimeout(t);
  }, []);

  const goToCode = (wait?: number) =>
    router.push({
      pathname: '/onboarding/code',
      params: { email: email.trim(), ...(wait ? { wait: String(wait) } : {}) },
    });

  const send = async () => {
    if (!ready) return;
    setSending(true);
    setProblem(null);
    const result = await sendCode(email);
    setSending(false);

    if (result.ok) {
      goToCode();
    } else if (result.reason === 'tooSoon') {
      // We sent one less than a minute ago. That code still works, so go enter it.
      goToCode(result.waitSeconds);
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      setProblem(sendErrorCopy[result.reason]);
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.lg },
      ]}
      keyboardShouldPersistTaps="handled" // so Send works on the first tap with the keyboard up
      showsVerticalScrollIndicator={false}
    >
      <OnboardingHeader />

      <Animated.View entering={enter(0)} style={styles.titleBlock}>
        <Text style={type.title}>{returning ? 'welcome back.' : "what's your email."}</Text>
        <Text style={styles.subtitle}>
          {returning ? "Pop in your email and we'll send you a code." : "We'll use it to sign you in."}
        </Text>
      </Animated.View>

      <Animated.View entering={enter(60)} style={styles.card}>
        <TextInput
          ref={inputRef}
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            if (problem) setProblem(null); // typing again clears the message
          }}
          onSubmitEditing={send}
          placeholder="you@school.ca"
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
          accessibilityLabel="Email address"
        />

        <ReadyButton label={sending ? 'Sending…' : 'Send code'} enabled={ready} onPress={send} />

        <SwapText style={[styles.hint, problem !== null && styles.hintProblem]}>{problem ?? IDLE_HINT}</SwapText>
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
  hint: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
  hintProblem: {
    color: statusColors.hang.tagText,
  },
});
