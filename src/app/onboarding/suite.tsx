// Onboarding step 2 of 2: "find your suite."
//
//   ┌ Got an invite code? ──────────────┐
//   │ [        K 7 Q 2 M X         ]    │
//   │ [   Join suite   ]  ( ⌗ )         │   ← Join turns black once all 6 are in
//   │ Tapped an invite link? …          │
//   └───────────────────────────────────┘
//   ─────────────── or ───────────────
//   [■ (⌂+) Start a new suite        > ]   ← name it, then the Invite screen
//
// No backend yet, so the only code that works is ABC123. A wrong one shakes.

import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { ChevronRight, HousePlus, ScanQrCode } from 'lucide-react-native';

import { CODE_LENGTH, CodeInput } from '../../components/onboarding/CodeInput';
import { OnboardingHeader } from '../../components/onboarding/OnboardingHeader';
import { ReadyButton } from '../../components/onboarding/ReadyButton';
import { PressableScale } from '../../components/PressableScale';
import { SwapText } from '../../components/SwapText';
import { colors, fonts, motion, radius, shadow, space, statusColors, type } from '../../theme';

const SCREEN_PADDING = 20;
const VALID_CODE = 'ABC123'; // pretend server: the one code that "exists"
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

// The small line under the buttons changes to explain what just happened.
const hints = {
  idle: "Tapped an invite link? You'll skip this step.",
  wrong: "Hmm, that code doesn't ring a bell. Double-check it?",
  scan: 'QR scanning moves in soon. Type the code for now.',
};

export default function FindSuiteScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [code, setCode] = useState('');
  const [hint, setHint] = useState<keyof typeof hints>('idle');
  const [misses, setMisses] = useState(0); // goes up on each wrong code, which shakes the box
  const full = code.length === CODE_LENGTH;

  const changeCode = (next: string) => {
    setCode(next);
    if (hint === 'wrong') setHint('idle'); // typing again clears the red
  };

  const join = () => {
    if (!full) return;
    if (code === VALID_CODE) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.replace('/'); // replace, so "back" from Home doesn't land in onboarding
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    setMisses((n) => n + 1);
    setHint('wrong');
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

      {/* ─── Join with a code ─── */}
      <Animated.View entering={enter(60)} style={styles.card}>
        <Text style={styles.cardTitle}>Got an invite code?</Text>

        <CodeInput
          value={code}
          onChange={changeCode}
          onSubmit={join}
          shakeKey={misses}
          error={hint === 'wrong'}
        />

        <View style={styles.joinRow}>
          <View style={styles.joinButton}>
            <ReadyButton label="Join suite" enabled={full} onPress={join} />
          </View>
          <PressableScale
            style={styles.scanButton}
            onPress={() => setHint('scan')}
            accessibilityRole="button"
            accessibilityLabel="Scan a QR code"
          >
            <ScanQrCode size={24} color={colors.text} strokeWidth={2.2} />
          </PressableScale>
        </View>

        <SwapText style={[styles.hint, hint === 'wrong' && styles.hintWrong]}>{hints[hint]}</SwapText>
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
