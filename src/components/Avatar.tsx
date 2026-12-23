// One person's little round avatar, used everywhere in the app:
//   (📷) their photo, if they have one (Settings → Profile)
//   (🦊) otherwise their avatar emoji on their colour, if they picked one
//   (J)  otherwise their first letter, in their colour.
//
// A photo is drawn ON TOP of the emoji / letter and fades in once it has loaded, so there's
// never an empty circle: while it loads (or if it can't, say offline on the web) you see the
// emoji or letter underneath. How a photo's path becomes a picture: src/lib/photoLinks.ts.
//
// Once the photo has faded in, what's underneath is taken away. Otherwise a faded avatar (a
// muted roommate, someone not picked for a plan) shows both on Android: it makes each layer
// see-through on its own, so the emoji shines through the photo.
//
// It only draws the circle. Anything around it (measuring it for the roommate
// page's flight, a selected ring, a corner dot, a "cut out" border) stays with
// whoever uses it: pass a `style` for borders or position.
//
// It's an Animated.View so a CSS-style transition passed in `style` (like the
// colour fade on the Home card) still works.

import { useEffect, useState } from 'react';
import type { ComponentProps } from 'react';
import { StyleSheet } from 'react-native';
import type { StyleProp, TextStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { Image } from 'expo-image';

import { usePhotoUri } from '../lib/photoLinks';

import { avatarColors, colors, fonts, radius } from '../theme';
import type { AvatarColorKey } from '../theme';

export type AvatarPerson = {
  name: string;
  color: AvatarColorKey;
  emoji?: string | null; // null / missing = their initial
  photo?: string | null; // their photo's path in Storage; null / missing = no photo
};

const PHOTO_FADE_MS = 150;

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
  const photoUri = usePhotoUri(person.photo);

  // Which photo is on screen, and which one has finished fading in (by path, so a new photo starts over).
  const [displayed, setDisplayed] = useState<string | null>(null);
  const [settled, setSettled] = useState<string | null>(null);
  useEffect(() => {
    if (!displayed) return;
    const timer = setTimeout(() => setSettled(displayed), PHOTO_FADE_MS);
    return () => clearTimeout(timer);
  }, [displayed]);
  const covered = !!photoUri && !!person.photo && settled === person.photo;

  return (
    <Animated.View
      style={[styles.circle, { width: size, height: size, backgroundColor: tone.bg }, style, covered && !muted && styles.covered]}
      accessible={!!accessibilityLabel}
      accessibilityLabel={accessibilityLabel}
    >
      {covered ? null : person.emoji ? (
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
      {photoUri && person.photo && (
        <Image
          source={{ uri: photoUri, cacheKey: person.photo }} // saved on the phone by path, not by link
          style={[StyleSheet.absoluteFill, muted && styles.mutedPhoto]}
          transition={PHOTO_FADE_MS}
          onDisplay={() => setDisplayed(person.photo ?? null)}
          accessible={false}
        />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  circle: {
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden', // photos get clipped to the circle
  },
  covered: {
    backgroundColor: 'transparent', // or their colour would tint a faded photo
  },
  letter: {
    fontFamily: fonts.extraBold,
  },
  emoji: {
    textAlign: 'center', // no font of ours: the phone's own emoji font draws it
  },
  mutedPhoto: {
    opacity: 0.45, // someone not sharing on the map: their photo, faded
  },
});
