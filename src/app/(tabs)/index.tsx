// Home: "who's home." — everyone's status at a glance.
// All data comes from src/data/mock.ts for now.

import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Bell, Plus } from 'lucide-react-native';

import { MyStatusCard } from '../../components/home/MyStatusCard';
import { RoommateRow } from '../../components/home/RoommateRow';
import { VibeBanner } from '../../components/home/VibeBanner';
import { PressableScale } from '../../components/PressableScale';
import { me, roommates, suite } from '../../data/mock';
import { getDayLine, getHeadcount, getVibe } from '../../lib/suiteCopy';
import { colors, fonts, motion, radius, shadow, space, touchTarget, type } from '../../theme';

const SCREEN_PADDING = 20;
const ROW_STAGGER = 50; // ms between each roommate row appearing
const ROWS_START = 200; // rows begin once the top of the screen has mostly arrived

// Fade + slide up, starting after `delay` ms.
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const vibe = getVibe(roommates);
  const openStatus = () => router.push('/status');

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        // Room at the bottom so the floating tab bar never covers the last row.
        { paddingTop: insets.top + space.xxl, paddingBottom: insets.bottom + 130 },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Title, suite name, and the + / bell pill */}
      <Animated.View entering={enter(0)} style={styles.header}>
        <View style={styles.headerText}>
          <Text style={type.title}>who&apos;s home.</Text>
          <Text style={styles.subtitle}>
            {suite.name} · {getDayLine()}
          </Text>
        </View>

        <View style={styles.actions}>
          {/* The + menu comes later; for now it just reacts to a press. */}
          <PressableScale
            style={styles.plusButton}
            accessibilityRole="button"
            accessibilityLabel="Add something"
          >
            <Plus size={24} color={colors.onPrimary} strokeWidth={2.4} />
          </PressableScale>
          <PressableScale
            style={styles.bellButton}
            accessibilityRole="button"
            accessibilityLabel="Notifications"
          >
            <Bell size={22} color={colors.text} strokeWidth={2} />
          </PressableScale>
        </View>
      </Animated.View>

      {vibe && (
        <Animated.View entering={enter(60)}>
          <VibeBanner vibe={vibe} />
        </Animated.View>
      )}

      <Animated.View entering={enter(120)}>
        <MyStatusCard me={me} onChange={openStatus} />
      </Animated.View>

      {/* Roommates heading + headcount */}
      <Animated.View entering={enter(160)} style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Roommates</Text>
        <Text style={styles.headcount}>{getHeadcount(roommates)}</Text>
      </Animated.View>

      {/* One row per roommate, each arriving ROW_STAGGER ms after the last */}
      <View style={styles.rows}>
        {roommates.map((person, i) => (
          <Animated.View key={person.id} entering={enter(ROWS_START + i * ROW_STAGGER)}>
            {/* Roommate detail screen comes later. */}
            <RoommateRow person={person} />
          </Animated.View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: SCREEN_PADDING,
    gap: space.lg + 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: space.md,
  },
  headerText: {
    flex: 1,
    gap: space.sm,
    paddingTop: space.xs,
  },
  subtitle: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    padding: space.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  plusButton: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellButton: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: space.md,
  },
  sectionTitle: {
    ...type.heading,
    fontFamily: fonts.extraBold,
    fontSize: 22,
  },
  headcount: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textMuted,
  },
  rows: {
    gap: space.sm + 2,
  },
});
