// The white "Copy" pill next to the invite code.
// Tap → copies, buzzes, and turns green with "✓ Copied!" for a moment.
//
//   <CopyButton text="K7Q2MX" />

import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from '../../lib/haptics';
import { Check } from 'lucide-react-native';

import { PressableScale } from '../PressableScale';
import { SwapText } from '../SwapText';
import { colors, fonts, radius, statusColors, touchTarget } from '../../theme';

const SHOW_MS = 1600; // how long "Copied!" stays
const ICON = 18;
const ease = { duration: 200, easing: Easing.out(Easing.cubic) };

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const on = useSharedValue(0); // 0 = "Copy", 1 = "Copied!"

  useEffect(() => () => clearTimeout(timer.current), []); // tidy up if the screen closes

  useEffect(() => {
    on.set(withTiming(copied ? 1 : 0, ease));
  }, [copied, on]);

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(text);
    } catch {
      return; // copying isn't allowed here (rare, e.g. some browsers): don't pretend it worked
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setCopied(true);
    clearTimeout(timer.current); // tapping again keeps it showing a bit longer
    timer.current = setTimeout(() => setCopied(false), SHOW_MS);
  };

  // The tick slides open from nothing, so the word doesn't jump sideways.
  const iconStyle = useAnimatedStyle(() => ({
    width: ICON * on.value,
    marginRight: 6 * on.value,
    opacity: on.value,
    transform: [{ scale: 0.5 + 0.5 * on.value }],
  }));

  return (
    <PressableScale
      onPress={copy}
      haptic={false} // the success buzz is enough
      accessibilityRole="button"
      accessibilityLabel={copied ? 'Copied' : 'Copy invite code'}
    >
      <Animated.View
        style={[
          styles.pill,
          // Reanimated 4 CSS-style transition: fades the background when it changes.
          {
            backgroundColor: copied ? statusColors.home.tagBg : colors.card,
            transitionProperty: 'backgroundColor',
            transitionDuration: 200,
          },
        ]}
      >
        <Animated.View style={[styles.icon, iconStyle]}>
          <Check size={ICON} color={statusColors.home.tagText} strokeWidth={3} />
        </Animated.View>
        <SwapText style={[styles.label, copied && styles.labelCopied]}>{copied ? 'Copied!' : 'Copy'}</SwapText>
      </Animated.View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: touchTarget + 8,
    minWidth: 96,
    paddingHorizontal: 20,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0px 2px 8px rgba(17, 17, 20, 0.06)',
  },
  icon: {
    height: ICON,
    overflow: 'hidden',
    alignItems: 'center',
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  labelCopied: {
    color: statusColors.home.tagText,
  },
});
