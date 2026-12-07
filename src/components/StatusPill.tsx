// A pastel status pill:  ( ● Sleeping )
// For "Home" and "Down to hang" the dot gently pulses: a soft ring grows
// out of it and fades, then rests before the next pulse.
//
// `expired` = the status has run out: the pill turns the neutral "Out" greys and the
// dot goes hollow, outlined in the old status colour:  ( ○ Studying )
// The change fades over ~250 ms (CSS-style transitions, like MyStatusCard), no bounce.
//
// When the status itself changes (say Jordan goes from Home to Sleeping, arriving live),
// the pill morphs instead of snapping:
//   - the colours fade across (~250 ms)
//   - the dot gives one small pop
//   - the old word fades out upwards, the new one fades in from below
//   - the pill's width glides to fit the new word
// (With "reduce motion" on in the phone's settings, the word just swaps.)

import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { fonts, motion, radius, statusColors } from '../theme';
import type { StatusKey } from '../theme';
import { statusLabels } from './statusIcons';

// Statuses that mean "come find me", so they get a little heartbeat.
const PULSING: StatusKey[] = ['home', 'hang'];

const DOT_SIZE = 7;
const PULSE_MS = 2000; // one full cycle, including the rest at the end
const DOT_RING = 1.5; // outline width of the dot (only visible once it's hollow)
const FADE = { transitionDuration: 250, transitionTimingFunction: 'ease-out' } as const;
const grey = statusColors.out;

// The word swap (same feel as SwapText).
const LINE = 18; // label height; the label box clips to it while words drift
const SHIFT = 5; // px the words drift while swapping
const wordOut = { duration: 90, easing: Easing.in(Easing.quad) };
const wordIn = { duration: 160, easing: Easing.out(Easing.cubic) };
const widthGlide = { duration: motion.normal, easing: Easing.inOut(Easing.cubic) };
// The dot's pop: up, then settle (timed, no spring wobble).
const popUp = { duration: 120, easing: Easing.out(Easing.quad) };
const popSettle = { duration: 180, easing: Easing.inOut(Easing.quad) };

type Props = {
  status: StatusKey;
  expired?: boolean;
};

