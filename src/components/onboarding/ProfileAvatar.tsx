// The big avatar circle on the profile step.
// - The letter follows what you type (and fades over when it changes).
// - A new colour morphs in smoothly, with a quick squish → pop → settle.

import { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { SwapText } from '../SwapText';
import { avatarColors, fonts, radius, shadow } from '../../theme';
import type { AvatarColorKey } from '../../theme';

const SIZE = 120;
const EMPTY_OPACITY = 0.35;
const colourEase = { duration: 260, easing: Easing.out(Easing.cubic) };

type Props = {
  name: string;
  color: AvatarColorKey;
};

export function ProfileAvatar({ name, color }: Props) {
  const { bg, text } = avatarColors[color];
  const bgColour = useSharedValue(bg);
  const textColour = useSharedValue(text);
  const scale = useSharedValue(1);
  const firstRender = useRef(true);

  useEffect(() => {
    // withTiming can animate between two colours, not just numbers.
    bgColour.set(withTiming(bg, colourEase));
    textColour.set(withTiming(text, colourEase));

    if (firstRender.current) {
      firstRender.current = false; // no bounce when the screen first opens
      return;
    }
    scale.set(
      withSequence(
        withTiming(0.94, { duration: 80, easing: Easing.out(Easing.quad) }),
        withTiming(1.06, { duration: 120, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: 140, easing: Easing.inOut(Easing.quad) }),
      ),
    );
  }, [bg, text, bgColour, textColour, scale]);

  const circleStyle = useAnimatedStyle(() => ({
    backgroundColor: bgColour.value,
    transform: [{ scale: scale.value }],
  }));
  const letterStyle = useAnimatedStyle(() => ({ color: textColour.value }));

  // First letter of the name. Array.from keeps emoji in one piece.
  const initial = Array.from(name.trim())[0]?.toUpperCase();

  // A faint "?" until there's a name. (On a wrapper, because SwapText runs its own fade on the letter.)
  const letterOpacity = useSharedValue(initial ? 1 : EMPTY_OPACITY);
  useEffect(() => {
    letterOpacity.set(withTiming(initial ? 1 : EMPTY_OPACITY, colourEase));
  }, [initial, letterOpacity]);
  const letterHolderStyle = useAnimatedStyle(() => ({ opacity: letterOpacity.value }));

  return (
    <Animated.View style={[styles.circle, circleStyle]} accessible accessibilityLabel={`Your avatar, ${color}`}>
      <Animated.View style={letterHolderStyle}>
        <SwapText style={[styles.letter, letterStyle]}>{initial ?? '?'}</SwapText>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  circle: {
    width: SIZE,
    height: SIZE,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.floating,
  },
  letter: {
    fontFamily: fonts.extraBold,
    fontSize: 52,
    lineHeight: 60,
  },
});
