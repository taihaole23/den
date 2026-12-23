// Roommate detail: who they are, what they're up to, and when they're free.
// Opens when you tap a roommate on Home, e.g. /roommate/<their account id>.
// The person and their status are real (useSuite().members). So are Tomorrow and the week
// grid: their calendar rows (src/lib/calendar/events.ts), turned into rows and slots by
// src/lib/calendar/schedule.ts. No rows = one "No calendar yet." card instead. Plans they're in
// count too: "Dinner" if I'm invited, just "Busy" if I'm not (src/lib/plans/slots.ts).
//
// Mute (not on my own page): no status pings, pokes or plan pings from them. The same switch as
// Settings → Notifications → roommates; the server does the blocking (ping_mutes, 0021), and
// they're never told.
//
// The suite's owner also sees "Hold to remove" at the bottom (never on their own page): the
// same hold-and-shake row as Leave suite (HoldToConfirmRow). Once the database says yes
// (remove_member, via Suite.tsx), the page flies back to Home, where their row is still
// drawn (Suite's `farewells`) so the avatar lands on it, and then the row turns to dust.
//
// The avatar "flies" from the row you tapped into the big avatar up top.
// Reanimated's real shared element transitions are switched off by default in
// our version (and do nothing on web), so we fake it:
//   1. Home measures where the row's avatar is and passes it here (fromX, fromY, fromSize).
//   2. A copy of the avatar is drawn on that exact spot, at that size.
//   3. This screen lays out the big avatar invisibly and measures where it is.
//   4. The copy glides and grows from the row's spot into place.
//   5. When it arrives, the copy hides and the real avatar shows in the same frame.
//
// The screen is see-through (see ../_layout.tsx) and draws its own grey
// background, which fades in on arrival. Leaving runs it all backwards: the
// page fades out, the copy flies back onto the row's spot, the background fades
// to reveal the real list underneath, and only then does the screen close. That happens for
// the back button, Android's back button, and tapping Home in the island.
// (The browser's own back button can't be held up, so on web that one just closes.)
//
// Desktop board (wide web window): the page opens inside the right-hand panel, from a row in
// the left column. No avatar flight (there's no row in this screen to fly from), and an ✕
// instead of the back arrow. Closing goes back, which lands on Home, and Home on the board
// hands the panel back to whichever tab it showed before (see (home)/index.tsx).

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from '../../../../lib/haptics';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { scheduleOnRN } from 'react-native-worklets';
import { CalendarPlus, ChevronLeft, UserMinus, X } from 'lucide-react-native';

import { useIslandClearance } from '../../../../components/IslandTabBar';
import { HoldToConfirmRow } from '../../../../components/HoldToConfirmRow';
import { PlaceholderScreen } from '../../../../components/PlaceholderScreen';
import { PressableScale } from '../../../../components/PressableScale';
import { Dim } from '../../../../components/settings/Dim';
import { Group, Row } from '../../../../components/settings/SettingsList';
import { Toggle } from '../../../../components/Toggle';
import { SuiteNoteCard } from '../../../../components/home/SuiteNoteCard';
import { TomorrowCard } from '../../../../components/roommate/TomorrowCard';
import { WeekGrid } from '../../../../components/roommate/WeekGrid';
import { statusLabels } from '../../../../components/statusIcons';
import { Toast, useToast } from '../../../../components/Toast';
import { useRoommateEvents } from '../../../../lib/calendar/events';
import { toSchedule } from '../../../../lib/calendar/schedule';
import type { Schedule } from '../../../../lib/calendar/schedule';
import type { Member } from '../../../../lib/members';
import { planSlots } from '../../../../lib/plans/slots';
import { notificationsCopy } from '../../../../lib/notificationCopy';
import { pokeRoommate } from '../../../../lib/poke';
import { muteCopy, noCalendarCopy, pokeCopy } from '../../../../lib/roommateCopy';
import { describeStatus } from '../../../../lib/statusCopy';
import { removeCopy } from '../../../../lib/suiteCopy';
import type { StatusView } from '../../../../lib/statusCopy';
import { useIsBoard } from '../../../../lib/useIsBoard';
import { useNow } from '../../../../lib/useNow';
import { useNotificationPrefs } from '../../../../state/NotificationPrefs';
import { usePlans } from '../../../../state/Plans';
import { useSession } from '../../../../state/Session';
import { useSuite } from '../../../../state/Suite';
import { colors, fonts, motion, radius, shadow, space, statusColors, type } from '../../../../theme';
import { Avatar } from '../../../../components/Avatar';

