// The welcome screen's hero: a white card with four tilted status pills that
// gently bob, drift and sway, each at its own speed, as if floating.
// When the screen opens they start bunched towards the middle and ease outwards.
//
//   <FloatingPills clock={clock} />   clock comes from useLoopClock()

import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';

import { statusLabels } from '../statusIcons';
import { avatarColors, colors, fonts, radius, shadow, statusColors } from '../../theme';
import type { AvatarColorKey, StatusKey } from '../../theme';

type Wave = { period: number; amount: number; phase: number }; // ms, px (or deg), radians

type PillSpec = {
  initial: string;
  status: StatusKey;
  avatar: AvatarColorKey;
  dark?: boolean; // the black "you" pill
  left: `${number}%`; // across the card (so it fits any screen width)
  top: number;
  tilt: number; // resting angle, degrees
  start: { x: number; y: number }; // offset towards the middle before spreading out
  bob: Wave; // up and down
  drift: Wave; // side to side
  sway: Wave; // tilting a touch
};

// Positions and tilts match the design. Periods are deliberately unrelated
// numbers, so the pills never fall into step with each other.
const PILLS: PillSpec[] = [
  {
    initial: 'J', status: 'sleeping', avatar: 'lavender',
    left: '8%', top: 34, tilt: -5, start: { x: 28, y: 26 },
    bob: { period: 3700, amount: 6, phase: 0 },
    drift: { period: 5300, amount: 4, phase: 1.2 },
    sway: { period: 4400, amount: 1, phase: 0.4 },
  },
  {
    initial: 'S', status: 'home', avatar: 'mint',
    left: '59%', top: 90, tilt: 5, start: { x: -30, y: 16 },
    bob: { period: 3100, amount: 5, phase: 2.1 },
    drift: { period: 4700, amount: 5, phase: 0.3 },
    sway: { period: 3900, amount: 1.2, phase: 1.7 },
  },
  {
    initial: 'Y', status: 'studying', avatar: 'butter', dark: true,
    left: '12%', top: 156, tilt: 3, start: { x: 22, y: -8 },
    bob: { period: 4200, amount: 7, phase: 4.0 },
    drift: { period: 6100, amount: 3, phase: 2.6 },
    sway: { period: 5000, amount: 0.8, phase: 3.1 },
  },
  {
    initial: 'P', status: 'hang', avatar: 'pink',
    left: '37%', top: 220, tilt: -4, start: { x: -8, y: -28 },
    bob: { period: 3400, amount: 5, phase: 5.2 },
    drift: { period: 5600, amount: 4, phase: 4.4 },
    sway: { period: 4700, amount: 1, phase: 5.9 },
  },
];

const SPREAD_MS = 650;
const SPREAD_START = 150; // after the card has mostly faded in
const SPREAD_STAGGER = 70;
const spreadEase = Easing.out(Easing.cubic);

export const FLOATING_CARD_HEIGHT = 300;

export function FloatingPills({ clock }: { clock: SharedValue<number> }) {
  return (
    <View style={styles.card} accessible accessibilityLabel="Roommates showing their status: sleeping, home, studying, down to hang">
      {PILLS.map((pill, i) => (
        <FloatingPill key={pill.initial} pill={pill} index={i} clock={clock} />
      ))}
    </View>
  );
}

function FloatingPill({ pill, index, clock }: { pill: PillSpec; index: number; clock: SharedValue<number> }) {
  const reduceMotion = useReducedMotion();
  // 0 = bunched up and invisible, 1 = in place.
  const spread = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) return;
    spread.set(
      withDelay(SPREAD_START + index * SPREAD_STAGGER, withTiming(1, { duration: SPREAD_MS, easing: spreadEase })),
    );
  }, [reduceMotion, index, spread]);

  const { bob, drift, sway, start, tilt } = pill;

  const floatStyle = useAnimatedStyle(() => {
    const t = 0.67 * clock.value;
    const wave = (w: Wave) => Math.sin((t / w.period) * 2 * Math.PI + w.phase) * w.amount;
    const s = spread.value;

    return {
      opacity: s,
      transform: [
        { translateX: start.x * (1 - s) + wave(drift) },
        { translateY: start.y * (1 - s) + wave(bob) },
        { rotate: `${tilt + wave(sway)}deg` },
        { scale: 0.9 + 0.1 * s },
      ],
    };
  });

  const status = statusColors[pill.status];
  const avatar = avatarColors[pill.avatar];

  return (
    <Animated.View style={[styles.pillSpot, { left: pill.left, top: pill.top }, floatStyle]}>
      <View style={[styles.pill, pill.dark ? styles.pillDark : { backgroundColor: status.tagBg }]}>
        <View style={[styles.avatar, { backgroundColor: avatar.bg }]}>
          <Text style={[styles.avatarText, { color: avatar.text }]}>{pill.initial}</Text>
        </View>
        <Text style={[styles.label, { color: pill.dark ? colors.onPrimary : status.tagText }]}>
          {statusLabels[pill.status]}
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    height: FLOATING_CARD_HEIGHT,
    backgroundColor: colors.card,
    borderRadius: radius.cardLg,
    ...shadow.card,
  },
  pillSpot: {
    position: 'absolute',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 54,
    paddingLeft: 9,
    paddingRight: 22,
    borderRadius: radius.pill,
  },
  pillDark: {
    backgroundColor: colors.primary,
    boxShadow: '0px 10px 24px rgba(17, 17, 20, 0.16)',
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
  },
  label: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    letterSpacing: -0.2,
  },
});
