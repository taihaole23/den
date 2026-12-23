// The detailed week, drawn: hours down the side, seven days across, each event at its real time.
//
//          S    M    T   (W)   T    F    S      ← WeekDayHeads (stays put while the hours scroll)
//   9 am  │    │████│    │    │████│    │    │  ← WeekTimeGrid
//  12 pm  │    │    │   >│────│    │    │    │     >─── = now, across today
//
// Used by the phone's sheet (src/app/week/[id].tsx) and the desktop board's Calendar tab
// (src/components/board/BoardCalendar.tsx). `roomy` is for the wide one: day names ("Wed")
// instead of letters, and blocks that wrap their name and show their times.
//
// All 24 hours, midnight to midnight, so nothing is ever out of reach. It's taller than the
// screen, so whoever draws it puts it in a scroll view and starts at scrollToNow().
//
// The days come from buildWeekDays (src/lib/calendar/schedule.ts). `now` marks today, fades
// the days before it, and draws the >─── line. In another week there's no today, so no line.

import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { scrollToMiddle } from '../../lib/calendar/schedule';
import type { WeekDay, WeekEvent } from '../../lib/calendar/types';
import { calendarCopy as copy } from '../../lib/calendarCopy';
import { colors, fonts, motion, radius, shadow } from '../../theme';
import type { AvatarColorKey } from '../../theme';
import { tagStyle } from '../roommate/TomorrowCard';
import { DAY_LETTERS, DAY_NAMES } from '../roommate/WeekGrid';

export const GUTTER = 44; // the hour labels
export const CARD_PAD = 12; // inside the white card, above the first hour and below the last
export const CARD_SIDE = 10; // …and at its sides
const COL_GAP = 3;
const ROOMY_GAP = 6;
const DAY_HOURS = 24;
const HOURS = Array.from({ length: DAY_HOURS + 1 }, (_, i) => i); // the last one closes the grid
const LINE = 16; // one line of text in a roomy block

const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

// Which column is today: 0 to 6, or -1 when it's another week.
const todayIn = (days: WeekDay[], now: Date) => days.findIndex((d) => d.date.getTime() === midnight(now));

// Where to start scrolling: the time right now in the middle of the view, or as close as the
// day's ends allow. above / below: the scroll view's own padding around the grid.
export function scrollToNow(now: Date, hour: number, viewHeight: number, above: number, below: number): number {
  const at = above + CARD_PAD + (now.getHours() + now.getMinutes() / 60) * hour;
  return scrollToMiddle(at, viewHeight, above + DAY_HOURS * hour + CARD_PAD * 2 + below);
}

