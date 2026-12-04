// A big pill button that's grey until it's ready, then fades to black.
// Used for "Continue" (profile) and "Join suite" (find your suite).
//
//   <ReadyButton label="Continue" enabled={ready} onPress={...} />

import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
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
  onPress: () => void;
};

export function ReadyButton({ label, enabled, onPress }: Props) {
  const on = useSharedValue(enabled ? 1 : 0);

  useEffect(() => {
    on.set(withTiming(enabled ? 1 : 0, { duration: motion.normal, easing: Easing.out(Easing.quad) }));
  }, [enabled, on]);

  const buttonStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.value, [0, 1], [colors.subtleFill, colors.primary]),
  }));
  const textStyle = useAnimatedStyle(() => ({
    color: interpolateColor(on.value, [0, 1], [colors.textMuted, colors.onPrimary]),
  }));

  return (
    <PressableScale
      onPress={onPress}
      disabled={!enabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled }}
    >
      <Animated.View style={[styles.button, buttonStyle]}>
        <Animated.Text style={[styles.text, textStyle]}>{label}</Animated.Text>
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
});
