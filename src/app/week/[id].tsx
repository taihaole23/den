// "Jordan's week." / "your week.": the detailed week, opened by tapping "Free this week"
// (on a roommate page, or my own preview at the bottom of Home). A sheet over whatever's below.
//
//          S    M    T   (W)   T    F    S
//   9 am  │    │████│    │    │████│    │    │
//  10 am  │    │CS  │    │    │CS  │    │    │
//  12 pm  │    │    │   >│────│    │    │    │   >─── = now, across today
//   1 pm  │    │    │████│    │    │████│    │
//
// Sunday → Saturday, hours down the side (8 am to 10 pm, stretched to fit earlier or later
// events, and the time right now, so the >─── line is always there). Each event is a block at
// its real time, in its Busy / Free / Team colours; ones that overlap sit side by side. Days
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
// buildWeekDays in src/lib/calendar/schedule.ts.

import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pencil, X } from 'lucide-react-native';

import { EventSheet } from '../../components/calendar/EventSheet';
import type { EventPatch } from '../../components/calendar/EventSheet';
import { PressableScale } from '../../components/PressableScale';
import { Sheet, SheetScrollView } from '../../components/Sheet';
import type { SheetHandle } from '../../components/Sheet';
import { DAY_LETTERS, DAY_NAMES } from '../../components/roommate/WeekGrid';
import { KindTag, tagStyle } from '../../components/roommate/TomorrowCard';
import { Toast, useToast } from '../../components/Toast';
import { editEvent, removeEvent, restoreEvent, useRoommateEvents } from '../../lib/calendar/events';
import { buildWeekDays, timeRange } from '../../lib/calendar/schedule';
import type { CalendarEventRow, WeekEvent } from '../../lib/calendar/types';
import { calendarCopy as copy, dayHeading } from '../../lib/calendarCopy';
import * as Haptics from '../../lib/haptics';
import { planSlots } from '../../lib/plans/slots';
import { useNow } from '../../lib/useNow';
import { useMyStatus } from '../../state/MyStatus';
import { usePlans } from '../../state/Plans';
import { useSession } from '../../state/Session';
import { useSuite } from '../../state/Suite';
import { colors, fonts, motion, radius, shadow, space, type } from '../../theme';
import type { AvatarColorKey } from '../../theme';

