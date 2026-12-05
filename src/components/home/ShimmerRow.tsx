// A stand-in roommate row, shown only the very first time Home loads (when there's
// no copy on the device yet). Same size and shape as RoommateRow, with grey shapes
// where the avatar, name and pill go, gently breathing until the real rows arrive.
//
//   (  )  ▬▬▬▬▬▬▬▬            (▬▬▬▬▬)
//         ▬▬▬▬▬

import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { colors, radius, shadow, space } from '../../theme';

const BREATH_MS = 800; // one fade down (and the same back up)
const LOWEST = 0.45; // how faint the grey shapes get

// `index` offsets each row a little, so they breathe in a gentle wave.
export function ShimmerRow({ index = 0 }: { index?: number }) {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) return;
    opacity.set(
      withDelay(
        index * 120,
        withRepeat(withTiming(LOWEST, { duration: BREATH_MS, easing: Easing.inOut(Easing.quad) }), -1, true)
      )
    );
    return () => cancelAnimation(opacity);
  }, [index, opacity, reduceMotion]);

  const breathe = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <View style={styles.row} accessible accessibilityLabel="Loading roommates">
      <Animated.View style={[styles.avatar, breathe]} />
      <View style={styles.text}>
        <Animated.View style={[styles.bar, styles.name, breathe]} />
        <Animated.View style={[styles.bar, styles.note, breathe]} />
      </View>
      <Animated.View style={[styles.pill, breathe]} />
    </View>
  );
}

const styles = StyleSheet.create({
  // Matches RoommateRow's padding and avatar size, so nothing jumps when the real rows arrive.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md + 2,
    paddingVertical: space.md,
    paddingLeft: space.md + 2,
    paddingRight: space.lg,
    borderRadius: radius.cardLg,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
  },
  text: {
    flex: 1,
    gap: 10,
  },
  bar: {
    height: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
  },
  name: {
    width: '45%',
  },
  note: {
    width: '30%',
  },
  pill: {
    width: 78,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
  },
});
