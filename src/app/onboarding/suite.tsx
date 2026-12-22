// Onboarding step 2 of 2: "find your suite."
// (Also where you land after leaving a suite, or being removed from one. Removed → a short
// notice card under the title: "You were removed from Suite 4B." See removedFrom in Suite.tsx.)
//
//   ┌ Got an invite code? ──────────────┐
//   │ [        K 7 Q 2 M X         ]    │
//   │ [   Join suite   ]  ( ⌗ )         │   ← Join turns black once all 6 are in;
//   │                                   │     ⌗ opens the QR scanner (src/app/scan.tsx), phones only;
//   │                                   │     the website has ( Paste ) there instead
//   │ Tapped an invite link? …          │
//   └───────────────────────────────────┘
//   ─────────────── or ───────────────
//   [■ (⌂+) Start a new suite        > ]   ← name it, then the Invite screen
//
// Join asks the database (join_suite, via src/state/Suite.tsx), with a spinner meanwhile:
//   right code       → success buzz, Home
//   wrong code       → the box shakes and goes red, "doesn't ring a bell"
//   full / offline…  → a friendly line under the buttons (words in src/lib/suiteCopy.ts)
//   already in one   → "Taking you there…", then Home
//
// Paste (website) finds the code in whatever was copied, even the whole shared message, and puts
// it in the box. It doesn't join by itself.

import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from '../../lib/haptics';
import { ChevronRight, HousePlus, ScanQrCode, UserMinus } from 'lucide-react-native';

import { CODE_LENGTH, CodeInput } from '../../components/onboarding/CodeInput';
import { OnboardingHeader } from '../../components/onboarding/OnboardingHeader';
import { ReadyButton } from '../../components/onboarding/ReadyButton';
import { PressableScale } from '../../components/PressableScale';
import { SwapText } from '../../components/SwapText';
import { findInviteCode } from '../../lib/inviteLink';
import { getPlace } from '../../lib/place';
import { codeHintCopy, removedCopy, suiteErrorCopy } from '../../lib/suiteCopy';
import { pasteOnWeb } from '../../lib/webClipboard';
import { IS_WEB } from '../../lib/webMotion';
import { useSuite } from '../../state/Suite';
import { colors, fonts, motion, radius, shadow, space, statusColors, touchTarget, type } from '../../theme';

const SCREEN_PADDING = 20;
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);
const MIN_SPINNER_MS = 500; // so a fast reply doesn't just flicker the spinner
const TAKE_YOU_THERE_MS = 1400; // time to read "Taking you there…"
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// The small line under the buttons changes to explain what just happened.
// `problem` turns it red; `badCode` also turns the code box red.
type Hint = { text: string; problem: boolean; badCode?: boolean };

