// The 6-character invite code box on "find your suite."
//
// - Only letters and numbers get in, and they're made uppercase as you type.
// - Bump `shakeKey` (e.g. after a wrong code) and the box shakes side to side,
//   while its border flashes a warm red.
//
//   <CodeInput value={code} onChange={setCode} shakeKey={misses} error={wrong} />

import { useEffect } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { colors, fonts, radius, statusColors } from '../../theme';

export const CODE_LENGTH = 6;

const ERROR = statusColors.hang.dot; // warm red-orange
const nudge = (x: number, duration = 50) => withTiming(x, { duration, easing: Easing.inOut(Easing.quad) });

type Props = {
  value: string;
  onChange: (code: string) => void;
  onSubmit?: () => void;
  shakeKey: number; // change this number to shake
  error: boolean; // red border while true
};

export function CodeInput({ value, onChange, onSubmit, shakeKey, error }: Props) {
  const x = useSharedValue(0);
  const red = useSharedValue(error ? 1 : 0);

  // Shake: quick left-right wobble that dies down. About 300ms in all.
  useEffect(() => {
    if (shakeKey === 0) return; // not on first open
    x.set(withSequence(nudge(-10, 40), nudge(10), nudge(-7), nudge(7), nudge(-3), nudge(0, 40)));
  }, [shakeKey, x]);

  useEffect(() => {
    red.set(withTiming(error ? 1 : 0, { duration: 200, easing: Easing.out(Easing.quad) }));
  }, [error, red]);

  const boxStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }],
    borderColor: interpolateColor(red.value, [0, 1], [colors.hairline, ERROR]),
  }));

  return (
    <Animated.View style={[styles.box, boxStyle]}>
      <TextInput
        value={value}
        onChangeText={(text) => onChange(text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH))}
        onSubmitEditing={onSubmit}
        placeholder="••••••"
        placeholderTextColor={colors.hairline}
        style={styles.input}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
        maxLength={CODE_LENGTH}
        returnKeyType="go"
        accessibilityLabel="Invite code, 6 characters"
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: {
    height: 64,
    borderRadius: radius.pill,
    borderWidth: 2,
    backgroundColor: colors.background,
  },
  input: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.extraBold,
    fontSize: 30,
    letterSpacing: 10,
    color: colors.text,
    paddingHorizontal: 16,
  },
});
