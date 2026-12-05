// Development only: a small amber pill at the top of EVERY screen while
// "Pretend I'm offline" is on (src/lib/devNetwork.ts). Tapping it turns the switch off.
//
// Why it's on every screen: if you sign out while pretending to be offline, you
// can't reach Settings any more, and you can't sign back in either (no email
// can be sent). This pill is the way out from anywhere, including Welcome.

import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { WifiOff } from 'lucide-react-native';

import { setFakeOffline, useFakeOffline } from '../lib/devNetwork';
import { fonts, motion, radius, shadow, space, statusColors } from '../theme';

const amber = statusColors.studying; // the "heads up" colours

export function FakeOfflineBadge() {
  const offline = useFakeOffline();
  const insets = useSafeAreaInsets();
  if (!__DEV__ || !offline) return null;

  return (
    <View pointerEvents="box-none" style={[styles.holder, { top: insets.top + space.xs }]}>
      <Animated.View entering={FadeInUp.duration(motion.normal)} exiting={FadeOutUp.duration(motion.fast)}>
        <Pressable
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setFakeOffline(false);
          }}
          hitSlop={8} // the pill is 32px tall; this makes the tap area 48px
          accessibilityRole="button"
          accessibilityLabel="Pretend offline is on. Tap to turn it off."
          style={styles.pill}
        >
          <WifiOff size={14} color={amber.tagText} strokeWidth={2.4} />
          <Text style={styles.text}>pretend offline · tap to stop</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  holder: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    height: 32,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: amber.tagBg,
    ...shadow.card,
  },
  text: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: amber.tagText,
  },
});