const SIDE = 20;
const GUTTER = 44; // the hour labels
const HOUR = 44; // px per hour
const COL_GAP = 3;
const CARD_PAD = 12; // inside the white card, above the first hour and below the last
const FIRST_HOUR = 8; // shown even when the week starts later…
const LAST_HOUR = 22; // …and ends earlier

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

  // My edits made here, laid over the loaded rows until the page next loads them.
  const [edits, setEdits] = useState<Record<string, Partial<CalendarEventRow>>>({});
  const rows = loaded?.map((r) => (edits[r.id] ? { ...r, ...edits[r.id] } : r)) ?? null;

  // The tapped event: its row id and which day's column (one past midnight sits on two days).
  const [picked, setPicked] = useState<{ id: string; day: number } | null>(null);
  const isPicked = (e: WeekEvent, day: number) => picked !== null && picked.day === day && picked.id === e.id;

  // The edit sheet, while it's open (kept until it has slid away).
  const [editing, setEditing] = useState<CalendarEventRow | null>(null);
  const eventSheet = useRef<SheetHandle>(null);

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
  const editOpen = editing !== null;
  useEffect(() => {
    if (!editOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      eventSheet.current?.close();
      return true;
    });
    return () => sub.remove();
  }, [editOpen]);

  // Shows the change at once, then saves it; if the save fails, puts the row back.
  const changeEvent = async (row: CalendarEventRow, change: Partial<CalendarEventRow>, save: () => Promise<boolean>, done: string) => {
    eventSheet.current?.close();
    const before = edits[row.id];
    setEdits((all) => ({ ...all, [row.id]: { ...all[row.id], ...change } }));
    if (await save()) {
      toast.show(done);
    } else {
      setEdits((all) => ({ ...all, [row.id]: before ?? {} }));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      toast.show(copy.saveFailed);
    }
  };
  const saveEvent = (row: CalendarEventRow, patch: EventPatch | null) => {
    if (!patch) return eventSheet.current?.close();
    void changeEvent(row, patch, () => editEvent(row.id, patch), copy.saved);
  };

  const days = buildWeekDays(rows ?? [], now, isMine, planSlots(id, plans ?? [], busy));
  const pickedEvent = picked ? days[picked.day].events.find((e) => e.id === picked.id) : undefined;
  const today = now.getDay();
  const all = days.flatMap((d) => d.events);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const from = Math.min(FIRST_HOUR, now.getHours(), ...all.map((e) => Math.floor(e.start / 60)));
  const to = Math.min(24, Math.max(LAST_HOUR, now.getHours() + 1, ...all.map((e) => Math.ceil(e.end / 60))));
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i); // the last one closes the grid
  const y = (minutes: number) => ((minutes - from * 60) / 60) * HOUR;
  const first = days[0].date;
  const last = days[6].date;

  return (
    <>
      <Sheet ref={sheet} size="full" onClosed={leave}>
        <View style={styles.topRow}>
          <View style={styles.heading}>
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.range}>{rangeLabel(first, last)}</Text>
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

        {/* Day letters and dates; today's date in a black circle, like the small grid. */}
        <View style={[styles.dayRow, styles.pad]}>
          <View style={{ width: GUTTER }} />
          {days.map(({ date }, i) => (
            <View key={i} style={styles.dayHead} accessible accessibilityLabel={`${DAY_NAMES[i]} ${date.getDate()}${i === today ? ', today' : ''}`}>
              <Text style={[styles.dayLetter, i < today && styles.pastText]}>{DAY_LETTERS[i]}</Text>
              <View style={[styles.dateBadge, i === today && styles.todayBadge]}>
                <Text style={[styles.date, i < today && styles.pastText, i === today && styles.todayText]}>{date.getDate()}</Text>
              </View>
            </View>
          ))}
        </View>

        <SheetScrollView style={styles.scroll} contentContainerStyle={[styles.pad, styles.body, picked && styles.bodyPicked]} showsVerticalScrollIndicator={false}>
          <View style={[styles.card, { height: (to - from) * HOUR + CARD_PAD * 2 }]}>
            <View style={styles.cardInside}>
            {/* Hour lines and labels. */}
            {hours.map((h, i) => (
              <View key={h} style={[styles.hourRow, { top: i * HOUR }]}>
                <Text style={styles.hourLabel}>{hourLabel(h)}</Text>
                <View style={styles.hourLine} />
              </View>
            ))}

            {/* The seven days, side by side, right of the labels. */}
            <View style={[styles.columns, { left: GUTTER }]}>
              {days.map(({ events }, i) => (
                <View key={i} style={[styles.column, i === today && styles.todayColumn]}>
                  {events.map((e, n) => (
                    <EventBlock
                      key={n}
                      event={e}
                      top={y(e.start)}
                      height={y(e.end) - y(e.start)}
                      past={i < today}
                      day={DAY_NAMES[i]}
                      picked={isPicked(e, i)}
                      color={color}
                      onPress={() => setPicked(isPicked(e, i) ? null : { id: e.id, day: i })}
                    />
                  ))}
                  {i === today && <NowLine top={y(nowMinutes)} />}
                </View>
              ))}
            </View>
            </View>
          </View>

          {rows !== null && all.length === 0 && <Text style={styles.empty}>Nothing on the calendar this week.</Text>}
        </SheetScrollView>

        {picked && pickedEvent && (
          <PickedCard
            key={`${picked.day}-${picked.id}`}
            event={pickedEvent}
            day={picked.day}
            color={color}
            onClose={() => setPicked(null)}
            onEdit={
              isMine && pickedEvent.kind !== 'plan'
                ? () => {
                    const row = rows?.find((r) => r.id === picked.id);
                    if (row) setEditing(row);
                  }
                : undefined
            }
          />
        )}

        <Toast toast={toast.current} bottom={space.xl + 110} />
      </Sheet>

      {editing && (
        <View style={StyleSheet.absoluteFill}>
          <EventSheet
            ref={eventSheet}
            row={editing}
            when={`${dayHeading(new Date(editing.starts_at), now)} · ${timeRange(editing)}`}
            onSave={(patch) => saveEvent(editing, patch)}
            onHide={() => void changeEvent(editing, { removed: true }, () => removeEvent(editing.id), copy.hiddenDone)}
            onShow={() => void changeEvent(editing, { removed: false }, () => restoreEvent(editing.id), copy.shownDone)}
            onClosed={() => setEditing(null)}
          />
        </View>
      )}
    </>
  );
}