// Day letters (or names) and dates; today's date in a black circle, like the small grid.
export function WeekDayHeads({ days, now, roomy = false }: { days: WeekDay[]; now: Date; roomy?: boolean }) {
  const today = todayIn(days, now);
  return (
    <View style={[styles.dayRow, roomy && styles.dayRowRoomy]}>
      <View style={{ width: roomy ? GUTTER + CARD_SIDE - ROOMY_GAP : GUTTER }} />
      {days.map(({ date }, i) => {
        const past = date.getTime() < midnight(now);
        return (
          <View
            key={i}
            style={[styles.dayHead, roomy && styles.dayHeadRoomy]}
            accessible
            accessibilityLabel={`${DAY_NAMES[i]} ${date.getDate()}${i === today ? ', today' : ''}`}
          >
            <Text style={[styles.dayLetter, roomy && styles.dayName, past && styles.pastText]}>
              {roomy ? DAY_NAMES[i].slice(0, 3) : DAY_LETTERS[i]}
            </Text>
            <View style={[styles.dateBadge, i === today && styles.todayBadge]}>
              <Text style={[styles.date, past && styles.pastText, i === today && styles.todayText]}>{date.getDate()}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

type GridProps = {
  days: WeekDay[];
  now: Date;
  hour: number; // px per hour
  color: AvatarColorKey; // whose week it is (their Busy colour)
  picked: { id: string; day: number } | null; // one past midnight sits on two days, so the day counts too
  onPick: (event: WeekEvent, day: number) => void;
  roomy?: boolean;
  onPressEmpty?: () => void; // a press on no event
  fadeKey?: string; // the events fade in again whenever this changes (another person or week)
  onColumnsLayout?: (e: LayoutChangeEvent) => void;
  children?: ReactNode; // drawn over the days, in their space (the desktop's details card)
};

export function WeekTimeGrid({
  days,
  now,
  hour,
  color,
  picked,
  onPick,
  roomy = false,
  onPressEmpty,
  fadeKey,
  onColumnsLayout,
  children,
}: GridProps) {
  const today = todayIn(days, now);
  const y = (minutes: number) => (minutes / 60) * hour;

  return (
    <View style={[styles.card, { height: DAY_HOURS * hour + CARD_PAD * 2 }]}>
      <View style={styles.cardInside}>
        {/* Hour lines and labels. */}
        {HOURS.map((h) => (
          <View key={h} style={[styles.hourRow, { top: h * hour }]}>
            <Text style={styles.hourLabel}>{hourLabel(h)}</Text>
            <View style={styles.hourLine} />
          </View>
        ))}

        {/* The seven days, side by side, right of the labels. */}
        <View style={styles.area} onLayout={onColumnsLayout}>
          {onPressEmpty && <Pressable style={StyleSheet.absoluteFill} onPress={onPressEmpty} accessible={false} focusable={false} />}
          <Animated.View
            key={fadeKey}
            entering={fadeKey === undefined ? undefined : FadeIn.duration(motion.normal)}
            pointerEvents="box-none"
            style={[styles.columns, { gap: roomy ? ROOMY_GAP : COL_GAP }]}
          >
            {days.map(({ date, events }, i) => (
              <View key={i} pointerEvents="box-none" style={[styles.column, i === today && styles.todayColumn]}>
                {events.map((e, n) => (
                  <EventBlock
                    key={n}
                    event={e}
                    top={y(e.start)}
                    height={y(e.end) - y(e.start)}
                    past={date.getTime() < midnight(now)}
                    day={DAY_NAMES[i]}
                    picked={picked !== null && picked.day === i && picked.id === e.id}
                    color={color}
                    roomy={roomy}
                    onPress={() => onPick(e, i)}
                  />
                ))}
                {i === today && <NowLine top={y(now.getHours() * 60 + now.getMinutes())} />}
              </View>
            ))}
          </Animated.View>
          {children}
        </View>
      </View>
    </View>
  );
}

// Where a day's column sits, for a days area this wide.
export function columnSpot(day: number, areaWidth: number, roomy: boolean): { left: number; right: number } {
  const gap = roomy ? ROOMY_GAP : COL_GAP;
  const width = (areaWidth - gap * 6) / 7;
  const left = day * (width + gap);
  return { left, right: left + width };
}

// One event: a soft block in its tag colours, its name on one line when there's room (roomy:
// as many lines as fit, then its times). The picked one gets a black outline.
function EventBlock({
  event,
  top,
  height,
  past,
  day,
  picked,
  color,
  roomy,
  onPress,
}: {
  event: WeekEvent;
  top: number;
  height: number;
  past: boolean;
  day: string;
  picked: boolean;
  color: AvatarColorKey;
  roomy: boolean;
  onPress: () => void;
}) {
  const tag = tagStyle(event.kind, color);
  const width = `${100 / event.lanes}%` as const;
  const left = `${(100 / event.lanes) * event.lane}%` as const;
  // Side by side with two others there's no width for times, only the name.
  const showTimes = roomy && event.lanes < 3 && height >= LINE * 2 + 8;
  const titleLines = roomy ? Math.max(1, Math.floor((height - 8) / LINE) - (showTimes ? 1 : 0)) : 1;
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
          roomy && height >= 28 && styles.eventFillRoomy,
          { backgroundColor: tag.bg },
          tag.border !== undefined && { borderWidth: 1, borderColor: tag.border },
          (past || event.removed) && !picked && styles.pastEvent,
        ]}
      >
        {height >= 20 && (
          <Text
            style={[styles.eventTitle, roomy && styles.eventTitleRoomy, { color: tag.text }, event.removed && styles.hiddenTitle]}
            numberOfLines={titleLines}
          >
            {event.title}
          </Text>
        )}
        {showTimes && (
          <Text style={[styles.eventTimes, { color: tag.text }]} numberOfLines={1}>
            {shortClock(event.start)} – {shortClock(event.end)}
          </Text>
        )}
      </View>
      {/* Drawn on top, so picking a block never nudges its words. */}
      {picked && <View pointerEvents="none" style={styles.pickedRing} />}
      {/* A black outline wouldn't show on a black plan, so that one gets a white ring inside. */}
      {picked && event.kind === 'plan' && <View pointerEvents="none" style={styles.pickedPlan} />}
    </Pressable>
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

// Minutes since midnight → "9:05".
function shortClock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  return `${h % 12 || 12}:${String(minutes % 60).padStart(2, '0')}`;
}

// Minutes since midnight → "9:05 am".
export function clock(minutes: number): string {
  return `${shortClock(minutes)} ${Math.floor(minutes / 60) % 24 < 12 ? 'am' : 'pm'}`;
}

// "Dec 20 – 26", or "Dec 27 – Jan 2" across a month.
export function rangeLabel(first: Date, last: Date): string {
  const month = (d: Date) => d.toLocaleDateString('en-US', { month: 'short' });
  const end = first.getMonth() === last.getMonth() ? `${last.getDate()}` : `${month(last)} ${last.getDate()}`;
  return `${month(first)} ${first.getDate()} – ${end}`;
}

const styles = StyleSheet.create({
  dayRow: {
    flexDirection: 'row',
    gap: COL_GAP,
  },
  dayRowRoomy: {
    gap: ROOMY_GAP,
    paddingRight: CARD_SIDE, // lines the names up with the columns inside the card
  },
  dayHead: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  dayHeadRoomy: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dayLetter: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.textMuted,
  },
  dayName: {
    fontSize: 14,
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
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    ...shadow.card,
  },
  cardInside: {
    position: 'absolute',
    top: CARD_PAD,
    bottom: CARD_PAD,
    left: CARD_SIDE,
    right: CARD_SIDE,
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
  area: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: GUTTER,
  },
  columns: {
    flex: 1,
    flexDirection: 'row',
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
  eventFillRoomy: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  pastEvent: {
    opacity: 0.45,
  },
  pickedRing: {
    position: 'absolute',
    top: 1,
    right: 1,
    bottom: 1,
    left: 1,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: 9,
  },
  pickedPlan: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderWidth: 1.5,
    borderColor: colors.onPrimary,
    borderRadius: 7,
  },
  eventTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    lineHeight: 15,
  },
  eventTitleRoomy: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: LINE,
  },
  eventTimes: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    lineHeight: LINE,
    opacity: 0.8,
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
});
