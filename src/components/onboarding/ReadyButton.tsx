// A big pill button that's grey until it's ready, then fades to black.
// Used for "Continue" (profile) and "Join suite" (find your suite).
//
//   <ReadyButton label="Continue" enabled={ready} onPress={...} />
//   <ReadyButton label="Continue" enabled={ready} busy={saving} onPress={...} />
//
// busy = "working on it": the label fades out, a small spinner fades in, and taps
// are ignored until it's done. The button stays black the whole time.

import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { PressableScale } from '../PressableScale';
import { colors, motion, radius, type } from '../../theme';

type Props = {
  label: string;
  enabled: boolean;
  busy?: boolean;
  onPress: () => void;
};

const ease = { duration: motion.normal, easing: Easing.out(Easing.quad) };

export function ReadyButton({ label, enabled, busy = false, onPress }: Props) {
  const on = useSharedValue(enabled ? 1 : 0);
  const working = useSharedValue(busy ? 1 : 0);

  useEffect(() => {
    on.set(withTiming(enabled || busy ? 1 : 0, ease));
  }, [enabled, busy, on]);

  useEffect(() => {
    working.set(withTiming(busy ? 1 : 0, ease));
  }, [busy, working]);

  const buttonStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.value, [0, 1], [colors.subtleFill, colors.primary]),
  }));
  const textStyle = useAnimatedStyle(() => ({
    color: interpolateColor(on.value, [0, 1], [colors.textMuted, colors.onPrimary]),
    opacity: 1 - working.value,
    transform: [{ scale: 1 - working.value * 0.08 }], // shrinks a touch as it fades
  }));
  const spinnerStyle = useAnimatedStyle(() => ({
    opacity: working.value,
    transform: [{ scale: 0.8 + working.value * 0.2 }],
  }));

  return (
    <PressableScale
      onPress={onPress}
      disabled={!enabled || busy}
      accessibilityRole="button"
      accessibilityLabel={busy ? `${label}, saving` : label}
      accessibilityState={{ disabled: !enabled || busy, busy }}
    >
      <Animated.View style={[styles.button, buttonStyle]}>
        <Animated.Text style={[styles.text, textStyle]}>{label}</Animated.Text>
        {/* Sits on top of the label, invisible until busy. */}
        <Animated.View style={[styles.spinner, spinnerStyle]} pointerEvents="none">
          <ActivityIndicator size="small" color={colors.onPrimary} />
        </Animated.View>
      </Animated.View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 56,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    ...type.button,
    fontSize: 17,
  },
  spinner: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
