// The pins drawn on the map.
//
// MapPin, one per roommate:
//   live   (spot < 5 min old)  → a soft ring in their status colour pulses out from the pin
//   recent                     → still pin + a little "12m ago" tag underneath
//   idle   (spot > 24 h old)   → faded pin + hollow grey ring on its corner + "2d ago"
//   off    (not sharing)       → never drawn any more: people who aren't sharing have no pin
//                                 (only a faded avatar in MapAvatarRow). Kept for safety.
// The coloured outline is their status colour; the inside is their profile colour.
// The selected pin grows a little.
//
// HomePin: the black rounded square with a house (HomeMark), plus the suite's name.
// The home picker (MapHomePicker.tsx) holds a HomeMark still in the middle of the screen.
//
// These are plain React Native views, so the phone map (Map step 6) can reuse them.

import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { House } from 'lucide-react-native';

import type { MapPerson, SuiteHome } from '../../data/mockMap';
import type { Freshness } from '../../lib/mapCopy';
import { avatarColors, colors, fonts, motion, radius, shadow, statusColors } from '../../theme';

export const PIN_SIZE = 52;
const PULSE_MS = 2000;
const SELECTED_SCALE = 1.12;

type Props = {
  person: MapPerson;
  fresh: Freshness;
  ago: string | null; // "12m ago", or null for no tag
  selected: boolean;
  onPress: () => void;
};

export function MapPin({ person, fresh, ago, selected, onPress }: Props) {
  const off = fresh === 'off';
  const avatar = off ? { bg: colors.subtleFill, text: colors.textMuted } : avatarColors[person.color];
  // Their real status, sharing or not. No status right now: a plain hairline.
  const outline = person.status ? statusColors[person.status].dot : colors.hairline;

  const scale = useSharedValue(1);
  useEffect(() => {
    scale.set(withTiming(selected ? SELECTED_SCALE : 1, { duration: motion.normal, easing: Easing.out(Easing.cubic) }));
  }, [selected, scale]);
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${person.name} on the map`}
      style={styles.slot}
    >
      {fresh === 'live' && <PulseRing color={outline} />}
      <Animated.View style={[styles.pin, { borderColor: outline }, (fresh === 'idle' || off) && styles.faded, grow]}>
        <View style={[styles.face, { backgroundColor: avatar.bg }]}>
          <Text style={[styles.initial, { color: avatar.text }]}>{Array.from(person.name)[0]?.toUpperCase()}</Text>
        </View>
      </Animated.View>
      {fresh === 'idle' && <View style={styles.idleRing} />}
      {ago && (
        <View pointerEvents="none" style={styles.tagStrip}>
          <View style={styles.tag}>
            <Text style={styles.tagText}>{ago}</Text>
          </View>
        </View>
      )}
    </Pressable>
  );
}

// A circle that grows out from behind the pin and fades, over and over.
function PulseRing({ color }: { color: string }) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) return;
    progress.set(withRepeat(withTiming(1, { duration: PULSE_MS, easing: Easing.out(Easing.quad) }), -1, false));
    return () => cancelAnimation(progress);
  }, [reduceMotion, progress]);

  const ring = useAnimatedStyle(() => ({
    opacity: 0.35 * (1 - progress.value),
    transform: [{ scale: 1 + progress.value * 1.3 }],
  }));

  if (reduceMotion) return null;
  return <Animated.View pointerEvents="none" style={[styles.pulse, { backgroundColor: color }, ring]} />;
}

export function HomePin({ home, onPress }: { home: SuiteHome; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="The suite's home spot" style={styles.slot}>
      <HomeMark />
      <View pointerEvents="none" style={styles.tagStrip}>
        <View style={styles.tag}>
          <Text style={[styles.tagText, styles.homeTagText]} numberOfLines={1}>
            {home.name}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

export function HomeMark() {
  return (
    <View style={styles.home}>
      <House size={24} color={colors.onPrimary} strokeWidth={2.2} />
    </View>
  );
}

const styles = StyleSheet.create({
  // A fixed-size box centred on the spot. Tags hang below it without moving the centre.
  slot: {
    width: PIN_SIZE,
    height: PIN_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pin: {
    width: PIN_SIZE,
    height: PIN_SIZE,
    borderRadius: radius.pill,
    borderWidth: 3.5,
    padding: 3,
    backgroundColor: colors.card,
    ...shadow.floating,
  },
  face: {
    flex: 1,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
  },
  faded: {
    opacity: 0.5,
  },
  idleRing: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 16,
    height: 16,
    borderRadius: radius.pill,
    borderWidth: 3,
    borderColor: '#9A9DA5',
    backgroundColor: colors.card,
  },
  pulse: {
    position: 'absolute',
    width: PIN_SIZE,
    height: PIN_SIZE,
    borderRadius: radius.pill,
  },
  // Wider than the pin, so the tag inside can be as long as it needs without wrapping.
  tagStrip: {
    position: 'absolute',
    top: PIN_SIZE + 4,
    left: -60,
    right: -60,
    alignItems: 'center',
  },
  tag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  tagText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.textMuted,
  },
  home: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.floating,
  },
  homeTagText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
});
