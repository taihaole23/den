// The little picture at the top of Settings → Location sharing: you on a pretend map, the way
// your roommates would see you.
//   precise → your face with a tight ring, right on the corner of a building
//   approx  → a wide soft circle, your face somewhere in it
//   off     → no circle, your face faded back
// The circle glides from one size to the next as you choose. The streets are plain Views: it's a
// drawing, not your real spot, so it works before you've allowed anything.

import { useEffect } from 'react';
import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import type { LocationMode } from '../../state/MyLocation';
import { colors, motion, radius, shadow } from '../../theme';
import { Avatar } from '../Avatar';

const HEIGHT = 176;
const DISC = 150; // the approximate circle; the others are this one, scaled down
const SCALE: Record<LocationMode, number> = { precise: 0.5, approx: 1, off: 0.2 };
const glide = { duration: motion.slow, easing: Easing.out(Easing.cubic) };

type Props = { mode: LocationMode; person: ComponentProps<typeof Avatar>['person']; color: string };

export function SpotPreview({ mode, person, color }: Props) {
  const scale = useSharedValue(SCALE[mode]);
  const shown = useSharedValue(mode === 'off' ? 0 : 1);
  useEffect(() => {
    scale.set(withTiming(SCALE[mode], glide));
    shown.set(withTiming(mode === 'off' ? 0 : 1, glide));
  }, [mode, scale, shown]);

  const disc = useAnimatedStyle(() => ({ opacity: shown.value * 0.24, transform: [{ scale: scale.value }] }));
  const face = useAnimatedStyle(() => ({ opacity: 0.35 + shown.value * 0.65 }));

  return (
    <View style={styles.map} accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden>
      <View style={styles.streets}>
        <View style={[styles.park, { left: '6%', top: 116 }]} />
        <View style={[styles.street, { top: 74 }]} />
        <View style={[styles.street, styles.lane, { top: 150 }]} />
        <View style={[styles.street, styles.lane, { top: 214 }]} />
        <View style={[styles.avenue, { left: '22%' }]} />
        <View style={[styles.avenue, styles.wide, { left: '58%' }]} />
        <View style={[styles.avenue, { left: '82%' }]} />
      </View>
      <Animated.View style={[styles.disc, { backgroundColor: color }, disc]} />
      <Animated.View style={[styles.face, face]}>
        <Avatar person={person} size={44} letterSize={17} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  map: {
    height: HEIGHT,
    backgroundColor: colors.subtleFill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  // Bigger than the box and tilted, so no street ends inside it.
  streets: {
    position: 'absolute',
    top: -60,
    bottom: -60,
    left: -40,
    right: -40,
    transform: [{ rotate: '-9deg' }],
  },
  street: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 12,
    backgroundColor: colors.card,
  },
  lane: {
    height: 7,
  },
  avenue: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 7,
    backgroundColor: colors.card,
  },
  wide: {
    width: 12,
  },
  park: {
    position: 'absolute',
    width: '30%',
    height: 64,
    borderRadius: radius.sm,
    backgroundColor: '#DDEBDF', // the real map's park green
  },
  disc: {
    position: 'absolute',
    width: DISC,
    height: DISC,
    borderRadius: radius.pill,
  },
  face: {
    padding: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    ...shadow.floating,
  },
});
