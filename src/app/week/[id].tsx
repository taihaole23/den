// "Jordan's week." / "your week.": the detailed week, opened by tapping "Free this week"
// (on a roommate page, or my own preview at the bottom of Home). A sheet over whatever's below.
//
//          S    M    T   (W)   T    F    S
//   9 am  │    │████│    │    │████│    │    │
//  10 am  │    │CS  │    │    │CS  │    │    │
//  12 pm  │    │    │   >│────│    │    │    │   >─── = now, across today
//   1 pm  │    │    │████│    │    │████│    │
//
// Sunday → Saturday, all 24 hours down the side. It opens with the time right now in the middle
// (or as close as it gets near midnight), and scrolls. Each event is a block at its real time, in its Busy / Free / Team colours; ones that overlap sit side by side. Days
// already over are faded, like the small grid. Columns are narrow, so names get one line:
// tap a block and a card at the bottom shows its full name, day and exact times.
//
// My own week only:
//   - the card has a small "Edit" pill → EventSheet (rename, Busy / Free / Team, hide or show
//     again, undo my edits), the same sheet the calendar page used to open from its list.
//     A change shows at once and saves in the background; if the save fails it goes back.
//   - events I hid stay on it, faded and crossed out, so they can be shown again.
//     Roommates never get those rows (the database hides them).
//
// Plans they're in are here too: black, or just "Busy" if I'm not invited. They have no Edit
// pill: a plan is changed from its ticket on Home.
//
// The rows are the same ones the roommate page reads (useRoommateEvents), laid out by
// buildWeekDays in src/lib/calendar/schedule.ts and drawn by WeekTimeGrid. Editing is
// useEventEditor. The desktop board's Calendar tab uses the same three.

import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import type { ScrollView } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pencil, X } from 'lucide-react-native';

import { EventSheet } from '../../components/calendar/EventSheet';
import { useEventEditor } from '../../components/calendar/useEventEditor';
import { WeekDayHeads, WeekTimeGrid, clock, rangeLabel, scrollToNow } from '../../components/calendar/WeekTimeGrid';
import { PressableScale } from '../../components/PressableScale';
import { Sheet, SheetScrollView } from '../../components/Sheet';
import type { SheetHandle } from '../../components/Sheet';
import { DAY_NAMES } from '../../components/roommate/WeekGrid';
import { KindTag } from '../../components/roommate/TomorrowCard';
import { Toast, useToast } from '../../components/Toast';
import { useRoommateEvents } from '../../lib/calendar/events';
import { buildWeekDays } from '../../lib/calendar/schedule';
import type { WeekEvent } from '../../lib/calendar/types';
import { calendarCopy as copy } from '../../lib/calendarCopy';
import { planSlots } from '../../lib/plans/slots';
import { useNow } from '../../lib/useNow';
import { useMyStatus } from '../../state/MyStatus';
import { usePlans } from '../../state/Plans';
import { useSession } from '../../state/Session';
import { useSuite } from '../../state/Suite';
import { colors, fonts, motion, radius, shadow, space, type } from '../../theme';
import type { AvatarColorKey } from '../../theme';

const SIDE = 20;
const HOUR = 44; // px per hour
const BODY_TOP = space.sm;
const BODY_BOTTOM = space.xxl;

