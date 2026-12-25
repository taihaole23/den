// A stand-in screen: big lowercase title plus one friendly line.
// Used until each real screen is built.
// Pass `onClose` to show a round ✕ button next to the title.

import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from '../lib/haptics';
import { X } from 'lucide-react-native';

import { colors, motion, radius, shadow, space, touchTarget, type } from '../theme';

type Props = {
  title: string;
  note: string;
  onClose?: () => void;
};

export function PlaceholderScreen({ title, note, onClose }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.xxl }]}>
      <Animated.View entering={FadeInDown.duration(motion.slow)} style={styles.titleRow}>
        <Text style={type.title}>{title}</Text>
        {onClose && <CloseButton onPress={onClose} />}
      </Animated.View>

      <Animated.View
        entering={FadeInDown.duration(motion.slow).delay(60)}
        style={styles.card}
      >
        <Text style={[type.body, styles.muted]}>{note}</Text>
      </Animated.View>
    </View>
  );
}

// Round grey ✕ that shrinks a little while pressed.
function CloseButton({ onPress }: { onPress: () => void }) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress();
      }}
      onPressIn={() => {
        scale.set(withTiming(motion.pressScale, { duration: motion.fast }));
      }}
      onPressOut={() => {
        scale.set(withTiming(1, { duration: motion.normal, easing: Easing.out(Easing.cubic) }));
      }}
      accessibilityRole="button"
      accessibilityLabel="Close"
      hitSlop={8}
    >
      <Animated.View style={[styles.closeButton, animatedStyle]}>
        <X size={22} color={colors.text} strokeWidth={2.2} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: space.xl,
    gap: space.xl,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: space.xl,
    ...shadow.card,
  },
  muted: {
    color: colors.textMuted,
  },
  closeButton: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
