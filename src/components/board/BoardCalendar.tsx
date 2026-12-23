// Desktop board: the Calendar tab. A whole week, big enough to read without opening anything.
//
//   your week.                            ( ‹  Dec 20 – 26  › )
//   (E) You   (J) Jordan   (S) Sam
//            Sun 20   Mon 21   Tue 22  (Wed 23)  Thu 24 …
//    9 am            ┌────────┐
//   10 am            │ Chem   │┌──────────────┐
//   11 am            │ 10–11  ││ Chem lecture │  ← click a block: its details, beside it
//                    └────────┘└──────────────┘
//
// - Opens on my week; click a face for theirs. One person at a time, so it stays readable.
//   Clicking the week on a roommate's page lands here too, on them (/week?person=<id>).
// - This week and next week only: that's as far ahead as den. imports calendars.
// - All 24 hours, scrolling. Each time you come to the tab, the time right now is in the middle
//   (or as close as it gets near midnight). About 14 hours show at once, more in a tall window.
// - The details card has "Edit" on my own events (EventSheet, over the whole window) and
//   "Open plan" on plans I'm invited to. Click the block again, click empty space, or press
//   Escape to close it.
// - In a small window the columns get narrow, so it draws like the phone's week: day letters
//   and one-line names.
//
// The drawing is WeekTimeGrid, shared with the phone's detailed week. The data: useSuiteWeeks
// (rows) and usePlans (plans, "Busy" for ones I'm not invited to).

import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useLocalSearchParams, useRouter, useSegments } from 'expo-router';
import { CalendarPlus, ChevronLeft, ChevronRight, Pencil, RotateCw, Ticket } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { buildWeekDays } from '../../lib/calendar/schedule';
import type { WeekEvent } from '../../lib/calendar/types';
import { boardCalendarCopy as words, calendarCopy } from '../../lib/calendarCopy';
import { planSlots } from '../../lib/plans/slots';
import { noCalendarCopy } from '../../lib/roommateCopy';
import { useNow } from '../../lib/useNow';
import { useMyStatus } from '../../state/MyStatus';
import { usePlans } from '../../state/Plans';
import { useSession } from '../../state/Session';
import { useSuite } from '../../state/Suite';
import { colors, fonts, motion, radius, shadow, space, touchTarget, type } from '../../theme';
import type { AvatarColorKey } from '../../theme';
import { Avatar } from '../Avatar';
import type { AvatarPerson } from '../Avatar';
import { EventSheet } from '../calendar/EventSheet';
import { useEventEditor } from '../calendar/useEventEditor';
import {
  CARD_PAD,
  GUTTER,
  WeekDayHeads,
  WeekTimeGrid,
  clock,
  columnSpot,
  rangeLabel,
  scrollToNow,
} from '../calendar/WeekTimeGrid';
import { SuiteNoteCard } from '../home/SuiteNoteCard';
import { PressableScale } from '../PressableScale';
import { KindTag } from '../roommate/TomorrowCard';
import { DAY_NAMES } from '../roommate/WeekGrid';
import { Toast, useToast } from '../Toast';
import { useSuiteWeeks } from './useSuiteWeeks';

const SIDE = 20;
const HOURS_IN_VIEW = 14; // how much of the day to aim to show at once…
const MIN_HOUR = 40; // …while an hour stays between these (px)
const MAX_HOUR = 72;
const ROOMY_FROM = 620; // how wide the week must be for day names and wrapped events
const DETAILS_WIDTH = 264;
const DETAILS_ROOM = 170; // about as tall as the details card gets
const BODY_TOP = space.sm;
const BODY_BOTTOM = SIDE;

type Picked = { id: string; day: number; top: number }; // top: where the details card goes

