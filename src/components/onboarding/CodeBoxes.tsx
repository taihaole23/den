// The row of digit boxes on the sign-in code screen:  [4][7][_][ ][ ][ ]
//
// The trick: it's really ONE invisible text field laid over the boxes. The boxes
// just draw what's been typed. That's why:
//   - typing moves to the next box, and Delete goes back one,
//   - pasting the whole code (even "Your code is 123 456") fills every box,
//   - the phone can offer the code from your email/messages above the keyboard.
//
// `tone` colours the boxes: 'idle' | 'checking' (dimmed) | 'success' (green) | 'error' (red).
// Bump `shakeKey` to shake the row; bump `bounceKey` for a happy little wave.
//
//   <CodeBoxes length={6} value={code} onChange={setCode} tone="idle" shakeKey={0} bounceKey={0} />

import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Platform, StyleSheet, TextInput } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { colors, fonts, motion, radius, shadow, statusColors } from '../../theme';

export type CodeTone = 'idle' | 'checking' | 'success' | 'error';

// Box colours for each tone: background / border / digit.
const toneColors: Record<CodeTone, { bg: string; border: string; text: string }> = {
  idle: { bg: colors.card, border: 'transparent', text: colors.text },
  checking: { bg: colors.card, border: 'transparent', text: colors.text },
  success: { bg: statusColors.home.tagBg, border: statusColors.home.dot, text: statusColors.home.tagText },
  error: { bg: statusColors.hang.tagBg, border: statusColors.hang.dot, text: statusColors.hang.tagText },
};
const ACTIVE_BORDER = colors.text; // the box you're about to type into
export const FOCUS_AFTER_SLIDE_MS = 400; // a little longer than the screen's slide-in

const easeOut = { duration: motion.normal, easing: Easing.out(Easing.quad) };
const nudge = (x: number, duration = 50) => withTiming(x, { duration, easing: Easing.inOut(Easing.quad) });

type Props = {
  length: number;
  value: string;
  onChange: (code: string) => void;
  tone: CodeTone;
  shakeKey: number; // change this number to shake
  bounceKey: number; // change this number to bounce
  disabled?: boolean; // no typing (while checking, or after success)
};

