// den. theme — every colour, font, size, radius and shadow lives here.
// Screens should import from this file instead of hard-coding values.

import type { TextStyle, ViewStyle } from 'react-native';

// ─── Colours ────────────────────────────────────────────────────────────────
export const colors = {
  background: '#F2F3F5', // soft grey app background
  card: '#FFFFFF',
  text: '#111114',
  textMuted: '#6B6E76',
  primary: '#111114', // black main-action buttons
  onPrimary: '#FFFFFF', // text on black buttons
  hairline: '#D6D8DC',
  subtleFill: '#ECEDEF',
} as const;

// ─── Status colours ─────────────────────────────────────────────────────────
export type StatusKey = 'home' | 'sleeping' | 'studying' | 'guests' | 'out' | 'hang';

export type StatusColors = {
  tagBg: string; // pill background
  tagText: string; // pill text
  dot: string; // little coloured dot
};

export const statusColors: Record<StatusKey, StatusColors> = {
  home: { tagBg: '#E3F6E8', tagText: '#1E7A3C', dot: '#3DBE6A' },
  sleeping: { tagBg: '#ECE8FF', tagText: '#4B37B8', dot: '#8B7CF6' },
  studying: { tagBg: '#FFF1D6', tagText: '#8A5200', dot: '#F5B342' },
  guests: { tagBg: '#FFE4EF', tagText: '#B4235F', dot: '#F06A9E' },
  out: { tagBg: '#ECEDEF', tagText: '#50535B', dot: '#9A9DA5' },
  hang: { tagBg: '#FFE6E0', tagText: '#B8391F', dot: '#FF7A59' },
};

// ─── Calendar kind colours ──────────────────────────────────────────────────
// Busy (the default) has no colour of its own: it wears the person's avatar colour, so a
// week reads as theirs. Free and Team need colours that no avatar colour can be mistaken for:
// - Free is open space: near-white with a hairline edge, quieter than any event.
// - Team (group activities) is solid deep teal with white text. No avatar or status colour is
//   teal, and being solid (like the black Plan tag) marks it as a group thing, not "me, busy".
export const kindColors = {
  free: { tagBg: '#F7F8F9', tagText: '#6B6E76', dot: '#D6D8DC' },
  team: { tagBg: '#16756E', tagText: '#FFFFFF', dot: '#16756E' },
} as const satisfies Record<string, StatusColors>;

// ─── Profile colours ────────────────────────────────────────────────────────
// Each person picks one during onboarding. Used for their avatar circle.
export type AvatarColorKey = 'lavender' | 'mint' | 'pink' | 'grey' | 'peach' | 'butter' | 'sky';

export const avatarColors: Record<AvatarColorKey, { bg: string; text: string }> = {
  lavender: { bg: '#E2DCFF', text: '#4B37B8' },
  mint: { bg: '#D9F2E1', text: '#1E7A3C' },
  pink: { bg: '#FFDBE9', text: '#B4235F' },
  grey: { bg: '#E2E3E6', text: '#50535B' },
  peach: { bg: '#FFDDD4', text: '#B8391F' },
  butter: { bg: '#FFECC2', text: '#8A5200' },
  sky: { bg: '#D3E8FF', text: '#1F5FA8' },
};

// The six offered on the profile screen, in the order shown.
// (Grey isn't offered, but stays for existing people like Alex.)
export const pickableAvatarColors: AvatarColorKey[] = ['lavender', 'mint', 'pink', 'butter', 'sky', 'peach'];

// All seven, grey last: Settings → Profile offers every one.
export const allAvatarColors: AvatarColorKey[] = [...pickableAvatarColors, 'grey'];

// ─── Fonts ──────────────────────────────────────────────────────────────────
// Each weight of Figtree is a separate font file with its own name.
// On Android, `fontWeight` does NOT pick a weight of a custom font,
// so always choose the weight by fontFamily (e.g. fonts.bold).
// These names must match the keys passed to useFonts() in App.tsx.
export const fonts = {
  medium: 'Figtree_500Medium',
  semiBold: 'Figtree_600SemiBold',
  bold: 'Figtree_700Bold',
  extraBold: 'Figtree_800ExtraBold',
} as const;

// ─── Text styles ────────────────────────────────────────────────────────────
// Ready-to-use text styles. Nothing smaller than 12px.
export const type = {
  // Big lowercase screen titles, e.g. "who's home."
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 32,
    lineHeight: 36,
    letterSpacing: -0.8,
    color: colors.text,
  },
  heading: {
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.3,
    color: colors.text,
  },
  bodyLarge: {
    fontFamily: fonts.medium,
    fontSize: 17,
    lineHeight: 24,
    color: colors.text,
  },
  body: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  button: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.onPrimary,
  },
  label: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.textMuted,
  },
  caption: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.textMuted,
  },
} satisfies Record<string, TextStyle>;

// ─── Corner radii ───────────────────────────────────────────────────────────
export const radius = {
  sm: 12,
  md: 18,
  card: 24, // standard cards
  cardLg: 30, // big hero cards / sheets
  pill: 999, // fully rounded buttons, chips, tags
} as const;

// ─── Spacing ────────────────────────────────────────────────────────────────
export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

// Minimum touch target size
export const touchTarget = 44;

// ─── Shadows ────────────────────────────────────────────────────────────────
// Soft, very low opacity. `boxShadow` works on Android, iOS and web.
export const shadow = {
  card: { boxShadow: '0px 4px 16px rgba(17, 17, 20, 0.06)' },
  floating: { boxShadow: '0px 8px 24px rgba(17, 17, 20, 0.10)' },
} satisfies Record<string, ViewStyle>;

// ─── Motion ─────────────────────────────────────────────────────────────────
// Quick and subtle: 150–300ms.
export const motion = {
  fast: 150,
  normal: 220,
  slow: 300,
  pressScale: 0.96, // how much buttons shrink when pressed
} as const;

export const theme = { colors, statusColors, kindColors, fonts, type, radius, space, touchTarget, shadow, motion };
export default theme;