export function BoardCalendar() {
  const router = useRouter();
  const now = useNow();
  const toast = useToast();
  const { userId } = useSession();
  const { members } = useSuite();
  const { me } = useMyStatus();
  const { plans, busy } = usePlans();

  // Me first, then my suitemates in the order Home has them.
  const people: (AvatarPerson & { id: string })[] = [
    ...(userId ? [{ id: userId, name: me.name, color: me.color, emoji: me.emoji, photo: me.photo }] : []),
    ...(members ?? []).filter((m) => m.id !== userId),
  ];
  const [chosen, setChosen] = useState<string | null>(null); // null = me
  const person = people.find((p) => p.id === chosen) ?? people[0]; // they left the suite? Back to me.
  const personId = person?.id ?? '';
  const isMine = personId === userId;

  const { rowsOf, reload } = useSuiteWeeks(people.map((p) => p.id));
  const loaded = rowsOf(personId);
  const mine = userId ? rowsOf(userId) : undefined;
  const editor = useEventEditor(Array.isArray(mine) ? mine : null, toast.show, now);
  const rows = isMine ? editor.rows : Array.isArray(loaded) ? loaded : null;

  const [nextWeek, setNextWeek] = useState(false);
  const weekDate = nextWeek ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7) : now;
  const slots = planSlots(personId, plans ?? [], busy);
  const days = buildWeekDays(rows ?? [], weekDate, isMine, slots);
  const noCalendar = rows !== null && rows.length === 0;
  const hasGrid = loaded !== 'failed' && !(noCalendar && slots.length === 0); // else: a card saying why

  // ─── Sizes ───
  const [view, setView] = useState({ width: 0, height: 0 }); // the scrolling part
  const [areaWidth, setAreaWidth] = useState(0); // the seven days
  const roomy = view.width >= ROOMY_FROM;
  const hour = Math.max(MIN_HOUR, Math.min(MAX_HOUR, view.height / HOURS_IN_VIEW));
  const gridHeight = 24 * hour;

  // Start around now: each time you come to this tab, and when the grid replaces a "no calendar"
  // card. Not when a sheet (a plan, say) opens over the tab and closes again.
  const showing = useTabShowing();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const placed = useRef(false);
  const measured = view.height > 0;
  const startAt = scrollToNow(now, hour, view.height, BODY_TOP, BODY_BOTTOM);
  useEffect(() => {
    if (!showing || !hasGrid) placed.current = false;
    else if (measured && !placed.current) {
      placed.current = true;
      scroller.current?.scrollTo({ y: startAt, animated: false });
    }
  }, [showing, hasGrid, measured, startAt]);

  // ─── The clicked event ───
  const [picked, setPicked] = useState<Picked | null>(null);
  const pickedEvent = picked ? days[picked.day].events.find((e) => e.id === picked.id) : undefined;
  const pick = (event: WeekEvent, day: number) => {
    if (picked?.id === event.id && picked.day === day) return setPicked(null);
    // Level with the block, but never outside the part of the week you can see. (Asked from the
    // page itself: scroll events come a moment late, and a click can beat them.)
    const node = scroller.current?.getScrollableNode() as { scrollTop?: number } | undefined;
    const scrolled = node?.scrollTop ?? 0;
    const seenFrom = scrolled - BODY_TOP - CARD_PAD + space.sm;
    const seenTo = scrolled + view.height - BODY_TOP - CARD_PAD - DETAILS_ROOM - space.sm;
    const y = (minutes: number) => (minutes / 60) * hour;
    const lowest = Math.min(seenTo, gridHeight - DETAILS_ROOM);
    // Narrow columns: beside the block there's no room, so the card goes under it, or above it.
    const under = y(event.end) + 6;
    const level = roomy ? y(event.start) : under <= lowest ? under : y(event.start) - 6 - DETAILS_ROOM;
    const top = Math.max(0, Math.min(Math.max(level, seenFrom), lowest));
    setPicked({ id: event.id, day, top });
  };
  const editing = editor.sheet !== null;
  const closable = picked !== null && !editing; // with the edit sheet open, Escape is for that
  useEffect(() => {
    if (!closable || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPicked(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [closable]);

  const showPerson = (id: string) => {
    setPicked(null);
    setChosen(id);
  };
  const showWeek = (next: boolean) => {
    setPicked(null);
    setNextWeek(next);
  };

  // Sent here from someone's page (/week?person=<id>): show them, this week. Then drop it from the
  // address, so clicking another face, or being sent to the same person again, just works.
  const { person: asked } = useLocalSearchParams<{ person?: string }>();
  const [answered, setAnswered] = useState<string | undefined>(undefined);
  if (asked !== answered) {
    setAnswered(asked);
    if (asked) {
      showPerson(asked);
      setNextWeek(false);
    }
  }
  useEffect(() => {
    if (asked) router.setParams({ person: undefined });
  }, [asked, router]);

  if (!person) return null; // signed out a moment ago
  const spot = picked ? columnSpot(picked.day, areaWidth, roomy) : null;
  const nothingOn = days.every((d) => d.events.length === 0);
  const hint = noCalendar
    ? isMine
      ? words.onlyMyPlans
      : words.onlyPlans(person.name)
    : rows !== null && nothingOn
      ? nextWeek
        ? words.nothingNext
        : words.nothing
      : null;

  return (
    <View style={styles.page}>
      <View style={styles.top}>
        <Text style={[type.title, styles.title]} numberOfLines={1} accessibilityRole="header">
          {isMine ? 'your week.' : `${person.name}'s week.`}
        </Text>
        <View style={styles.weeks}>
          <WeekArrow Icon={ChevronLeft} label={words.thisWeek} disabled={!nextWeek} onPress={() => showWeek(false)} />
          <Text style={styles.range} accessibilityLabel={`${nextWeek ? words.nextWeek : words.thisWeek}, ${rangeLabel(days[0].date, days[6].date)}`}>
            {rangeLabel(days[0].date, days[6].date)}
          </Text>
          <WeekArrow Icon={ChevronRight} label={words.nextWeek} disabled={nextWeek} onPress={() => showWeek(true)} />
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.faces} contentContainerStyle={styles.facesInside}>
        {people.map((p) => {
          const selected = p.id === personId;
          const name = p.id === userId ? words.you : p.name;
          return (
            <PressableScale
              key={p.id}
              onPress={() => showPerson(p.id)}
              style={[styles.face, selected && styles.faceSelected]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={p.id === userId ? words.showMine : words.showTheirs(p.name)}
            >
              <Avatar person={p} size={30} />
              <Text style={[styles.faceName, selected && styles.faceNameSelected]}>{name}</Text>
            </PressableScale>
          );
        })}
      </ScrollView>

      {loaded === 'failed' ? (
        <View style={styles.note}>
          <SuiteNoteCard
            title={words.failedTitle}
            line={words.failedLine}
            action={{ label: words.retry, icon: RotateCw, onPress: reload }}
          />
        </View>
      ) : !hasGrid ? (
        <Animated.View key={personId} entering={FadeIn.duration(motion.normal)} style={styles.note}>
          <SuiteNoteCard
            title={noCalendarCopy.title}
            line={isMine ? noCalendarCopy.mine : noCalendarCopy.theirs(person.name)}
            action={isMine ? { label: noCalendarCopy.connect, icon: CalendarPlus, onPress: () => router.push('/calendar') } : undefined}
          />
        </Animated.View>
      ) : (
        <>
          <View style={styles.heads}>
            <WeekDayHeads days={days} now={now} roomy={roomy} />
          </View>

          <ScrollView
            ref={scroller}
            style={styles.scroll}
            contentContainerStyle={styles.body}
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              // 0 while another tab is showing: keep the last real size.
              if (width > 0 && height > 0) setView({ width: width - SIDE * 2, height });
            }}
            showsVerticalScrollIndicator={false} // a scrollbar would push the columns out from under their names
          >
            {measured && (
              <WeekTimeGrid
                days={days}
                now={now}
                hour={hour}
                color={person.color}
                picked={picked}
                onPick={pick}
                roomy={roomy}
                onPressEmpty={() => setPicked(null)}
                fadeKey={`${personId}-${nextWeek}-${rows !== null}`}
                onColumnsLayout={(e) => setAreaWidth(e.nativeEvent.layout.width)}
              >
                {picked && pickedEvent && spot && (
                  <Details
                    key={`${picked.day}-${picked.id}`}
                    event={pickedEvent}
                    day={picked.day}
                    color={person.color}
                    top={picked.top}
                    left={detailsLeft(spot, areaWidth, roomy)}
                    onEdit={isMine && pickedEvent.kind !== 'plan' ? () => editor.start(picked.id) : undefined}
                    onOpenPlan={pickedEvent.kind === 'plan' ? () => router.push(`/plan/${picked.id}`) : undefined}
                  />
                )}
              </WeekTimeGrid>
            )}
          </ScrollView>

          {/* Why the week looks empty. It floats, so the grid never moves to make room. */}
          {hint && (
            <Animated.View key={hint} entering={FadeIn.duration(motion.normal)} pointerEvents="none" style={styles.hint}>
              <Text style={styles.hintText}>{hint}</Text>
            </Animated.View>
          )}
        </>
      )}

      <Toast toast={toast.current} bottom={space.xl} />

      {/* Over the whole window, not just this panel. */}
      <Modal visible={editing} transparent animationType="none" onRequestClose={editor.close}>
        {editor.sheet && <EventSheet {...editor.sheet} />}
      </Modal>
    </View>
  );
}