export function CodeBoxes({ length, value, onChange, tone, shakeKey, bounceKey, disabled }: Props) {
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const x = useSharedValue(0);
  const dim = useSharedValue(1);

  // Shake: quick left-right wobble that dies down, about 300ms (same as the invite-code box).
  useEffect(() => {
    if (shakeKey === 0) return; // not on first open
    x.set(withSequence(nudge(-10, 40), nudge(10), nudge(-7), nudge(7), nudge(-3), nudge(0, 40)));
  }, [shakeKey, x]);

  // While Supabase checks the code, the boxes dim a little.
  useEffect(() => {
    dim.set(withTiming(tone === 'checking' ? 0.55 : 1, { duration: motion.fast }));
  }, [tone, dim]);

  // Open the keyboard: once the screen has finished sliding in (focusing mid-slide
  // gets ignored), and again right away after a wrong code clears the row.
  const firstFocus = useRef(true);
  useEffect(() => {
    if (disabled) return;
    const t = setTimeout(() => inputRef.current?.focus(), firstFocus.current ? FOCUS_AFTER_SLIDE_MS : 0);
    firstFocus.current = false;
    return () => clearTimeout(t);
  }, [disabled]);

  const rowStyle = useAnimatedStyle(() => ({
    opacity: dim.value,
    transform: [{ translateX: x.value }],
  }));

  // The next empty box, or the last box once they're all full.
  const activeIndex = Math.min(value.length, length - 1);

  return (
    <Animated.View style={[styles.row, rowStyle]}>
      {Array.from({ length }, (_, i) => (
        <Box
          key={i}
          index={i}
          char={value[i] ?? ''}
          active={focused && !disabled && tone === 'idle' && i === activeIndex}
          tone={tone}
          bounceKey={bounceKey}
        />
      ))}

      {/* The invisible text field on top. It catches every tap, keystroke and paste. */}
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={(text) => onChange(text.replace(/\D/g, '').slice(0, length))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        // Keep the (hidden) cursor at the end, so Delete always removes the last digit.
        selection={{ start: value.length, end: value.length }}
        maxLength={Platform.OS === 'web' ? undefined : length} // web: let a long paste in, we trim it
        keyboardType="number-pad"
        inputMode="numeric"
        textContentType="oneTimeCode" // iPhone: suggests the code from Mail/Messages
        autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
        editable={!disabled}
        caretHidden
        selectionColor="transparent"
        style={styles.hiddenInput}
        accessibilityLabel={`${length}-digit code`}
      />
    </Animated.View>
  );
}

type BoxProps = {
  index: number;
  char: string;
  active: boolean;
  tone: CodeTone;
  bounceKey: number;
};

function Box({ index, char, active, tone, bounceKey }: BoxProps) {
  const target = toneColors[tone];
  const bg = useSharedValue(target.bg);
  const border = useSharedValue(active ? ACTIVE_BORDER : target.border);
  const textColor = useSharedValue(target.text);
  const y = useSharedValue(0);
  const digitScale = useSharedValue(1);
  const caret = useSharedValue(0);

  // Colours ease to the new tone (Reanimated can animate colour strings directly).
  useEffect(() => {
    bg.set(withTiming(target.bg, easeOut));
    textColor.set(withTiming(target.text, easeOut));
    border.set(withTiming(active ? ACTIVE_BORDER : target.border, { duration: motion.fast }));
  }, [target, active, bg, border, textColor]);

  // A digit lands: it pops in from slightly smaller.
  useEffect(() => {
    if (!char) return;
    digitScale.set(
      withSequence(
        withTiming(0.7, { duration: 0 }),
        withTiming(1, { duration: motion.fast, easing: Easing.out(Easing.cubic) }),
      ),
    );
  }, [char, digitScale]);

  // Success: each box hops up and down, a beat after the one on its left.
  useEffect(() => {
    if (bounceKey === 0) return;
    y.set(
      withDelay(
        index * 45,
        withSequence(
          withTiming(-12, { duration: 130, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 170, easing: Easing.in(Easing.quad) }),
        ),
      ),
    );
  }, [bounceKey, index, y]);

  // Blinking cursor in the active, empty box.
  const showCaret = active && !char;
  useEffect(() => {
    if (showCaret) {
      caret.set(1);
      caret.set(
        withRepeat(
          withSequence(withDelay(450, withTiming(0, { duration: 120 })), withDelay(330, withTiming(1, { duration: 120 }))),
          -1,
        ),
      );
    } else {
      cancelAnimation(caret);
      caret.set(0);
    }
  }, [showCaret, caret]);

  const boxStyle = useAnimatedStyle(() => ({
    backgroundColor: bg.value,
    borderColor: border.value,
    transform: [{ translateY: y.value }],
  }));
  const digitStyle = useAnimatedStyle(() => ({
    color: textColor.value,
    transform: [{ scale: digitScale.value }],
  }));
  const caretStyle = useAnimatedStyle(() => ({ opacity: caret.value }));

  return (
    <Animated.View style={[styles.box, boxStyle]} pointerEvents="none">
      {char ? (
        <Animated.Text style={[styles.digit, digitStyle]}>{char}</Animated.Text>
      ) : (
        <Animated.View style={[styles.caret, caretStyle]} />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  box: {
    flex: 1,
    maxWidth: 56,
    height: 64,
    borderRadius: radius.md,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  digit: {
    fontFamily: fonts.extraBold,
    fontSize: 28,
  },
  caret: {
    width: 2,
    height: 28,
    borderRadius: 1,
    backgroundColor: colors.text,
  },
  hiddenInput: {
    ...StyleSheet.absoluteFill,
    // Not fully 0: some phones won't offer the code autofill for a fully invisible field.
    opacity: 0.011,
    color: 'transparent',
    fontSize: 16, // 16+ stops iPhones zooming in when it's focused
  },
});
