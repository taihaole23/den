// One person's little round avatar, used everywhere in the app:
//   (🦊) their avatar emoji on their colour, if they picked one (Settings → Profile)
//   (J)  otherwise their first letter, in their colour.
// A later step teaches it photos, so every screen gets them at once.
//
// It only draws the circle. Anything around it (measuring it for the roommate
// page's flight, a selected ring, a corner dot, a "cut out" border) stays with
// whoever uses it: pass a `style` for borders or position.
//
// It's an Animated.View so a CSS-style transition passed in `style` (like the
// colour fade on the Home card) still works.

import type { ComponentProps } from 'react';
import { StyleSheet } from 'react-native';
import type { StyleProp, TextStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { avatarColors, colors, fonts, radius } from '../theme';
import type { AvatarColorKey } from '../theme';

export type AvatarPerson = {
  name: string;
  color: AvatarColorKey;
  emoji?: string | null; // null / missing = their initial
};

// How big an emoji is drawn, compared with the circle. Bigger than a letter (40%):
// an emoji has empty space around its picture, a letter doesn't.
const EMOJI_SCALE = 0.56;

type Props = {
  person: AvatarPerson;
  size: number;
  letterSize?: number; // default: 40% of the circle (an emoji ignores it: see EMOJI_SCALE)
  muted?: boolean; // grey instead of their colour (a map pin for someone not sharing)
  style?: ComponentProps<typeof Animated.View>['style']; // Animated's type, so CSS transitions are allowed
  letterStyle?: StyleProp<TextStyle>; // letters only
  accessibilityLabel?: string; // none = decorative, screen readers skip it
};

// First letter of the name. Array.from keeps an emoji in one piece, and
// trimming means a name that starts with spaces still gets a letter.
export function initialOf(name: string) {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '?';
}

export function Avatar({ person, size, letterSize, muted = false, style, letterStyle, accessibilityLabel }: Props) {
  const tone = muted ? { bg: colors.subtleFill, text: colors.textMuted } : avatarColors[person.color];

  return (
    <Animated.View
      style={[styles.circle, { width: size, height: size, backgroundColor: tone.bg }, style]}
      accessible={!!accessibilityLabel}
      accessibilityLabel={accessibilityLabel}
    >
      {person.emoji ? (
        <Animated.Text
          style={[styles.emoji, { fontSize: size * EMOJI_SCALE, lineHeight: size * EMOJI_SCALE * 1.25 }]}
          allowFontScaling={false} // it has to fit its circle, whatever the phone's text size
        >
          {person.emoji}
        </Animated.Text>
      ) : (
        <Animated.Text style={[styles.letter, { color: tone.text, fontSize: letterSize ?? size * 0.4 }, letterStyle]}>
          {initialOf(person.name)}
        </Animated.Text>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  circle: {
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden', // photos (later) get clipped to the circle
  },
  letter: {
    fontFamily: fonts.extraBold,
  },
  emoji: {
    textAlign: 'center', // no font of ours: the phone's own emoji font draws it
  },
});