// One event: a soft block in its tag colours, its name on one line when there's room.
// Tap it for the full details (PickedCard); the picked one gets a black outline.
function EventBlock({
  event,
  top,
  height,
  past,
  day,
  picked,
  color,
  onPress,
}: {
  event: WeekEvent;
  top: number;
  height: number;
  past: boolean;
  day: string;
  picked: boolean;
  color: AvatarColorKey;
  onPress: () => void;
}) {
  const tag = tagStyle(event.kind, color);
  const width = `${100 / event.lanes}%` as const;
  const left = `${(100 / event.lanes) * event.lane}%` as const;
  return (
    <Pressable
      onPress={onPress}
      style={[styles.event, { top: top + 1, height: Math.max(height - 2, 14), width, left }]}
      accessibilityRole="button"
      accessibilityLabel={`${day}, ${clock(event.start)} to ${clock(event.end)}, ${event.title}, ${tag.label}${event.removed ? `, ${copy.hidden}` : ''}`}
    >
      <View
        style={[
          styles.eventFill,
          { backgroundColor: tag.bg },
          tag.border !== undefined && { borderWidth: 1, borderColor: tag.border },
          (past || event.removed) && !picked && styles.pastEvent,
          picked && styles.pickedEvent,
        ]}
      >
        {height >= 20 && (
          <Text style={[styles.eventTitle, { color: tag.text }, event.removed && styles.hiddenTitle]} numberOfLines={1}>
            {event.title}
          </Text>
        )}
        {/* A black outline wouldn't show on a black plan, so that one gets a white ring inside. */}
        {picked && event.kind === 'plan' && <View pointerEvents="none" style={styles.pickedPlan} />}
      </View>
    </Pressable>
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

// >─── : the same marker as the small grid, across today's column at this minute.
function NowLine({ top }: { top: number }) {
  return (
    <Animated.View entering={FadeIn.duration(motion.normal).delay(motion.slow)} pointerEvents="none" style={[styles.now, { top: top - 5 }]}>
      <View style={styles.arrow} />
      <View style={styles.line} />
    </Animated.View>
  );
}

// "9 am", "12 pm".
function hourLabel(h: number): string {
  const hour = h % 12 || 12;
  return `${hour} ${h % 24 < 12 ? 'am' : 'pm'}`;
}

// Minutes since midnight → "9:05 am", for screen readers.
function clock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h % 24 < 12 ? 'am' : 'pm'}`;
}

// "Dec 20 – 26", or "Dec 27 – Jan 2" across a month.
function rangeLabel(first: Date, last: Date): string {
  const month = (d: Date) => d.toLocaleDateString('en-US', { month: 'short' });
  const end = first.getMonth() === last.getMonth() ? `${last.getDate()}` : `${month(last)} ${last.getDate()}`;
  return `${month(first)} ${first.getDate()} – ${end}`;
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
    flexDirection: 'row',
    gap: COL_GAP,
    marginTop: space.lg,
    paddingBottom: space.sm,
  },
  dayHead: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  dayLetter: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.textMuted,
  },
  dateBadge: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayBadge: {
    backgroundColor: colors.primary,
  },
  date: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  todayText: {
    color: colors.onPrimary,
  },
  pastText: {
    color: colors.hairline,
  },
  scroll: {
    flex: 1,
  },
  body: {
    paddingTop: space.sm,
    paddingBottom: space.xxl,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    ...shadow.card,
  },
  cardInside: {
    position: 'absolute',
    top: CARD_PAD,
    bottom: CARD_PAD,
    left: 10,
    right: 10,
  },
  bodyPicked: {
    paddingBottom: 120, // room to scroll the last hours out from under the details card
  },
  hourRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    height: 14,
    marginTop: -7, // the line sits on the hour, the label centred on it
  },
  hourLabel: {
    width: GUTTER,
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.textMuted,
  },
  hourLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.hairline,
  },
  columns: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: COL_GAP,
  },
  column: {
    flex: 1,
  },
  // Today's column gets the faintest wash, so the eye lands there.
  todayColumn: {
    backgroundColor: 'rgba(17, 17, 20, 0.03)',
    borderRadius: radius.sm - 4,
  },
  event: {
    position: 'absolute',
    padding: 1, // a hair of space between side-by-side blocks
  },
  eventFill: {
    flex: 1,
    borderRadius: 8,
    paddingHorizontal: 4,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  pastEvent: {
    opacity: 0.45,
  },
  pickedEvent: {
    borderWidth: 2,
    borderColor: colors.primary,
    paddingHorizontal: 2,
    paddingVertical: 1,
  },
  pickedPlan: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 1.5,
    borderColor: colors.onPrimary,
    borderRadius: 6,
  },
  eventTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    lineHeight: 15,
  },
  // Hidden from roommates (only on my own week).
  hiddenTitle: {
    textDecorationLine: 'line-through',
  },
  now: {
    position: 'absolute',
    left: -6,
    right: 0,
    height: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  arrow: {
    width: 0,
    height: 0,
    borderTopWidth: 5,
    borderBottomWidth: 5,
    borderLeftWidth: 6,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: colors.primary,
  },
  // A hair of white above and below, so the line still shows across a black plan.
  line: {
    flex: 1,
    height: 4,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.card,
    backgroundColor: colors.primary,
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
    ...type.body,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: space.lg,
  },
});