export default function FindSuiteScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { joinSuite, removedFrom } = useSuite();
  const [code, setCode] = useState('');
  const [idleHint] = useState<Hint>(() => ({
    text: getPlace() === 'iphone-app' ? codeHintCopy.idleIphoneApp : codeHintCopy.idle,
    problem: false,
  }));
  const [hint, setHint] = useState(idleHint);
  const [misses, setMisses] = useState(0); // goes up on each wrong code, which shakes the box
  const [joining, setJoining] = useState(false);
  const full = code.length === CODE_LENGTH;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const changeCode = (next: string) => {
    setCode(next);
    if (hint.problem) setHint(idleHint); // typing again calms it down
  };

  // Reading what's copied has to start inside the tap, so nothing comes before it (webClipboard.ts).
  const paste = async () => {
    const text = await pasteOnWeb();
    if (text === null) return setHint({ text: codeHintCopy.pasteRefused, problem: true });
    const found = findInviteCode(text);
    if (!found) return setHint({ text: codeHintCopy.nothingToPaste, problem: true });
    setCode(found);
    setHint(idleHint);
  };

  const join = async () => {
    if (!full || joining) return;
    setJoining(true);
    const [result] = await Promise.all([joinSuite(code), wait(MIN_SPINNER_MS)]);

    if (result.ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.replace('/'); // replace, so "back" from Home doesn't land in onboarding
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    if (result.reason === 'alreadyInSuite') {
      setHint({ text: suiteErrorCopy.alreadyInSuite(result.suite?.name ?? null), problem: false });
      timer.current = setTimeout(() => router.replace('/'), TAKE_YOU_THERE_MS);
      return; // keep the spinner: we're on our way
    }
    if (result.reason === 'badCode') setMisses((n) => n + 1); // shake
    setHint({ text: suiteErrorCopy[result.reason], problem: true, badCode: result.reason === 'badCode' });
    setJoining(false);
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.lg },
      ]}
      keyboardShouldPersistTaps="handled" // so Join works on the first tap with the keyboard up
      showsVerticalScrollIndicator={false}
    >
      <OnboardingHeader step={1} count={2} />

      <Animated.View entering={enter(0)} style={styles.titleBlock}>
        <Text style={type.title}>find your suite.</Text>
        <Text style={styles.subtitle}>Join your roommates, or be the one who sets it up.</Text>
      </Animated.View>

      {/* ─── Just removed from a suite? ─── */}
      {removedFrom ? (
        <Animated.View entering={enter(30)} style={styles.removedCard} accessibilityRole="alert">
          <View style={styles.removedIcon}>
            <UserMinus size={22} color={statusColors.hang.tagText} strokeWidth={2.2} />
          </View>
          <View style={styles.removedText}>
            <Text style={styles.removedTitle}>{removedCopy.title(removedFrom)}</Text>
            <Text style={styles.removedLine}>{removedCopy.line}</Text>
          </View>
        </Animated.View>
      ) : null}

      {/* ─── Join with a code ─── */}
      <Animated.View entering={enter(60)} style={styles.card}>
        <Text style={styles.cardTitle}>Got an invite code?</Text>

        <CodeInput
          value={code}
          onChange={changeCode}
          onSubmit={join}
          shakeKey={misses}
          error={hint.badCode === true}
        />

        <View style={styles.joinRow}>
          <View style={styles.joinButton}>
            <ReadyButton label="Join suite" enabled={full} busy={joining} onPress={join} />
          </View>
          {/* No scanner on web: a laptop camera is no way to scan a code. Paste goes there instead. */}
          {IS_WEB ? (
            <PressableScale
              style={styles.pasteButton}
              onPress={paste}
              disabled={joining}
              accessibilityRole="button"
              accessibilityLabel="Paste the code"
            >
              <Text style={styles.pasteText}>{codeHintCopy.paste}</Text>
            </PressableScale>
          ) : (
            <PressableScale
              style={styles.scanButton}
              onPress={() => router.push('/scan')}
              accessibilityRole="button"
              accessibilityLabel="Scan a QR code"
            >
              <ScanQrCode size={24} color={colors.text} strokeWidth={2.2} />
            </PressableScale>
          )}
        </View>

        <SwapText style={[styles.hint, hint.problem && styles.hintWrong]}>{hint.text}</SwapText>
      </Animated.View>

      {/* ─── or ─── */}
      <Animated.View entering={enter(120)} style={styles.orRow}>
        <View style={styles.orLine} />
        <Text style={styles.orText}>or</Text>
        <View style={styles.orLine} />
      </Animated.View>

      {/* ─── Start a new one ─── */}
      <Animated.View entering={enter(180)}>
        <PressableScale
          style={styles.startCard}
          onPress={() => router.push('/onboarding/name-suite')}
          accessibilityRole="button"
          accessibilityLabel="Start a new suite. You'll get a code to share."
        >
          <View style={styles.startIcon}>
            <HousePlus size={26} color={statusColors.home.tagText} strokeWidth={2.2} />
          </View>
          <View style={styles.startText}>
            <Text style={styles.startTitle}>Start a new suite</Text>
            <Text style={styles.startSubtitle}>You&apos;ll get a code to share</Text>
          </View>
          <ChevronRight size={24} color={colors.onPrimary} strokeWidth={2.4} />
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
  removedCard: {
    marginTop: space.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.cardLg,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  removedIcon: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.pill,
    backgroundColor: statusColors.hang.tagBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removedText: {
    flex: 1,
    gap: 2,
  },
  removedTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  removedLine: {
    fontFamily: fonts.medium,
    fontSize: 15,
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
  cardTitle: {
    ...type.heading,
    fontFamily: fonts.extraBold,
    fontSize: 18,
  },
  joinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  joinButton: {
    flex: 1,
  },
  scanButton: {
    width: 56, // same height as Join
    height: 56,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pasteButton: {
    height: 56, // same height as Join
    paddingHorizontal: space.xl,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pasteText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  hint: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
  hintWrong: {
    color: statusColors.hang.tagText,
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    marginVertical: space.xl,
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.hairline,
  },
  orText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
  },
  startCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    padding: space.lg + 4,
    borderRadius: radius.cardLg,
    backgroundColor: colors.primary,
    ...shadow.floating,
  },
  startIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: statusColors.home.tagBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  startText: {
    flex: 1,
    gap: 2,
  },
  startTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    letterSpacing: -0.3,
    color: colors.onPrimary,
  },
  startSubtitle: {
    fontFamily: fonts.medium,
    fontSize: 15,
    color: 'rgba(255, 255, 255, 0.6)', // muted, but readable on black
  },
});
