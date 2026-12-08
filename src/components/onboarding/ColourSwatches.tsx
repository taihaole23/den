// A row of round colour swatches. The chosen one grows a little and a black
// ring fades in around it. Picking a new one gives a light haptic.

import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import * as Haptics from '../../lib/haptics';

import { PressableScale } from '../PressableScale';
import { avatarColors, colors, radius } from '../../theme';
import type { AvatarColorKey } from '../../theme';

const SWATCH = 48;
const ease = { duration: 200, easing: Easing.out(Easing.cubic) };

type Props = {
  options: AvatarColorKey[];
  value: AvatarColorKey;
  onChange: (color: AvatarColorKey) => void;
  size?: number; // each swatch's width; 48 unless the row needs them smaller (7 on a narrow phone)
};

export function ColourSwatches({ options, value, onChange, size = SWATCH }: Props) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {options.map((key) => (
        <Swatch
          key={key}
          colorKey={key}
          size={size}
          selected={key === value}
          onPress={() => {
            if (key === value) return;
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            onChange(key);
          }}
        />
      ))}
    </View>
  );
}

type SwatchProps = { colorKey: AvatarColorKey; size: number; selected: boolean; onPress: () => void };

function Swatch({ colorKey, size, selected, onPress }: SwatchProps) {
  const on = useSharedValue(selected ? 1 : 0); // 0 = plain, 1 = chosen

  useEffect(() => {
    on.set(withTiming(selected ? 1 : 0, ease));
  }, [selected, on]);

  const swatchStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + 0.06 * on.value }],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: on.value,
    transform: [{ scale: 0.85 + 0.15 * on.value }],
  }));

  return (
    <PressableScale
      onPress={onPress}
      haptic={false} // the row fires its own, only for a new pick
      scaleTo={0.9}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={colorKey}
      hitSlop={4}
    >
      <Animated.View
        style={[styles.swatch, { width: size, height: size, backgroundColor: avatarColors[colorKey].bg }, swatchStyle]}
      >
        <Animated.View pointerEvents="none" style={[styles.ring, ringStyle]} />
      </Animated.View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 2, // room for the chosen one's ring at the ends
  },
  swatch: {
    borderRadius: radius.pill,
  },
  ring: {
    position: 'absolute',
    top: -2,
    left: -2,
    right: -2,
    bottom: -2,
    borderRadius: radius.pill,
    borderWidth: 3,
    borderColor: colors.text,
  },
});