// Is this the tab in the panel? Sheets sit on top of the tabs and have their own address, so
// while one is open the answer stays what it was.
function useTabShowing(): boolean {
  const segments: string[] = useSegments();
  const [showing, setShowing] = useState(false);
  const now = segments[0] === '(tabs)' ? segments[1] === 'week' : showing;
  if (now !== showing) setShowing(now);
  return now;
}

// Right of the day if there's room, otherwise left of it. Narrow columns: centred on the day.
function detailsLeft(spot: { left: number; right: number }, areaWidth: number, roomy: boolean): number {
  const gap = 6;
  if (roomy && spot.right + gap + DETAILS_WIDTH <= areaWidth) return spot.right + gap;
  if (roomy && spot.left - gap - DETAILS_WIDTH >= 0) return spot.left - gap - DETAILS_WIDTH;
  const centred = (spot.left + spot.right - DETAILS_WIDTH) / 2;
  return Math.min(Math.max(centred, -GUTTER), areaWidth - DETAILS_WIDTH);
}

function WeekArrow({ Icon, label, disabled, onPress }: { Icon: LucideIcon; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <PressableScale onPress={onPress} disabled={disabled} style={styles.arrow} accessibilityRole="button" accessibilityLabel={label}>
      <Icon size={20} color={disabled ? colors.hairline : colors.text} strokeWidth={2.4} />
    </PressableScale>
  );
}

