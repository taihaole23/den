import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import {
  useFonts,
  Figtree_500Medium,
  Figtree_600SemiBold,
  Figtree_700Bold,
  Figtree_800ExtraBold,
} from '@expo-google-fonts/figtree';

import { colors, motion, radius, shadow, space, touchTarget, type } from './src/theme';

export default function App() {
  const [fontsLoaded] = useFonts({
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
    Figtree_800ExtraBold,
  });
  const [taps, setTaps] = useState(0);

  // Wait for Figtree so text never flashes in the default font.
  if (!fontsLoaded) return null;

  return (
    <View style={styles.screen}>
      <Animated.View
        entering={FadeInDown.duration(motion.slow)}
        style={styles.card}
      >
        <Text style={type.title}>hey there.</Text>
        <Text style={[type.body, styles.muted]}>
          {taps === 0
            ? "den.'s theme is loaded. Give the button a poke."
            : `Poked ${taps} ${taps === 1 ? 'time' : 'times'}. It likes that.`}
        </Text>

        <PillButton label="tap me" onPress={() => setTaps((n) => n + 1)} />
      </Animated.View>

      <StatusBar style="dark" />
    </View>
  );
}

// A black pill button that shrinks a little while pressed and gives a light haptic tap.
function PillButton({ label, onPress }: { label: string; onPress: () => void }) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => {
        scale.value = withTiming(motion.pressScale, { duration: motion.fast });
        // Haptics aren't available everywhere (e.g. some browsers), so ignore failures.
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }}
      onPressOut={() => {
        scale.value = withSpring(1);
      }}
      accessibilityRole="button"
    >
      <Animated.View style={[styles.button, animatedStyle]}>
        <Text style={type.button}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    padding: space.xl,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: space.xl,
    gap: space.md,
    ...shadow.card,
  },
  muted: {
    color: colors.textMuted,
  },
  button: {
    marginTop: space.sm,
    minHeight: touchTarget + 8,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xl,
  },
});