export default function WeekScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const sheet = useRef<SheetHandle>(null);
  const { userId } = useSession();
  const { members } = useSuite();
  const loaded = useRoommateEvents(id);
  const { plans, busy } = usePlans();
  const now = useNow();
  const toast = useToast();
  const isMine = id === userId;

  // My edits here, laid over the loaded rows, and the sheet that makes them.
  const editor = useEventEditor(loaded, toast.show, now);
  const { rows, close: closeEditor } = editor;

  // The tapped event: its row id and which day's column (one past midnight sits on two days).
  const [picked, setPicked] = useState<{ id: string; day: number } | null>(null);

  const { me } = useMyStatus();
  const person = members?.find((m) => m.id === id);
  // Their Busy blocks wear their avatar colour (mine: my latest pick, even mid-save).
  const color: AvatarColorKey = id === userId ? me.color : (person?.color ?? 'grey');
  const title = id === userId ? 'your week.' : person ? `${person.name}'s week.` : 'this week.';

  // Leave once the sheet has slid away. Nothing to go back to (a browser refresh)? Home.
  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  // Android back button: slide the sheet away instead of vanishing.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      sheet.current?.close();
      return true;
    });
    return () => sub.remove();
  }, []);

  // …but with the edit sheet open, it closes that first. (Added after, so it's asked first.)
  const editOpen = editor.sheet !== null;
  useEffect(() => {
    if (!editOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeEditor();
      return true;
    });
    return () => sub.remove();
  }, [editOpen, closeEditor]);

  // Open around the time right now, once. After that the scrolling is yours.
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const placed = useRef(false);
  const openAtNow = (viewHeight: number) => {
    if (placed.current || viewHeight <= 0) return;
    placed.current = true;
    scroller.current?.scrollTo({ y: scrollToNow(now, HOUR, viewHeight, BODY_TOP, BODY_BOTTOM), animated: false });
  };

  const days = buildWeekDays(rows ?? [], now, isMine, planSlots(id, plans ?? [], busy));
  const pickedEvent = picked ? days[picked.day].events.find((e) => e.id === picked.id) : undefined;
  const nothingOn = days.every((d) => d.events.length === 0);

  return (
    <>
      <Sheet ref={sheet} size="full" onClosed={leave}>
        <View style={styles.topRow}>
          <View style={styles.heading}>
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.range}>{rangeLabel(days[0].date, days[6].date)}</Text>
          </View>
          <PressableScale
            onPress={() => sheet.current?.close()}
            style={styles.closeButton}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <X size={24} color={colors.text} strokeWidth={2.2} />
          </PressableScale>
        </View>

        <View style={[styles.dayRow, styles.pad]}>
          <WeekDayHeads days={days} now={now} />
        </View>

        <SheetScrollView
          ref={scroller}
          style={styles.scroll}
          contentContainerStyle={[styles.pad, styles.body, picked && styles.bodyPicked]}
          showsVerticalScrollIndicator={false}
          onLayout={(e) => openAtNow(e.nativeEvent.layout.height)}
        >
          <WeekTimeGrid
            days={days}
            now={now}
            hour={HOUR}
            color={color}
            picked={picked}
            onPick={(e, day) => setPicked(picked?.day === day && picked.id === e.id ? null : { id: e.id, day })}
          />
        </SheetScrollView>

        {/* Floats over the hours: under them, it would be a long scroll away. */}
        {rows !== null && nothingOn && (
          <Animated.View entering={FadeInDown.duration(motion.normal)} pointerEvents="none" style={[styles.picked, styles.empty]}>
            <Text style={styles.emptyText}>Nothing on the calendar this week.</Text>
          </Animated.View>
        )}

        {picked && pickedEvent && (
          <PickedCard
            key={`${picked.day}-${picked.id}`}
            event={pickedEvent}
            day={picked.day}
            color={color}
            onClose={() => setPicked(null)}
            onEdit={isMine && pickedEvent.kind !== 'plan' ? () => editor.start(picked.id) : undefined}
          />
        )}

        <Toast toast={toast.current} bottom={space.xl + 110} />
      </Sheet>

      {editor.sheet && (
        <View style={StyleSheet.absoluteFill}>
          <EventSheet {...editor.sheet} />
        </View>
      )}
    </>
  );
}

// The tapped event, in full, floating at the bottom of the sheet:
//   Chem lecture                       ( Busy )
//   Monday · 10:00 – 11:20 am          ( ✎ Edit )   ← my own week only
function PickedCard({
  event,
  day,
  color,
  onClose,
  onEdit,
}: {
  event: WeekEvent;
  day: number;
  color: AvatarColorKey;
  onClose: () => void;
  onEdit?: () => void;
}) {
  return (
    <Animated.View entering={FadeInDown.duration(motion.normal)} style={[styles.picked, styles.pickedInside]}>
      {/* Tapping the words closes the card; the tag and Edit sit beside them (no button in a button). */}
      <Pressable onPress={onClose} style={styles.pickedText} accessibilityRole="button" accessibilityHint="Closes the details">
        <Text style={[styles.pickedTitle, event.removed && styles.hiddenTitle]} numberOfLines={2}>
          {event.title}
        </Text>
        <Text style={styles.pickedWhen}>
          {DAY_NAMES[day]} · {clock(event.start)} – {clock(event.end)}
          {event.removed ? ` · ${copy.hidden}` : ''}
        </Text>
      </Pressable>
      <View style={styles.pickedSide}>
        <KindTag kind={event.kind} color={color} />
        {onEdit && (
          <PressableScale
            onPress={onEdit}
            style={styles.editButton}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`${copy.edit} ${event.title}`}
          >
            <Pencil size={14} color={colors.text} strokeWidth={2.4} />
            <Text style={styles.editText}>{copy.edit}</Text>
          </PressableScale>
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: SIDE,
    marginTop: -space.xs, // tuck up next to the grabber
  },
  heading: {
    flex: 1,
    gap: 2,
  },
  title: {
    ...type.title,
  },
  range: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
  },
  closeButton: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  pad: {
    paddingHorizontal: SIDE - 6,
  },
  dayRow: {
    marginTop: space.lg,
    paddingBottom: space.sm,
  },
  scroll: {
    flex: 1,
  },
  body: {
    paddingTop: BODY_TOP,
    paddingBottom: BODY_BOTTOM,
  },
  bodyPicked: {
    paddingBottom: 120, // room to scroll the last hours out from under the details card
  },
  // Hidden from roommates (only on my own week).
  hiddenTitle: {
    textDecorationLine: 'line-through',
  },
  picked: {
    position: 'absolute',
    left: SIDE,
    right: SIDE,
    bottom: space.xl,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    ...shadow.floating,
  },
  pickedInside: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.lg,
    paddingHorizontal: 20,
  },
  pickedText: {
    flex: 1,
    gap: 2,
  },
  pickedTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.text,
  },
  pickedWhen: {
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.textMuted,
  },
  pickedSide: {
    alignItems: 'flex-end',
    gap: space.sm,
  },
  // The small "Edit" pill under the tag: quiet grey, so the card stays about the event.
  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
  },
  editText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  empty: {
    paddingVertical: space.lg,
    paddingHorizontal: 20,
  },
  emptyText: {
    ...type.body,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