// The clicked event, in full:
//   Chem lecture                 ( Busy )
//   Monday
//   10:00 am – 11:20 am
//   ( ✎ Edit )
function Details({
  event,
  day,
  color,
  top,
  left,
  onEdit,
  onOpenPlan,
}: {
  event: WeekEvent;
  day: number;
  color: AvatarColorKey;
  top: number;
  left: number;
  onEdit?: () => void;
  onOpenPlan?: () => void;
}) {
  const button = onEdit
    ? { label: calendarCopy.edit, Icon: Pencil, onPress: onEdit }
    : onOpenPlan && { label: words.openPlan, Icon: Ticket, onPress: onOpenPlan };
  return (
    <Animated.View entering={FadeIn.duration(motion.fast)} style={[styles.details, { top, left }]}>
      <View style={styles.detailsTop}>
        <Text style={[styles.detailsTitle, event.removed && styles.hiddenTitle]} numberOfLines={3}>
          {event.title}
        </Text>
        <KindTag kind={event.kind} color={color} />
      </View>
      <Text style={styles.detailsWhen}>
        {DAY_NAMES[day]}
        {event.removed ? ` · ${calendarCopy.hidden}` : ''}
        {'\n'}
        {clock(event.start)} – {clock(event.end)}
      </Text>
      {button && (
        <PressableScale
          onPress={button.onPress}
          style={styles.detailsButton}
          accessibilityRole="button"
          accessibilityLabel={`${button.label}: ${event.title}`}
        >
          <button.Icon size={15} color={colors.text} strokeWidth={2.4} />
          <Text style={styles.detailsButtonText}>{button.label}</Text>
        </PressableScale>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    paddingTop: space.xl,
  },
  top: {
    flexDirection: 'row',
    flexWrap: 'wrap', // a small window puts the week arrows under the title
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    paddingHorizontal: SIDE,
  },
  title: {
    flexShrink: 1,
  },
  weeks: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  arrow: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  range: {
    minWidth: 112, // the longest range, so the arrows don't move between weeks
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  faces: {
    flexGrow: 0,
    marginTop: space.md,
  },
  facesInside: {
    gap: space.xs,
    paddingHorizontal: SIDE - 6, // the first face lines up with the title
  },
  face: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: touchTarget,
    paddingLeft: 7,
    paddingRight: space.md + 2,
    borderRadius: radius.pill,
  },
  faceSelected: {
    backgroundColor: colors.card,
  },
  faceName: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
  },
  faceNameSelected: {
    fontFamily: fonts.bold,
    color: colors.text,
  },
  note: {
    maxWidth: 460,
    paddingHorizontal: SIDE,
    paddingTop: space.lg,
  },
  heads: {
    paddingHorizontal: SIDE,
    paddingTop: space.lg,
    paddingBottom: space.xs,
  },
  hint: {
    position: 'absolute',
    bottom: SIDE + space.lg,
    alignSelf: 'center',
    maxWidth: '90%',
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.lg + 2,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    ...shadow.floating,
  },
  hintText: {
    ...type.body,
    color: colors.textMuted,
    textAlign: 'center',
  },
  scroll: {
    flex: 1,
  },
  body: {
    paddingTop: BODY_TOP,
    paddingBottom: BODY_BOTTOM,
    paddingHorizontal: SIDE,
  },
  details: {
    position: 'absolute',
    width: DETAILS_WIDTH,
    gap: space.xs,
    padding: space.lg,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    boxShadow: '0px 10px 32px rgba(17, 17, 20, 0.18)', // sits on a white card, so a touch stronger
  },
  detailsTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  detailsTitle: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 23,
    color: colors.text,
  },
  hiddenTitle: {
    textDecorationLine: 'line-through',
  },
  detailsWhen: {
    ...type.body,
    color: colors.textMuted,
  },
  detailsButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: touchTarget - 4,
    marginTop: space.sm,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
  },
  detailsButtonText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
});
