// A plan, as a ticket on Home. Tap it for everyone's answer (src/app/plan/[id].tsx).
//
//   ┌─────────┐┌──────────────────────────┐
//   │ tonight │┊ Dinner                    │
//   │  7:00   │┊ Eric's asking             │
//   │   pm    │┊ (E✓) (J) (S)              │
//   └─────────┘└──────────────────────────┘
//      stub    ┊ = the dashed tear line
//
// The stub's colour is MY answer: coral = waiting for me, black = I'm in, grey = I'm out. It
// eases over when that changes, and the ticket gives one small pop.

import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Line } from 'react-native-svg';

import { answerWords, ticketLine, whenLine } from '../../lib/planCopy';
import { ampm, clock, dayWord, stubState } from '../../lib/plans/time';
import type { Plan } from '../../lib/plans/types';
import { colors, fonts, motion, radius, shadow, space, statusColors } from '../../theme';
import { PressableScale } from '../PressableScale';
import { PlanFace } from './PlanFace';
import type { PlanGuest } from './usePlanPeople';

const STUB_WIDTH = 92;
const FACE = 30;
const STUB = {
  ask: { bg: statusColors.hang.tagBg, text: statusColors.hang.tagText },
  in: { bg: colors.primary, text: colors.onPrimary },
  no: { bg: colors.subtleFill, text: colors.textMuted },
};
const FADE = { transitionDuration: motion.normal };

type Props = { plan: Plan; me: string; host: string; guests: PlanGuest[]; now: Date; onPress: () => void };

export function PlanTicket({ plan, me, host, guests, now, onPress }: Props) {
  const state = stubState(plan, me);
  const look = STUB[state];
  const line = ticketLine(plan, me, host);

  // One pop when my answer changes, wherever I gave it (here or on the plan sheet).
  // (withTiming skips to the end by itself when the phone asks for reduced motion.)
  const scale = useSharedValue(1);
  const before = useRef(state);
  useEffect(() => {
    if (before.current === state) return;
    before.current = state;
    scale.set(
      withSequence(
        withTiming(1.02, { duration: motion.fast, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: motion.fast, easing: Easing.inOut(Easing.quad) }),
      ),
    );
  }, [state, scale]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const textStyle = { color: look.text, transitionProperty: 'color' as const, ...FADE };
  const answers = guests.map((g) => `${g.id === me ? 'You' : g.name}: ${answerWords(g.answer)}`).join(', ');

  return (
    <Animated.View style={pop}>
      <PressableScale
        onPress={onPress}
        style={styles.ticket}
        accessibilityRole="button"
        accessibilityLabel={`${plan.title}, ${whenLine(plan, now)}. ${line}. ${answers}`}
        accessibilityHint="Shows everyone's answer"
      >
        <Animated.View style={[styles.stub, { backgroundColor: look.bg, transitionProperty: 'backgroundColor', ...FADE }]}>
          <Animated.Text style={[styles.stubSmall, textStyle]} numberOfLines={1}>
            {dayWord(plan.start, now)}
          </Animated.Text>
          <Animated.Text style={[styles.stubTime, textStyle]} numberOfLines={1} adjustsFontSizeToFit>
            {clock(plan.start)}
          </Animated.Text>
          <Animated.Text style={[styles.stubSmall, textStyle]}>{ampm(plan.start)}</Animated.Text>
        </Animated.View>

        <View style={styles.body}>
          {/* The tear line, drawn over the seam between the two halves. */}
          <View style={styles.tear} pointerEvents="none">
            <Svg width={2} height="100%">
              <Line x1={1} y1={0} x2={1} y2="100%" stroke={colors.hairline} strokeWidth={2} strokeDasharray="5 4" />
            </Svg>
          </View>
          <Text style={styles.title} numberOfLines={1}>
            {plan.title}
          </Text>
          <Text style={styles.line} numberOfLines={1}>
            {line}
          </Text>
          <View style={styles.faces}>
            {guests.map((g) => (
              <PlanFace key={g.id} person={g} answer={g.answer} size={FACE} />
            ))}
          </View>
        </View>
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  ticket: {
    flexDirection: 'row',
  },
  stub: {
    width: STUB_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: space.lg - 2,
    paddingHorizontal: space.xs + 2,
    borderRadius: radius.card,
    ...shadow.card,
  },
  stubSmall: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 20,
  },
  stubTime: {
    fontFamily: fonts.extraBold,
    fontSize: 26,
    lineHeight: 30,
    letterSpacing: -0.8,
  },
  body: {
    flex: 1,
    paddingVertical: space.lg,
    paddingRight: space.lg,
    paddingLeft: space.lg + 2,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  tear: {
    position: 'absolute',
    left: -1,
    top: 20,
    bottom: 20,
    width: 2,
    overflow: 'hidden',
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.2,
    color: colors.text,
  },
  line: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    lineHeight: 21,
    color: colors.textMuted,
  },
  faces: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.xs + 2,
    marginTop: space.sm + 2,
  },
});
