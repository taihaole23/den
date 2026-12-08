// The big avatar circle on the profile step (and on Settings → Profile).
// - The letter follows what you type (and fades over when it changes).
// - An avatar emoji, if you picked one, shows instead of the letter (same fade).
// - A new colour or emoji morphs in smoothly, with a quick squish → pop → settle.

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
import { avatarEmojiName, isAvatarEmoji } from '../../lib/avatarEmoji';
import { avatarColors, fonts, radius, shadow } from '../../theme';
import type { AvatarColorKey } from '../../theme';

const SIZE = 120;
const EMOJI_SIZE = 64; // a bit over half the circle, like the small Avatar
const EMPTY_OPACITY = 0.35;
const colourEase = { duration: 260, easing: Easing.out(Easing.cubic) };

type Props = {
  name: string;
  color: AvatarColorKey;
  emoji?: string | null; // null / missing = the letter
};

export function ProfileAvatar({ name, color, emoji = null }: Props) {
  const { bg, text } = avatarColors[color];
  const bgColour = useSharedValue(bg);
  const textColour = useSharedValue(text);
  const scale = useSharedValue(1);
  const firstRender = useRef(true);

  useEffect(() => {
    // withTiming can animate between two colours, not just numbers.
    bgColour.set(withTiming(bg, colourEase));
    textColour.set(withTiming(text, colourEase));
  }, [bg, text, bgColour, textColour]);

  // The bounce, when the colour or the emoji changes.
  useEffect(() => {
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
  }, [bg, emoji, scale]);

  const circleStyle = useAnimatedStyle(() => ({
    backgroundColor: bgColour.value,
    transform: [{ scale: scale.value }],
  }));
  const letterStyle = useAnimatedStyle(() => ({ color: textColour.value }));

  // First letter of the name. Array.from keeps emoji in one piece.
  const initial = Array.from(name.trim())[0]?.toUpperCase();

  // A faint "?" until there's a name. (On a wrapper, because SwapText runs its own fade on the letter.)
  const filled = !!(emoji || initial);
  const letterOpacity = useSharedValue(filled ? 1 : EMPTY_OPACITY);
  useEffect(() => {
    letterOpacity.set(withTiming(filled ? 1 : EMPTY_OPACITY, colourEase));
  }, [filled, letterOpacity]);
  const letterHolderStyle = useAnimatedStyle(() => ({ opacity: letterOpacity.value }));

  return (
    <Animated.View
      style={[styles.circle, circleStyle]}
      accessible
      accessibilityLabel={`Your avatar: ${emoji ? (avatarEmojiName(emoji) ?? emoji) : 'your initial'}, ${color}`}
    >
      <Animated.View style={letterHolderStyle}>
        {/* One SwapText for both, so letter ↔ emoji fades across like any other change.
            styleFor sizes whatever is on screen: the old letter keeps its look while it fades. */}
        <SwapText style={[styles.letter, letterStyle]} styleFor={(shown) => (isAvatarEmoji(shown) ? styles.emoji : null)}>
          {emoji ?? initial ?? '?'}
        </SwapText>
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
  // (Figtree has no emoji in it, so the phone's own emoji font draws them.)
  emoji: {
    fontSize: EMOJI_SIZE,
    lineHeight: EMOJI_SIZE * 1.25,
    textAlign: 'center',
  },
});
