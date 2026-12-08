// Settings → privacy → Location sharing. A stand-in for now.
//
// The real screen will let you choose how exact your spot is and who sees it. Until then,
// the switch on the Map tab is the one way to share (src/state/MyLocation.tsx), and this page
// says so.
//
// See-through, like Settings → Profile (src/app/_layout.tsx): it fades its own grey background
// in, so Settings underneath stays put (and doesn't replay its entrance on web).

import { StyleSheet } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useRouter } from 'expo-router';

import { PlaceholderScreen } from '../components/PlaceholderScreen';
import { useMyLocation } from '../state/MyLocation';
import { colors, motion } from '../theme';

export default function LocationSharingScreen() {
  const router = useRouter();
  const { sharing } = useMyLocation();
  const now = sharing
    ? "You're sharing right now: roommates see you on the Map while den. is open."
    : "You're not sharing right now. Roommates can't see where you are.";

  return (
    <Animated.View entering={FadeIn.duration(motion.fast)} style={styles.screen}>
      <PlaceholderScreen
        title="location."
        note={`Coming soon: choose how exact your spot is. ${now} The switch on the Map tab turns it on and off.`}
        onClose={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
});