export function StatusPill({ status, expired = false }: Props) {
  const c = statusColors[status];
  const reduceMotion = useReducedMotion(); // respect the phone's "reduce motion" setting
  const shouldPulse = PULSING.includes(status) && !reduceMotion && !expired;

  // Goes 0 → 1 over and over. The ring's size and fade are worked out from it.
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!shouldPulse) return;
    progress.set(withRepeat(withTiming(1, { duration: PULSE_MS, easing: Easing.linear }), -1));
    return () => {
      cancelAnimation(progress);
      progress.set(0);
    };
  }, [shouldPulse, progress]);

  const ringStyle = useAnimatedStyle(() => ({
    // Grow and fade during the first 70% of the cycle, then stay hidden (the rest).
    opacity: interpolate(progress.value, [0, 0.7, 1], [0.55, 0, 0]),
    transform: [{ scale: interpolate(progress.value, [0, 0.7, 1], [1, 2.6, 2.6]) }],
  }));

  // ─── The word ───
  // `shown` is the status whose word is on screen. It lags behind `status` while the
  // old word fades out, then catches up.
  const [shown, setShown] = useState(status);
  const word = reduceMotion ? status : shown;
  const wordOpacity = useSharedValue(1);
  const wordY = useSharedValue(0);
  const dotScale = useSharedValue(1);

  // 1. Status changed: pop the dot, fade the old word out, then show the new one.
  useEffect(() => {
    if (status === shown || reduceMotion) return;
    dotScale.set(withSequence(withTiming(1.45, popUp), withTiming(1, popSettle)));
    wordY.set(withTiming(-SHIFT, wordOut));
    wordOpacity.set(
      withTiming(0, wordOut, (finished) => {
        if (finished) scheduleOnRN(setShown, status);
      }),
    );
    // (If it changes again mid-fade, this runs again and the newest status wins.)
  }, [status, shown, reduceMotion, dotScale, wordY, wordOpacity]);

  // 2. The new word is on screen: bring it in from just below.
  useEffect(() => {
    if (wordOpacity.get() === 1) return; // first appearance (or reduce motion): nothing to do
    wordY.set(withSequence(withTiming(SHIFT, { duration: 0 }), withTiming(0, wordIn)));
    wordOpacity.set(withTiming(1, wordIn));
  }, [shown, wordY, wordOpacity]);

  // 3. The pill's width follows the word. The word measures itself; the box around it
  //    animates to that width (like AutoHeight does for height).
  const width = useSharedValue(0);
  const [measured, setMeasured] = useState(false);
  const onWordLayout = (e: LayoutChangeEvent) => {
    const next = Math.ceil(e.nativeEvent.layout.width);
    if (!measured) {
      width.set(next); // first time: just be the right size
      setMeasured(true);
    } else {
      width.set(reduceMotion ? next : withTiming(next, widthGlide));
    }
  };

  const wordStyle = useAnimatedStyle(() => ({
    opacity: wordOpacity.value,
    transform: [{ translateY: wordY.value }],
  }));
  const widthStyle = useAnimatedStyle(() => ({ width: width.value }));
  const dotPopStyle = useAnimatedStyle(() => ({ transform: [{ scale: dotScale.value }] }));

  const wordColor = expired ? grey.tagText : statusColors[word].tagText;

  return (
    <Animated.View
      style={[
        styles.pill,
        { backgroundColor: expired ? grey.tagBg : c.tagBg, transitionProperty: 'backgroundColor', ...FADE },
      ]}
    >
      <Animated.View style={[styles.dotHolder, dotPopStyle]}>
        {shouldPulse && (
          <Animated.View style={[styles.dot, styles.ring, { backgroundColor: c.dot }, ringStyle]} />
        )}
        {/* Always outlined in the status colour; going hollow = the middle fades to the pill's grey. */}
        <Animated.View
          style={[
            styles.dot,
            styles.dotOutline,
            {
              borderColor: c.dot,
              backgroundColor: expired ? grey.tagBg : c.dot,
              transitionProperty: ['backgroundColor', 'borderColor'],
              ...FADE,
            },
          ]}
        />
      </Animated.View>

      {/* Until it's measured once, the word just sits here at its own size. After that the
          box has an animated width, and the word lives in a wide strip inside it, so it can
          always be its natural width (the box clips whatever pokes out mid-glide). */}
      <Animated.View style={[styles.wordBox, measured && widthStyle]}>
        <View style={measured && styles.wordStrip}>
          <Animated.View onLayout={onWordLayout} style={wordStyle}>
            <Animated.Text
              style={[styles.label, { color: wordColor, transitionProperty: 'color', ...FADE }]}
              numberOfLines={1}
            >
              {statusLabels[word]}
            </Animated.Text>
          </Animated.View>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

// The same pill as a plain picture: no pulse, no morphing, nothing measured. Much cheaper,
// for when lots of frozen copies are drawn at once (a row turning to dust, see DustAway).
export function StillStatusPill({ status, expired = false }: Props) {
  const c = statusColors[status];
  return (
    <View style={[styles.pill, { backgroundColor: expired ? grey.tagBg : c.tagBg }]}>
      <View style={styles.dotHolder}>
        <View style={[styles.dot, styles.dotOutline, { borderColor: c.dot, backgroundColor: expired ? grey.tagBg : c.dot }]} />
      </View>
      <View style={styles.wordBox}>
        <Text style={[styles.label, { color: expired ? grey.tagText : c.tagText }]} numberOfLines={1}>
          {statusLabels[status]}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
  },
  dotHolder: {
    width: DOT_SIZE,
    height: DOT_SIZE,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: radius.pill,
  },
  dotOutline: {
    borderWidth: DOT_RING,
  },
  ring: {
    position: 'absolute',
  },
  wordBox: {
    height: LINE,
    overflow: 'hidden',
  },
  // Wide enough for any status word, so the word is never squeezed while the box glides.
  wordStrip: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 240,
    flexDirection: 'row',
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 14,
    lineHeight: LINE,
  },
});