const AVATAR_SIZE = 68;
const SCREEN_PADDING = 20;
const ROWS_START = 220; // Tomorrow's rows begin once the header has mostly arrived
const GRID_START = 380; // then the week grid's wave

// Fade + slide up, starting after `delay` ms.
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

type Point = { x: number; y: number; size: number };
type Parking = { left: number; top: number; startScale: number };

// Route params always arrive as strings. Turn them back into numbers,
// or null if any are missing (e.g. the page was opened from a link).
function parseFrom(params: { fromX?: string; fromY?: string; fromSize?: string }): Point | null {
  const x = Number(params.fromX);
  const y = Number(params.fromY);
  const size = Number(params.fromSize);
  if (!params.fromX || !Number.isFinite(x) || !Number.isFinite(y) || !(size > 0)) return null;
  return { x, y, size };
}

export default function RoommateScreen() {
  const isBoard = useIsBoard();
  const params = useLocalSearchParams<{ id: string; fromX?: string; fromY?: string; fromSize?: string }>();
  const router = useRouter();
  const { members, membersFailed, removeMember } = useSuite();
  const { userId } = useSession();
  const now = useNow();
  const events = useRoommateEvents(params.id);
  const { plans, busy } = usePlans();
  // Just removed them? They're gone from `members` straight away, but this page still has
  // to fly back to Home, so it keeps showing them until it closes.
  const [removed, setRemoved] = useState<Member | null>(null);
  const person = members?.find((m) => m.id === params.id) ?? removed;
  const iAmOwner = members?.find((m) => m.id === userId)?.role === 'owner';
  const canRemove = iAmOwner && person !== null && person !== undefined && person.id !== userId;

  // Back to Home. If there's nothing to go back to (e.g. the page was
  // refreshed in a browser), go Home instead.
  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  if (!person && members === null && !membersFailed) return null; // still loading (only on a first-ever open)
  if (!person) {
    return (
      <PlaceholderScreen title="no one here." note="That roommate isn't in your suite." onClose={goBack} />
    );
  }

  // Holding "remove" filled up. A string back = it failed (the row shows it).
  const remove = async () => {
    setRemoved(person); // keep drawing them while the page closes
    const result = await removeMember(person.id);
    // "not in the suite" = they'd already gone: same outcome, so close as well.
    if (result.ok || result.reason === 'notInSuite') return;
    setRemoved(null);
    return removeCopy.problems[result.reason];
  };

  return (
    <RoommateDetail
      person={person}
      view={describeStatus(person.status, now)}
      schedule={toSchedule(events, now, planSlots(person.id, plans ?? [], busy))}
      now={now}
      // On my own page there's nobody to pick yet.
      onInvite={() => router.push({ pathname: '/plan/new', params: person.id === userId ? {} : { person: person.id } })}
      // A computer has a whole tab for weeks, so go there. Everywhere else it's a sheet.
      onOpenWeek={() =>
        isBoard ? router.navigate({ pathname: '/week', params: { person: person.id } }) : router.push(`/week/${person.id}`)
      }
      isMe={person.id === userId}
      from={parseFrom(params)}
      onBack={goBack}
      canPoke={person.id !== userId}
      onRemove={canRemove ? remove : undefined}
      onOpenCalendar={person.id === userId ? () => router.push('/calendar') : undefined}
    />
  );
}

type DetailProps = {
  person: Pick<Member, 'id' | 'name' | 'color'>;
  view: StatusView; // what their status means right now
  schedule: Schedule; // null = loading, 'none' = no calendar, else Tomorrow + week (schedule.ts)
  now: Date; // for the week grid's today circle and now marker
  onInvite: () => void; // "Invite to a plan": the plan sheet, with them picked (src/app/plan/new.tsx)
  onOpenWeek: () => void; // tapping the week grid: the detailed week (a sheet, or the board's Calendar tab)
  isMe: boolean; // my own page (the empty card points me to my calendar)
  from: Point | null; // where the row's avatar was, for the flight
  onBack: () => void;
  canPoke: boolean; // not on your own page
  onRemove?: () => Promise<string | void>; // owner only; a string back = it failed
  onOpenCalendar?: () => void; // my own page: the empty card's "Connect calendar" button
};

