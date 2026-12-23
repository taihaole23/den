// Desktop board: the left column. Always on screen, so the suite is one glance away whatever the
// panel is showing.
//
//   den.                       (logo, dot cycling through the status colours)
//   who's home.
//   Suite 4B · Thursday night
//   [vibe line]                (only when someone's status says something)
//   [my status, the black card] → Change status, as on a phone
//   Plans                      (a ticket each; only when there are some)
//   Roommates        2 home, 1 out
//   [rows]                     → that roommate's page opens in the panel
//
// The rows, their order and the vibe come from the same hooks as Home on a phone
// (useRoommateRows, RoommateSection), so both layouts always agree.

import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { ScrollView } from 'react-native-gesture-handler';
import { usePathname, useRouter } from 'expo-router';

import { getDayLine, getHeadcount } from '../../lib/suiteCopy';
import { useLoopClock } from '../../lib/useLoopClock';
import { useMyStatus } from '../../state/MyStatus';
import { useSuite } from '../../state/Suite';
import { colors, fonts, motion, space, type } from '../../theme';
import { MyStatusCard } from '../home/MyStatusCard';
import { RoommateSection, roommateRowsGap } from '../home/RoommateSection';
import { useRoommateRows } from '../home/useRoommateRows';
import { VibeBanner } from '../home/VibeBanner';
import { Wordmark } from '../onboarding/Wordmark';
import { PlansSection } from '../plans/PlansSection';

// The column grows with the window, so it never feels squeezed next to the (centred) panel.
// Window width → column size. Below WIDE_FROM it slims down; from ROOMY_FROM it gets the most air.
const WIDE_FROM = 1180;
const ROOMY_FROM = 1440;
const ROWS_START = 200;
const SECTION_GAP = space.lg + 2;

const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

// The roommate whose page is open in the panel, if any (addresses look like /roommate/<id>).
function openRoommateId(pathname: string): string | null {
  const match = /^\/roommate\/([^/]+)$/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}

export function GlanceColumn() {
  const router = useRouter();
  const pathname = usePathname();
  const { width: windowWidth } = useWindowDimensions();
  const wide = windowWidth >= WIDE_FROM;
  const roomy = windowWidth >= ROOMY_FROM;
  const columnWidth = roomy ? 500 : wide ? 460 : 400;
  const clock = useLoopClock();
  const { me, myView, myCheckIn, extendMyStatus } = useMyStatus();
  const { suite } = useSuite();
  const { rows, present, vibe, now } = useRoommateRows();
  const openId = openRoommateId(pathname);

  // Already looking at a roommate? Swap them for the new one, so "back" doesn't walk through
  // everyone you've clicked. Otherwise open their page on top of the panel.
  const openRoommate = (id: string) => {
    if (id === openId) return;
    const href = { pathname: '/roommate/[id]' as const, params: { id } };
    if (openId) router.replace(href);
    else router.navigate(href);
  };

  return (
    <ScrollView
      style={[styles.column, { width: columnWidth }]}
      contentContainerStyle={[styles.content, roomy ? styles.contentRoomy : wide ? styles.contentWide : styles.contentSlim]}
      showsVerticalScrollIndicator={false}
    >
      <Animated.View entering={enter(0)} style={styles.header}>
        <Wordmark clock={clock} compact />
        <View style={styles.headerText}>
          <Text style={type.title}>who&apos;s home.</Text>
          <Text style={styles.subtitle}>
            {suite.name} · {getDayLine(now)}
          </Text>
        </View>
      </Animated.View>

      {vibe && (
        <Animated.View entering={enter(60)}>
          <VibeBanner vibe={vibe} />
        </Animated.View>
      )}

      <Animated.View entering={enter(120)}>
        <MyStatusCard
          me={me}
          view={myView}
          checkIn={myCheckIn}
          onChange={() => router.push('/status')}
          onExtend={extendMyStatus}
        />
        <PlansSection gapAbove={SECTION_GAP} />
      </Animated.View>

      <Animated.View entering={enter(160)} style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Roommates</Text>
        <Text style={styles.headcount}>{getHeadcount(present)}</Text>
      </Animated.View>

      <View style={styles.rows}>
        <RoommateSection
          rows={rows}
          start={ROWS_START}
          focused={openId === null}
          onOpen={openRoommate}
          onInvite={() => router.push('/invite')}
          selectedId={openId}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  column: {
    flexGrow: 0,
    flexShrink: 0,
  },
  content: {
    gap: SECTION_GAP,
    paddingBottom: space.xxl,
  },
  // Content stays at least ~360px wide, like a phone, so the status card never cuts off.
  // Big windows: 40px of air on both sides of the content, so it doesn't crowd the panel.
  contentRoomy: {
    paddingTop: space.xxl + 4,
    paddingLeft: space.xxl + 8,
    paddingRight: space.xxl + 8,
  },
  contentWide: {
    paddingTop: space.xxl + 4,
    paddingLeft: space.xxl + 8,
    paddingRight: space.xxl,
  },
  contentSlim: {
    paddingTop: space.xl + 4,
    paddingLeft: space.xl,
    paddingRight: space.lg,
  },
  header: {
    gap: space.xl + 6,
  },
  headerText: {
    gap: space.sm,
  },
  subtitle: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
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
    gap: roommateRowsGap,
    paddingRight: 8, // room for the open roommate's row to slide out
  },
});
