// "Plans" on Home: one ticket per plan I'm in, soonest first. A plan I haven't answered has the
// two answer buttons under it. Used by Home on a phone and the desktop board's left column.
//
// Draws nothing while loading and when there are no plans. The space opens and closes smoothly
// (AutoHeight), so a plan arriving live pushes Roommates down instead of making it jump.
//
// Put it inside another block of the screen, not next to one: it brings its own gap above
// (`gapAbove`), so an empty section leaves no hole.

import { StyleSheet, Text } from 'react-native';
import Animated, { Easing, FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useRouter } from 'expo-router';

import { planCopy } from '../../lib/planCopy';
import { stubState } from '../../lib/plans/time';
import { usePlans } from '../../state/Plans';
import { useSession } from '../../state/Session';
import { fonts, motion, space, type } from '../../theme';
import { AutoHeight } from '../AutoHeight';
import { AnswerButtons } from './AnswerButtons';
import { PlanTicket } from './PlanTicket';
import { useAnswerPlan } from './useAnswerPlan';
import { usePlanPeople } from './usePlanPeople';

// AutoHeight hides whatever pokes out of it, which would cut off the tickets' soft shadows. So the
// box is this much bigger than what's in it, pulled back with negative margins (like PingsCard).
const SHADOW_ROOM = 20;

const enter = FadeInDown.duration(motion.slow);
const leave = FadeOut.duration(motion.fast);
// A bezier: on web, layout animations only understand those.
const glide = LinearTransition.duration(motion.slow).easing(Easing.bezier(0.33, 1, 0.68, 1));

export function PlansSection({ gapAbove }: { gapAbove: number }) {
  const router = useRouter();
  const { userId } = useSession();
  const { plans, now } = usePlans();
  const { hostName, guestsOf } = usePlanPeople();
  const answerPlan = useAnswerPlan();
  const some = userId !== null && plans !== null && plans.length > 0;

  return (
    <AutoHeight style={styles.box} contentStyle={styles.inside}>
      {some && (
        <Animated.View key="title" entering={enter} exiting={leave} style={{ paddingTop: gapAbove + space.md }}>
          <Text style={styles.title} accessibilityRole="header">
            {planCopy.section}
          </Text>
        </Animated.View>
      )}
      {some &&
        // The buttons are a neighbour of their ticket, not inside it: a ticket that changed height
        // would be stretched by the glide on web.
        plans.flatMap((plan) => [
          <Animated.View key={plan.id} entering={enter} exiting={leave} layout={glide} style={styles.ticket}>
            <PlanTicket
              plan={plan}
              me={userId}
              host={hostName(plan)}
              guests={guestsOf(plan)}
              now={now}
              onPress={() => router.push({ pathname: '/plan/[id]', params: { id: plan.id } })}
            />
          </Animated.View>,
          stubState(plan, userId) === 'ask' && (
            <Animated.View key={`${plan.id}-answer`} entering={enter} exiting={leave} layout={glide} style={styles.answer}>
              <AnswerButtons answer={null} title={plan.title} onAnswer={(next) => void answerPlan(plan, next)} />
            </Animated.View>
          ),
        ])}
    </AutoHeight>
  );
}

const styles = StyleSheet.create({
  box: {
    marginHorizontal: -SHADOW_ROOM,
    marginBottom: -SHADOW_ROOM,
  },
  inside: {
    paddingHorizontal: SHADOW_ROOM,
    paddingBottom: SHADOW_ROOM,
  },
  title: {
    ...type.heading,
    fontFamily: fonts.extraBold,
    fontSize: 22,
  },
  ticket: {
    marginTop: space.sm + 2,
  },
  answer: {
    marginTop: space.sm,
  },
});
