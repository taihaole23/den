// Development only, on top of EVERY screen (src/lib/devNetwork.ts has the switch):
//   - a tiny round wifi button in the top-right corner: tap to turn "Pretend I'm offline"
//     on or off from anywhere, even Welcome (handy for testing sign-in errors)
//   - while it's on, an amber "pretend offline · tap to stop" pill at the top centre
//
// Why everywhere: if you sign out while pretending to be offline, you
// can't reach Settings any more, and you can't sign back in either (no email
// can be sent). This pill is the way out from anywhere, including Welcome.

import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from '../lib/haptics';
import { Wifi, WifiOff } from 'lucide-react-native';

import { setFakeOffline, useFakeOffline } from '../lib/devNetwork';
import { colors, fonts, motion, radius, shadow, space, statusColors } from '../theme';

const amber = statusColors.studying; // the "heads up" colours

export function FakeOfflineBadge() {
  const offline = useFakeOffline();
  const insets = useSafeAreaInsets();
  if (!__DEV__) return null;

  const flip = () => {
    Haptics.selectionAsync().catch(() => {});
    setFakeOffline(!offline);
  };

  return (
    <>
      {/* The tiny corner button: always there in development. Faint grey = online, amber = offline. */}
      <Pressable
        onPress={flip}
        hitSlop={8} // 28px circle; this makes the tap area 44px
        accessibilityRole="switch"
        accessibilityState={{ checked: offline }}
        accessibilityLabel="Pretend I'm offline (development)"
        style={[
          styles.corner,
          { top: insets.top + space.xs, right: space.sm },
          offline ? styles.cornerOn : styles.cornerOff,
        ]}
      >
        {offline ? (
          <WifiOff size={14} color={amber.tagText} strokeWidth={2.4} />
        ) : (
          <Wifi size={14} color={colors.textMuted} strokeWidth={2.4} />
        )}
      </Pressable>

      {/* The amber pill: only while offline is on, so you can't miss it. */}
      {offline && (
        <View pointerEvents="box-none" style={[styles.holder, { top: insets.top + space.xs }]}>
          <Animated.View entering={FadeInUp.duration(motion.normal)} exiting={FadeOutUp.duration(motion.fast)}>
            <Pressable
              onPress={flip}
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
      )}
    </>
  );
}

const styles = StyleSheet.create({
  holder: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  corner: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cornerOff: {
    backgroundColor: colors.subtleFill,
    opacity: 0.6, // faint: it's a dev tool, not part of the design
  },
  cornerOn: {
    backgroundColor: amber.tagBg,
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
