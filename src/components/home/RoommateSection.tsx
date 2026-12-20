// What goes under the "Roommates" heading. Shared by Home on a phone and the desktop board's
// left column.
//
//   first load, nothing saved yet   → shimmer rows
//   couldn't load, nothing saved    → "can't reach den. right now."
//   nobody here but me              → "just you so far." + Invite button
//   otherwise                       → one row each (order: see useRoommateRows.ts)
//
// A row marked `leaving` turns to dust once `focused` is true (the list is back on screen),
// then endFarewell() lets it go and the rows below glide up.
//
// `selectedId` (board only): that roommate's page is open in the panel, so their row slides
// out a little towards it. Leave it undefined on a phone.

import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { UserPlus } from 'lucide-react-native';

import { homeCopy } from '../../lib/suiteCopy';
import { useSuite } from '../../state/Suite';
import { motion, radius, space } from '../../theme';
import { DustAway } from './DustAway';
import type { Anchor } from './PlusMenu';
import { RoommateRow } from './RoommateRow';
import { ShimmerRow } from './ShimmerRow';
import { SuiteNoteCard } from './SuiteNoteCard';
import type { RoommateRowData } from './useRoommateRows';

const ROW_STAGGER = 50; // ms between each roommate row appearing
const SHIMMER_ROWS = 3;
const SELECTED_SHIFT = 8; // px the open roommate's row slides out on the board
const HOVER_LIFT = 2; // px a row rises under the mouse on the board
const ease = { duration: motion.normal, easing: Easing.out(Easing.cubic) };

// Fade + slide up, starting after `delay` ms.
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);
// When a live status change re-sorts the roommates (say someone's status ran out), rows glide
// to their new places. Written as a bezier curve: on web, layout animations only understand those.
const glide = LinearTransition.duration(motion.slow).easing(Easing.bezier(0.65, 0, 0.35, 1));

type Props = {
  rows: RoommateRowData[];
  start: number; // ms before the first row starts arriving
  focused: boolean; // the list is on screen (dust may play)
  onOpen: (id: string, avatar: Anchor | null) => void;
  onInvite: () => void;
  selectedId?: string | null;
};

export function RoommateSection({ rows, start, focused, onOpen, onInvite, selectedId }: Props) {
  const { members, membersFailed, endFarewell } = useSuite();

  if (members === null && !membersFailed) {
    return Array.from({ length: SHIMMER_ROWS }, (_, i) => (
      <Animated.View key={i} entering={enter(start + i * ROW_STAGGER)}>
        <ShimmerRow index={i} />
      </Animated.View>
    ));
  }
  if (members === null) {
    return (
      <Animated.View entering={enter(start)}>
        <SuiteNoteCard title={homeCopy.offlineTitle} line={homeCopy.offlineLine} />
      </Animated.View>
    );
  }
  if (rows.length === 0) {
    return (
      <Animated.View entering={enter(start)}>
        <SuiteNoteCard
          title={homeCopy.justYouTitle}
          line={homeCopy.justYouLine}
          action={{ label: homeCopy.justYouButton, icon: UserPlus, onPress: onInvite }}
        />
      </Animated.View>
    );
  }
  return rows.map(({ person, view, leaving }, i) => (
    <Animated.View
      key={person.id}
      entering={enter(start + i * ROW_STAGGER)}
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
      ) : selectedId !== undefined ? (
        <SlideWhenSelected selected={person.id === selectedId}>
          <RoommateRow person={person} view={view} onPress={(avatar) => onOpen(person.id, avatar)} />
        </SlideWhenSelected>
      ) : (
        <RoommateRow person={person} view={view} onPress={(avatar) => onOpen(person.id, avatar)} />
      )}
    </Animated.View>
  ));
}

// Board only: the row whose page is open nudges out towards the panel, and a row lifts a
// little while the mouse is over it.
function SlideWhenSelected({ selected, children }: { selected: boolean; children: ReactNode }) {
  const shift = useSharedValue(selected ? SELECTED_SHIFT : 0);
  const lift = useSharedValue(0);
  useEffect(() => {
    shift.set(withTiming(selected ? SELECTED_SHIFT : 0, ease));
  }, [selected, shift]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: shift.value }, { translateY: lift.value }],
  }));
  return (
    <Animated.View
      style={style}
      onPointerEnter={() => lift.set(withTiming(-HOVER_LIFT, ease))}
      onPointerLeave={() => lift.set(withTiming(0, ease))}
    >
      {children}
    </Animated.View>
  );
}

// Gap between rows, for the View that holds this section.
export const roommateRowsGap = space.sm + 2;

const styles = StyleSheet.create({
  onTop: {
    zIndex: 1,
  },
});
