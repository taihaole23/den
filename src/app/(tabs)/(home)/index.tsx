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

import { useCallback, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeInDown, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Bell, Calendar, ShoppingBag, UserPlus } from 'lucide-react-native';

import { DustAway } from '../../../components/home/DustAway';
import { MyStatusCard } from '../../../components/home/MyStatusCard';
import { PingsCard } from '../../../components/home/PingsCard';
import { PlusButton } from '../../../components/home/PlusButton';
import { PlusMenu } from '../../../components/home/PlusMenu';
import type { Anchor, PlusMenuItem } from '../../../components/home/PlusMenu';
import { RoommateRow } from '../../../components/home/RoommateRow';
import { ShimmerRow } from '../../../components/home/ShimmerRow';
import { SuiteNoteCard } from '../../../components/home/SuiteNoteCard';
import { VibeBanner } from '../../../components/home/VibeBanner';
import { useIslandClearance } from '../../../components/IslandTabBar';
import { PressableScale } from '../../../components/PressableScale';
import { PullToRefresh } from '../../../components/PullToRefresh';
import { describeStatus } from '../../../lib/statusCopy';
import type { StatusView } from '../../../lib/statusCopy';
import { getDayLine, getHeadcount, getVibe, homeCopy } from '../../../lib/suiteCopy';
import type { Present } from '../../../lib/suiteCopy';
import { useNow } from '../../../lib/useNow';
import { useMyStatus } from '../../../state/MyStatus';
import { useSession } from '../../../state/Session';
import { useShoppingList } from '../../../state/ShoppingList';
import { useSuite } from '../../../state/Suite';
import { colors, fonts, motion, radius, shadow, space, statusColors, touchTarget, type } from '../../../theme';

const SCREEN_PADDING = 20;
const ROW_STAGGER = 50; // ms between each roommate row appearing
const ROWS_START = 200; // rows begin once the top of the screen has mostly arrived
const SHIMMER_ROWS = 3;
const SECTION_GAP = space.lg + 2; // space between the sections of the screen

// Sort order: current statuses, then "no status yet", then run-out ones.
// (sort() keeps people in the same group in joining order.)
const RANK: Record<StatusView['kind'], number> = { current: 0, none: 1, expired: 2 };

