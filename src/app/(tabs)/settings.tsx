// Settings. Mostly a placeholder for now, plus a "for development" card
// with shortcuts that are handy while building the app.

import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ChevronRight, RotateCcw } from 'lucide-react-native';

import { PressableScale } from '../../components/PressableScale';
import { colors, fonts, motion, radius, shadow, space, touchTarget, type } from '../../theme';

const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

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
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  rowSubtitle: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textMuted,
  },
});