function RoommateDetail({ person, view, schedule, now, onInvite, onOpenWeek, isMe, from, onBack, canPoke, onRemove, onOpenCalendar }: DetailProps) {
  const insets = useSafeAreaInsets();
  const islandClearance = useIslandClearance();
  const toast = useToast();
  const reduceMotion = useReducedMotion();
  const isBoard = useIsBoard();
  const noCalendar = schedule === 'none' || (schedule !== null && schedule.week === null);

  // Run out, or none yet? Neutral greys.
  const current = view.kind === 'current' ? view.key : null;
  const status = statusColors[current ?? 'out'];
  const statusLine = current ? `${statusLabels[current]} · ${view.line}` : view.line;

  // ─── The avatar flight ───
  // Decided once, when the screen opens.
  // Never on the board: the row you clicked is in another column, not under this page.
  const [flying] = useState(() => from !== null && !reduceMotion && !isBoard);
  const avatarRef = useRef<ComponentRef<typeof View>>(null);

  // The flying copy is drawn at the size of the big avatar, but parked on the
  // row's spot and shrunk to the row's size. It never leaves that spot in
  // layout terms: only the animated transform moves it. (Parking it by window
  // position works because this screen fills the whole window.)
  const [parking] = useState<Parking | null>(() =>
    flying && from
      ? {
          left: from.x + from.size / 2 - AVATAR_SIZE / 2,
          top: from.y + from.size / 2 - AVATAR_SIZE / 2,
          startScale: from.size / AVATAR_SIZE,
        }
      : null
  );
  const dx = useSharedValue(0); // how far the big avatar is from the row's spot
  const dy = useSharedValue(0);
  const progress = useSharedValue(0); // 0 = at the row, 1 = in place
  const landed = useSharedValue(0); // 1 = real avatar showing, copy hidden
  const contentOpacity = useSharedValue(1); // the rest of the page, faded on the way out
  const backdrop = useSharedValue(0); // the grey background (the list shows through at 0)

  // Background in, quickly, while the avatar is on its way up.
  useEffect(() => {
    backdrop.set(withTiming(1, { duration: motion.fast }));
  }, [backdrop]);

  // Measure where the big avatar is on screen right now (it moves if you've
  // scrolled), and aim the flight at it. Calls back with false if it can't.
  const aimAtAvatar = useCallback(
    (then: (ok: boolean) => void) => {
      const target = avatarRef.current;
      if (!target || !from) return then(false);
      target.measureInWindow((x, y, size) => {
        if (!(size > 0)) return then(false);
        // Centre-to-centre distance from the row's avatar to the big one.
        dx.set(x + size / 2 - (from.x + from.size / 2));
        dy.set(y + size / 2 - (from.y + from.size / 2));
        then(true);
      });
    },
    [from, dx, dy]
  );

  // Arriving: runs once the big avatar has been laid out.
  const hasTakenOff = useRef(false);
  const onAvatarLayout = () => {
    if (!parking || hasTakenOff.current) return;
    hasTakenOff.current = true;
    aimAtAvatar((ok) => {
      if (!ok) return landed.set(1); // can't measure: just show the avatar
      progress.set(
        withTiming(1, { duration: motion.slow, easing: Easing.out(Easing.cubic) }, (finished) => {
          if (finished) landed.set(1);
        })
      );
    });
  };

  // If it isn't flying at all (no starting spot, or reduce motion), the
  // avatar simply fades in.
  useEffect(() => {
    if (!flying) landed.set(withTiming(1, { duration: motion.slow }));
  }, [flying, landed]);

  // Leaving: fly back to the row, then call `close` to really go.
  const isLeaving = useRef(false);
  const leave = useCallback(
    (close: () => void) => {
      if (isLeaving.current) return; // already on the way out
      isLeaving.current = true;

      // No flight possible: just fade everything out, then close.
      const fadeAndClose = () => {
        contentOpacity.set(withTiming(0, { duration: motion.normal }));
        backdrop.set(
          withTiming(0, { duration: motion.normal }, (finished) => {
            if (finished) scheduleOnRN(close);
          })
        );
      };

      if (!parking) return fadeAndClose();
      aimAtAvatar((ok) => {
        if (!ok) return fadeAndClose();
        landed.set(0); // swap: copy showing, real avatar hidden (same frame)
        contentOpacity.set(withTiming(0, { duration: motion.fast }));
        // The list shows through only for the last stretch, when the copy is
        // nearly on top of the real row's avatar (so you never see two).
        backdrop.set(withDelay(motion.slow - motion.fast, withTiming(0, { duration: motion.fast })));
        // Starts from wherever the copy is, so leaving mid-arrival doesn't jump.
        progress.set(
          withTiming(0, { duration: motion.slow, easing: Easing.out(Easing.cubic) }, (finished) => {
            if (finished) scheduleOnRN(close);
          })
        );
      });
    },
    [parking, aimAtAvatar, landed, contentOpacity, backdrop, progress]
  );

  // Android back button, only while this page is the one on screen.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        leave(onBack);
        return true; // "we handled it"
      });
      return () => sub.remove();
    }, [leave, onBack])
  );

  // Tapping Home in the island while on this page: normally the Home stack
  // jumps straight back to the list. Hold that, fly home, then go.
  const navigation = useNavigation();
  useEffect(() => {
    // The Home tab is this screen's stack, so tab presses arrive one level up.
    const homeTab = navigation.getParent();
    if (!homeTab) return;
    // @ts-expect-error: 'tabPress' is a tab event, unknown to the generic type here.
    return homeTab.addListener('tabPress', (e: { preventDefault: () => void }) => {
      if (!navigation.isFocused()) return;
      e.preventDefault();
      leave(onBack);
    });
  }, [navigation, leave, onBack]);

  const realAvatarStyle = useAnimatedStyle(() => ({ opacity: landed.value }));
  const contentStyle = useAnimatedStyle(() => ({ opacity: contentOpacity.value }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));

  const flyerStyle = useAnimatedStyle(() => {
    if (!parking) return { opacity: 0 };
    const p = progress.value;
    return {
      opacity: 1 - landed.value,
      transform: [
        { translateX: dx.value * p },
        { translateY: dy.value * p },
        { scale: interpolate(p, [0, 1], [parking.startScale, 1]) },
      ],
    };
  });

  // ─── Buttons ───
  // Poke: the press itself gets the usual light tap (PressableScale). The toast waits for the
  // server, so "Booped" only shows once it really went. No cooldown (owner's call): the only
  // brake is that one poke is in flight at a time.
  const poking = useRef(false);
  const handlePoke = async () => {
    if (poking.current) return;
    poking.current = true;
    const result = await pokeRoommate(person.id);
    poking.current = false;
    if (result.ok) {
      // A slightly firmer "done!" buzz than the usual tap.
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.show(pokeCopy.sent(person.name));
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      toast.show(result.reason === 'offline' ? pokeCopy.offline : pokeCopy.failed(person.name));
    }
  };

  // Mute: flips at once, saves in the background, and goes back if the save fails.
  const { muted, ready: mutesReady, setMuted } = useNotificationPrefs();
  const isMuted = muted.has(person.id);
  const handleMute = async (on: boolean) => {
    const outcome = await setMuted(person.id, on);
    if (outcome === 'saved' || outcome === 'superseded') return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    toast.show(notificationsCopy.failed(outcome));
  };

  // Removed: fly back to Home, onto their row (which then turns to dust).
  const handleRemove = async () => {
    if (!onRemove) return;
    const failed = await onRemove();
    if (failed) return failed;
    leave(onBack);
  };

  return (
    <View style={styles.screen}>
      <Animated.View pointerEvents="none" style={[styles.backdrop, backdropStyle]} />

      <Animated.ScrollView
        style={contentStyle}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + space.lg,
            // Room at the bottom so the grid scrolls clear of the island tab bar.
            paddingBottom: islandClearance + space.xl,
          },
        ]}
      >
        <Animated.View entering={enter(0)}>
          <PressableScale
            onPress={() => leave(onBack)}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel={isBoard ? 'Close' : 'Back'}
          >
            {isBoard ? (
              <X size={22} color={colors.text} strokeWidth={2.2} />
            ) : (
              <ChevronLeft size={26} color={colors.text} strokeWidth={2.2} />
            )}
          </PressableScale>
        </Animated.View>

        {/* Avatar, name and status */}
        <View style={styles.header}>
          {/* Not inside a sliding wrapper: it has to hold still to be measured
              and landed on. */}
          <Animated.View
            ref={avatarRef}
            collapsable={false}
            onLayout={onAvatarLayout}
            style={[styles.avatarHolder, realAvatarStyle]}
          >
            <Avatar person={person} size={AVATAR_SIZE} letterSize={30} />
          </Animated.View>

          <Animated.View entering={enter(60)} style={styles.headerText}>
            <Text style={styles.name} numberOfLines={1}>
              {person.name}
            </Text>
            <View style={[styles.statusPill, { backgroundColor: status.tagBg }]}>
              <Text style={[styles.statusText, { color: status.tagText }]} numberOfLines={1}>
                {statusLine}
              </Text>
            </View>
          </Animated.View>
        </View>

        <Animated.View entering={enter(120)} style={styles.buttons}>
          {/* Each button sits in a flex: 1 slot so the two share the row evenly. */}
          {canPoke && (
            <View style={styles.buttonSlot}>
              <PressableScale
                onPress={handlePoke}
                style={[styles.button, styles.outlineButton]}
                accessibilityRole="button"
                accessibilityLabel={pokeCopy.screenReader(person.name)}
              >
                <Text style={styles.outlineText} numberOfLines={1}>
                  {pokeCopy.button}
                </Text>
              </PressableScale>
            </View>
          )}
          <View style={styles.buttonSlot}>
            <PressableScale
              onPress={onInvite}
              style={[styles.button, styles.primaryButton]}
              accessibilityRole="button"
              accessibilityLabel="Invite to a plan"
            >
              <Text style={styles.primaryText} numberOfLines={1}>
                Invite to a plan
              </Text>
            </PressableScale>
          </View>
        </Animated.View>

        {schedule && schedule !== 'none' && (
          <>
            <Animated.Text entering={enter(160)} style={styles.sectionTitle}>
              Tomorrow
            </Animated.Text>
            <TomorrowCard blocks={schedule.tomorrow} delay={ROWS_START} color={person.color} />
          </>
        )}

        {noCalendar && (
          <Animated.View entering={enter(schedule === 'none' ? 160 : GRID_START)}>
            {/* Same card as Home's "just you so far.", so empty states look alike. */}
            <SuiteNoteCard
              title={noCalendarCopy.title}
              line={isMe ? noCalendarCopy.mine : noCalendarCopy.theirs(person.name)}
              action={onOpenCalendar && { label: noCalendarCopy.connect, icon: CalendarPlus, onPress: onOpenCalendar }}
            />
          </Animated.View>
        )}

        {schedule && schedule !== 'none' && schedule.week && (
          <>
            <Animated.Text entering={enter(GRID_START - 60)} style={styles.sectionTitle}>
              Free this week
            </Animated.Text>
            <WeekGrid week={schedule.week} now={now} delay={GRID_START} onPress={onOpenWeek} color={person.color} />
          </>
        )}

        {!isMe && (
          <Animated.View entering={enter(schedule && schedule !== 'none' ? GRID_START : 180)} style={styles.muteRow}>
            <Dim when={!mutesReady}>
              <Group>
                <Row
                  title={muteCopy.title(person.name)}
                  subtitle={isMuted ? muteCopy.on : muteCopy.off}
                  right={<Toggle value={isMuted} onChange={handleMute} label={muteCopy.title(person.name)} />}
                />
              </Group>
            </Dim>
          </Animated.View>
        )}

        {onRemove && (
          <Animated.View entering={enter(schedule && schedule !== 'none' ? GRID_START : 180)}>
            <HoldToConfirmRow
              icon={UserMinus}
              title={removeCopy.title}
              screenReaderTitle={removeCopy.screenReaderTitle}
              screenReaderConfirmTitle={removeCopy.confirmTitle}
              busyTitle={removeCopy.busyTitle}
              subtitle={removeCopy.subtitle(person.name)}
              warning={() => removeCopy.warning(person.name)}
              onConfirm={handleRemove}
            />
          </Animated.View>
        )}
      </Animated.ScrollView>

      {/* The flying copy of the avatar, drawn on top of everything. */}
      {parking && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.avatarHolder,
            styles.flyer,
            { left: parking.left, top: parking.top },
            flyerStyle,
          ]}
        >
          <Avatar person={person} size={AVATAR_SIZE} letterSize={30} />
        </Animated.View>
      )}

      <Toast toast={toast.current} bottom={islandClearance + space.sm} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1, // no background of its own: see `backdrop`
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: SCREEN_PADDING,
    gap: space.lg + 2,
  },
  backButton: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
  },
  // Holds the avatar (and the flying copy): this is what gets measured and moved.
  avatarHolder: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
  },
  flyer: {
    position: 'absolute',
  },
  headerText: {
    flex: 1,
    alignItems: 'flex-start',
    gap: space.xs + 2,
  },
  name: {
    ...type.title,
  },
  statusPill: {
    height: 28,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    justifyContent: 'center',
    maxWidth: '100%',
  },
  statusText: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  buttons: {
    flexDirection: 'row',
    gap: space.sm + 2,
  },
  buttonSlot: {
    flex: 1,
  },
  button: {
    height: 52,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xs,
  },
  outlineButton: {
    borderWidth: 1.5,
    borderColor: colors.hairline,
  },
  primaryButton: {
    backgroundColor: colors.primary,
  },
  outlineText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  primaryText: {
    ...type.button,
  },
  muteRow: {
    marginTop: space.lg, // a little apart from the friendly buttons above
  },
  sectionTitle: {
    ...type.heading,
    fontFamily: fonts.extraBold,
    fontSize: 22,
    marginTop: space.sm,
    marginBottom: -space.xs, // sit a little closer to its card
  },
});