// Fade + slide up, starting after `delay` ms.
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);
// When a live status change re-sorts the roommates (say someone's status ran out), rows glide
// to their new places. Written as a bezier curve: on web, layout animations only understand those.
const glide = LinearTransition.duration(motion.slow).easing(Easing.bezier(0.65, 0, 0.35, 1));

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const islandClearance = useIslandClearance();
  const { me, myView, myCheckIn, extendMyStatus } = useMyStatus(); // shared, so it updates the moment "Update status" is tapped
  const { userId } = useSession();
  const { suite, members, membersFailed, refreshMembers, farewells, endFarewell } = useSuite();
  const { requestInputFocus } = useShoppingList();
  const now = useNow(); // ticks every minute, so statuses run out on their own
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

  // Everyone, plus anyone just removed, put back where they were (until their dust settles).
  const everyone = [...(members ?? [])];
  const leavingIds = new Set<string>();
  if (members) {
    for (const { member, index } of [...farewells].sort((a, b) => a.index - b.index)) {
      leavingIds.add(member.id);
      if (!everyone.some((m) => m.id === member.id)) everyone.splice(Math.min(index, everyone.length), 0, member);
    }
  }

  // Everyone but me, each with what their status means right now.
  const rows = everyone
    .filter((person) => person.id !== userId)
    .map((person) => ({ person, view: describeStatus(person.status, now), leaving: leavingIds.has(person.id) }))
    .sort((a, b) => RANK[a.view.kind] - RANK[b.view.kind]);
  // Only current statuses count towards the banner and the headcount (and not the person leaving).
  const present: Present[] = rows.flatMap(({ person, view, leaving }) =>
    view.kind === 'current' && !leaving ? [{ name: person.name, status: view.key }] : []
  );
  const vibe = getVibe(present);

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

  // ─── The + menu ───
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<Anchor | null>(null);
  const plusRef = useRef<ComponentRef<typeof View>>(null);

  // Find where the + is on screen right now (it moves when you scroll),
  // then open the menu just below it.
  const openMenu = () => {
    plusRef.current?.measureInWindow((x, y, width, height) => {
      setMenuAnchor({ x, y, width, height });
      setMenuOpen(true);
    });
  };
  const closeMenu = () => setMenuOpen(false);

  const menuItems: PlusMenuItem[] = [
    {
      key: 'plan',
      title: 'New plan',
      subtitle: 'Dinner, movie night, anything',
      icon: Calendar,
      tint: { bg: statusColors.hang.tagBg, fg: statusColors.hang.tagText },
      onPress: closeMenu, // plans come later
    },
    {
      key: 'list',
      title: 'Add to the list',
      subtitle: "We're out of something",
      icon: ShoppingBag,
      tint: { bg: statusColors.home.tagBg, fg: statusColors.home.tagText },
      onPress: () => {
        closeMenu();
        requestInputFocus(); // the List tab opens with the keyboard up
        router.navigate('/list');
      },
    },
    {
      key: 'invite',
      title: 'Invite a roommate',
      subtitle: 'Share the code or QR',
      icon: UserPlus,
      tint: { bg: statusColors.sleeping.tagBg, fg: statusColors.sleeping.tagText },
      onPress: () => {
        closeMenu();
        openInvite();
      },
    },
  ];

  // Bumped after each refresh that worked. Rows are keyed on it, so they re-stagger in.
  // If it didn't work, the rows stay as they were and the pull message says so.
  const [refreshCount, setRefreshCount] = useState(0);
  const handleRefresh = async () => {
    const ok = await refreshMembers();
    if (!ok) return homeCopy.refreshFailed;
    setRefreshCount((n) => n + 1);
  };

  // What goes under the "Roommates" heading (see the top of this file).
  let roommatesSection;
  if (members === null && !membersFailed) {
    roommatesSection = Array.from({ length: SHIMMER_ROWS }, (_, i) => (
      <Animated.View key={i} entering={enter(ROWS_START + i * ROW_STAGGER)}>
        <ShimmerRow index={i} />
      </Animated.View>
    ));
  } else if (members === null) {
    roommatesSection = (
      <Animated.View entering={enter(ROWS_START)}>
        <SuiteNoteCard title={homeCopy.offlineTitle} line={homeCopy.offlineLine} />
      </Animated.View>
    );
  } else if (rows.length === 0) {
    roommatesSection = (
      <Animated.View entering={enter(ROWS_START)}>
        <SuiteNoteCard
          title={homeCopy.justYouTitle}
          line={homeCopy.justYouLine}
          action={{ label: homeCopy.justYouButton, icon: UserPlus, onPress: openInvite }}
        />
      </Animated.View>
    );
  } else {
    roommatesSection = rows.map(({ person, view, leaving }, i) => (
      <Animated.View
        key={person.id}
        entering={enter(ROWS_START + i * ROW_STAGGER)}
        layout={glide}
        pointerEvents={leaving ? 'none' : 'auto'}
        style={leaving && styles.onTop} // the dust drifts over the rows below
      >
        {leaving ? (
          <DustAway
            go={focused}
            radius={radius.cardLg}
            onDone={() => endFarewell(person.id)}
            copy={<RoommateRow person={person} view={view} still flat />}
          >
            <RoommateRow person={person} view={view} still />
          </DustAway>
        ) : (
          <RoommateRow person={person} view={view} onPress={(avatar) => openRoommate(person.id, avatar)} />
        )}
      </Animated.View>
    ));
  }

  return (
    <>
      <PullToRefresh
        onRefresh={handleRefresh}
        topInset={insets.top}
        contentStyle={[
          styles.content,
          {
            paddingTop: insets.top + space.xxl,
            // Room at the bottom so the last row scrolls clear of the island tab bar.
            paddingBottom: islandClearance + space.xxl,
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
              <PlusButton open={menuOpen} onPress={menuOpen ? closeMenu : openMenu} />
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
        </Animated.View>

        {/* Roommates heading + headcount */}
        <Animated.View entering={enter(160)} style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Roommates</Text>
          <Text style={styles.headcount}>{getHeadcount(present)}</Text>
        </Animated.View>

        {/* One row per roommate, each arriving ROW_STAGGER ms after the last */}
        <View key={refreshCount} style={styles.rows}>
          {roommatesSection}
        </View>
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
    gap: space.sm + 2,
  },
  onTop: {
    zIndex: 1,
  },
});
