// "what your suite sees": my week, drawn exactly like the bottom of my roommate page.
//
//   Tomorrow
//   [ 10:00  Chem lab        Busy ]
//   [ 11:30  Open            Free ]
//   Free this week
//   [ M T W T F S S grid ]
//
// Built from my calendar rows and the plans I'm in, with the same maths (toSchedule in src/lib/calendar/schedule.ts)
// and the same two cards (TomorrowCard, WeekGrid) as the roommate page. Roommates read those
// same rows, so this can't drift from what they see (except a plan's name: someone who isn't
// invited just sees "Busy"). Nothing shared → the "No calendar yet."
// card they'd see, with a line written to me ("Share a calendar and your week shows up here")
// instead of the roommate page's "When Eric connects one…".
//
// Used at the bottom of Home ("your week"). Tapping the grid opens my detailed week, where I
// can tap an event to edit it. With onConnect, the empty card gets a "Connect calendar" button.

import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CalendarPlus } from 'lucide-react-native';

import { SuiteNoteCard } from '../home/SuiteNoteCard';
import { TomorrowCard } from '../roommate/TomorrowCard';
import { WeekGrid } from '../roommate/WeekGrid';
import { toSchedule } from '../../lib/calendar/schedule';
import type { CalendarEventRow } from '../../lib/calendar/types';
import { calendarCopy } from '../../lib/calendarCopy';
import { planSlots } from '../../lib/plans/slots';
import { noCalendarCopy } from '../../lib/roommateCopy';
import { usePlans } from '../../state/Plans';
import { colors, fonts, space } from '../../theme';

type Props = {
  userId: string; // me: tapping the week grid opens my detailed week (/week/[id])
  rows: CalendarEventRow[] | null; // null = still loading (draws nothing)
  now: Date;
  delay?: number; // when the rows and cells start arriving, in ms
  onConnect?: () => void; // nothing shared yet: a button into "your calendar."
  connected?: boolean; // a calendar is shared, so no events means "nothing on", not "no calendar"
};

export function SchedulePreview({ userId, rows, now, delay = 0, onConnect, connected = false }: Props) {
  const router = useRouter();
  const { plans, busy } = usePlans();
  const schedule = toSchedule(rows, now, planSlots(userId, plans ?? [], busy));
  if (schedule === null) return null;
  const noCalendar = connected ? (
    <SuiteNoteCard title={calendarCopy.connectedEmptyTitle} line={calendarCopy.connectedEmpty} />
  ) : (
    <SuiteNoteCard
      title={noCalendarCopy.title}
      line={calendarCopy.previewEmpty}
      action={onConnect && { label: noCalendarCopy.connect, icon: CalendarPlus, onPress: onConnect }}
    />
  );
  if (schedule === 'none') return noCalendar;
  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>Tomorrow</Text>
      <TomorrowCard blocks={schedule.tomorrow} delay={delay} />
      {schedule.week ? (
        <>
          <Text style={[styles.heading, styles.gap]}>Free this week</Text>
          <WeekGrid week={schedule.week} now={now} delay={delay + 120} onPress={() => router.push(`/week/${userId}`)} />
        </>
      ) : (
        <View style={styles.gap}>{noCalendar}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: space.sm,
  },
  // A step smaller than the roommate page's 22px titles: here they sit inside a section.
  heading: {
    fontFamily: fonts.extraBold,
    fontSize: 17,
    letterSpacing: -0.2,
    color: colors.text,
    marginLeft: space.xs,
  },
  gap: {
    marginTop: space.sm,
  },
});
