// Home: "who's home." — everyone's status at a glance.
//
// The roommates are real (useSuite().members, loaded from Supabase; see src/state/Suite.tsx).
// My own card is real too (useMyStatus(), saved to Supabase; see src/state/MyStatus.tsx).
//
// What the roommates section shows:
//   first load, nothing saved yet   → shimmer rows
//   couldn't load, nothing saved    → "can't reach den. right now." (pull to try again)
//   nobody here but me              → "just you so far." + Invite button
//   otherwise                       → one row each: current statuses first, then
//                                     "no status yet", then run-out ones at the bottom
//
// Just removed someone (owner, from their page)? Their row is put back in its old spot
// (useSuite().farewells) so the avatar has somewhere to fly home to. Once this screen is
// back in focus, the row turns to dust (DustAway), and the rows below glide up.
// Someone left or was removed while I'm watching (live update)? Same: their row turns to dust.
//
// Between my card and Roommates: "Plans", a ticket for each plan I'm in (PlansSection). Nothing
// there when there are none.
//
// At the bottom, "Your week": my Tomorrow + week grid, exactly as roommates see them on my page
// (SchedulePreview). Tap the grid for the detailed week, where my own events can be edited.
// Nothing shared yet → "No calendar yet." with a button into "your calendar.".
//
// The rows, their order and the vibe come from useRoommateRows(); the section itself is
// RoommateSection, and the + menu is usePlusMenu(). The desktop board's left column uses the
// same three, so both layouts always agree.

import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Bell } from 'lucide-react-native';

import { SchedulePreview } from '../../../components/calendar/SchedulePreview';
import { MyStatusCard } from '../../../components/home/MyStatusCard';
import { PingsCard } from '../../../components/home/PingsCard';
import { PlusButton } from '../../../components/home/PlusButton';
import { PlusMenu } from '../../../components/home/PlusMenu';
import type { Anchor } from '../../../components/home/PlusMenu';
import { RoommateSection, roommateRowsGap } from '../../../components/home/RoommateSection';
import { usePlusMenu } from '../../../components/home/usePlusMenu';
import { useRoommateRows } from '../../../components/home/useRoommateRows';
import { VibeBanner } from '../../../components/home/VibeBanner';
import { useIslandClearance } from '../../../components/IslandTabBar';
import { PlansSection } from '../../../components/plans/PlansSection';
import { PressableScale } from '../../../components/PressableScale';
import { PullToRefresh } from '../../../components/PullToRefresh';
import { lastPanelTab } from '../../../lib/boardPanelTab';
import { useRoommateEvents } from '../../../lib/calendar/events';
import { importNow, loadSources } from '../../../lib/calendar/sync';
import { TIP_HEIGHT, useIphoneTip } from '../../../lib/iphoneTip';
import { getDayLine, getHeadcount, homeCopy } from '../../../lib/suiteCopy';
import { useIsBoard } from '../../../lib/useIsBoard';
import { useMyStatus } from '../../../state/MyStatus';
import { usePlans } from '../../../state/Plans';
import { useSession } from '../../../state/Session';
import { useSuite } from '../../../state/Suite';
import { colors, fonts, motion, radius, shadow, space, touchTarget, type } from '../../../theme';

const SCREEN_PADDING = 20;
const ROWS_START = 200; // rows begin once the top of the screen has mostly arrived
const SECTION_GAP = space.lg + 2; // space between the sections of the screen

// Fade + slide up, starting after `delay` ms.
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

// On the desktop board, Home is the left column (src/components/board/GlanceColumn.tsx), so this
// screen never shows: it only sits under roommate pages, which open in the panel. Whenever it
// would be the one on screen (first open, or a roommate page closed), the panel goes back to
// its last tab (List, the first time). Swapping components (not an early return) keeps hooks legal
// when the window is resized across the breakpoint.
export default function HomeRoute() {
  const isBoard = useIsBoard();
  return isBoard ? <BoardHomeStandIn /> : <HomeScreen />;
}

function BoardHomeStandIn() {
  const router = useRouter();
  useFocusEffect(
    useCallback(() => {
      router.navigate(lastPanelTab());
    }, [router])
  );
  return null;
}

function HomeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const islandClearance = useIslandClearance();
  const { visible: tipShowing } = useIphoneTip(); // iPhone Safari's card above the island
  const { me, myView, myCheckIn, extendMyStatus } = useMyStatus(); // shared, so it updates the moment "Update status" is tapped
  const { suite, refreshMembers } = useSuite();
  const { refreshPlans } = usePlans();
  const { userId } = useSession();
  const { rows, present, vibe, now } = useRoommateRows();
  const { open: menuOpen, anchor: menuAnchor, plusRef, toggle: toggleMenu, closeMenu, items: menuItems } =
    usePlusMenu();
  const openStatus = () => router.push('/status');
  const openInvite = () => router.push('/invite');

  // Is this screen the one on screen? (Not while a roommate's page is open on top.)
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );

  // Open a roommate's page. `avatar` is where their little avatar sits right
  // now, so the page can fly it from there into the big one at the top.
  const openRoommate = (id: string, avatar: Anchor | null) => {
    router.push({
      pathname: '/roommate/[id]',
      params: avatar
        ? { id, fromX: avatar.x, fromY: avatar.y, fromSize: avatar.width }
        : { id },
    });
  };

  // Bumped after each refresh that worked. Rows are keyed on it, so they re-stagger in.
  // If it didn't work, the rows stay as they were and the pull message says so.
  const [refreshCount, setRefreshCount] = useState(0);
  const handleRefresh = async () => {
    // My calendars too. A slow one doesn't hold up the page: "Your week" redraws when it's in.
    const calendars = userId ? importNow(userId).catch(() => {}) : undefined;
    const patience = new Promise((resolve) => setTimeout(resolve, 4000));
    const [ok] = await Promise.all([refreshMembers(), refreshPlans(), Promise.race([calendars, patience])]);
    if (!ok) return homeCopy.refreshFailed;
    setRefreshCount((n) => n + 1);
  };

  return (
    <>
      <PullToRefresh
        onRefresh={handleRefresh}
        topInset={insets.top}
        contentStyle={[
          styles.content,
          {
            paddingTop: insets.top + space.xxl,
            // Room at the bottom so the last row scrolls clear of the island tab bar (and the tip card).
            paddingBottom: islandClearance + space.xxl + (tipShowing ? TIP_HEIGHT + space.sm : 0),
          },
        ]}
      >
        {/* Title, suite name, and the + / bell pill */}
        <Animated.View entering={enter(0)} style={styles.header}>
          <View style={styles.headerText}>
            <Text style={type.title}>who&apos;s home.</Text>
            <Text style={styles.subtitle}>
              {suite.name} · {getDayLine(now)}
            </Text>
          </View>

          <View style={styles.actions}>
            {/* collapsable={false} makes sure this View really exists on Android, so it can be measured */}
            <View ref={plusRef} collapsable={false}>
              <PlusButton open={menuOpen} onPress={toggleMenu} />
            </View>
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
          <MyStatusCard me={me} view={myView} checkIn={myCheckIn} onChange={openStatus} onExtend={extendMyStatus} />
          {/* "know who's home." (asks to turn on pings). Draws nothing unless it's needed. It brings
              its own gap, so the space opens up with it instead of jumping. */}
          <PingsCard gapAbove={SECTION_GAP} previewName={rows.find((row) => !row.leaving)?.person.name} />
          <PlansSection gapAbove={SECTION_GAP} />
        </Animated.View>

        {/* Roommates heading + headcount */}
        <Animated.View entering={enter(160)} style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Roommates</Text>
          <Text style={styles.headcount}>{getHeadcount(present)}</Text>
        </Animated.View>

        {/* One row per roommate, each arriving ROW_STAGGER ms after the last */}
        <View key={refreshCount} style={styles.rows}>
          <RoommateSection
            rows={rows}
            start={ROWS_START}
            focused={focused}
            onOpen={openRoommate}
            onInvite={openInvite}
          />
        </View>

        {userId && <MyWeekSection userId={userId} now={now} />}
      </PullToRefresh>

      <PlusMenu
        open={menuOpen}
        anchor={menuAnchor}
        edge={SCREEN_PADDING}
        items={menuItems}
        onClose={closeMenu}
      />
    </>
  );
}

// "Your week": the same preview roommates see on my page. Loads again whenever Home comes back
// into view, so an edit made in the detailed week shows here straight away.
function MyWeekSection({ userId, now }: { userId: string; now: Date }) {
  const router = useRouter();
  const rows = useRoommateEvents(userId);
  const [connected, setConnected] = useState<boolean | null>(null); // is any calendar shared? null = not known yet
  useFocusEffect(
    useCallback(() => {
      let current = true;
      void loadSources(userId).then((sources) => {
        if (current) setConnected((was) => (sources ? sources.some((s) => s.mode !== 'off') : (was ?? false)));
      });
      return () => {
        current = false;
      };
    }, [userId])
  );
  if (rows === null || connected === null) return null; // still loading: nothing, rather than a jump
  return (
    <Animated.View entering={enter(ROWS_START + 120)} style={styles.week}>
      <Text style={[styles.sectionTitle, styles.weekTitle]}>Your week</Text>
      <SchedulePreview userId={userId} rows={rows} now={now} delay={ROWS_START + 220} connected={connected} onConnect={() => router.push('/calendar')} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: SCREEN_PADDING,
    gap: SECTION_GAP,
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
    gap: roommateRowsGap,
  },
  week: {
    gap: space.sm,
  },
  weekTitle: {
    marginTop: space.md,
  },
});
