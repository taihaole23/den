// Settings. Mostly a placeholder for now, plus:
//   - Account: who you're signed in as, and "Sign out" (tap twice, so a stray tap
//     doesn't cost you a new email code). Signing out sends you to Welcome by itself:
//     the tabs notice you're signed out (src/app/(tabs)/_layout.tsx).
//   - For development: shortcuts that are handy while building the app.

import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { ChevronRight, LogOut, RotateCcw } from 'lucide-react-native';

import { PressableScale } from '../../components/PressableScale';
import { SwapText } from '../../components/SwapText';
import { useSession } from '../../state/Session';
import { colors, fonts, motion, radius, shadow, space, statusColors, touchTarget, type } from '../../theme';

const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);
const CONFIRM_MS = 3000; // how long "Tap again to sign out" waits before calming down

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.xxl }]}>
      <Animated.View entering={enter(0)}>
        <Text style={type.title}>settings.</Text>
      </Animated.View>

      <Animated.View entering={enter(60)} style={styles.card}>
        <Text style={[type.body, styles.muted]}>Knobs and dials, coming soon.</Text>
      </Animated.View>

      <Animated.View entering={enter(120)} style={styles.section}>
        <Text style={styles.sectionLabel}>Account</Text>
        <SignOutRow />
      </Animated.View>

      <Animated.View entering={enter(180)} style={styles.section}>
        <Text style={styles.sectionLabel}>For development</Text>
        <PressableScale
          style={[styles.card, styles.row]}
          // Replace (not push): onboarding takes over the whole app, like it will for a new user.
          onPress={() => router.replace('/onboarding')}
          accessibilityRole="button"
          accessibilityLabel="Restart onboarding"
        >
          <View style={styles.rowIcon}>
            <RotateCcw size={20} color={colors.text} strokeWidth={2.2} />
          </View>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>Restart onboarding</Text>
            <Text style={styles.rowSubtitle}>See the welcome screens again</Text>
          </View>
          <ChevronRight size={20} color={colors.textMuted} strokeWidth={2.2} />
        </PressableScale>
      </Animated.View>
    </View>
  );
}

// First tap: "Tap again to sign out". Second tap (within 3 seconds): signed out.
function SignOutRow() {
  const { email, signOut } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const press = async () => {
    if (signingOut) return;
    clearTimeout(timer.current);
    if (!confirming) {
      setConfirming(true);
      timer.current = setTimeout(() => setConfirming(false), CONFIRM_MS);
      return;
    }
    setSigningOut(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    await signOut(); // the tabs then swap themselves for Welcome
  };

  const title = signingOut ? 'Signing out…' : confirming ? 'Tap again to sign out' : 'Sign out';
  const subtitle = confirming ? "You'll need a new code to get back in." : `Signed in as ${email ?? 'you'}`;

  return (
    <PressableScale
      style={[styles.card, styles.row]}
      onPress={press}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={subtitle}
    >
      <View style={[styles.rowIcon, confirming && styles.rowIconWarn]}>
        <LogOut size={20} color={confirming ? statusColors.hang.tagText : colors.text} strokeWidth={2.2} />
      </View>
      <View style={styles.rowText}>
        <SwapText style={[styles.rowTitle, confirming && styles.rowTitleWarn]}>{title}</SwapText>
        <SwapText style={styles.rowSubtitle} numberOfLines={1}>
          {subtitle}
        </SwapText>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: space.xl,
    gap: space.xl,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: space.xl,
    ...shadow.card,
  },
  muted: {
    color: colors.textMuted,
  },
  section: {
    gap: space.sm,
  },
  sectionLabel: {
    ...type.label,
    marginLeft: space.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
  },
  rowIcon: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowIconWarn: {
    backgroundColor: statusColors.hang.tagBg,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  rowTitleWarn: {
    color: statusColors.hang.tagText,
  },
  rowSubtitle: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textMuted,
  },
});
