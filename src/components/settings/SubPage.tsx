// A page that opens on top of Settings: the round back button, a big lowercase title, and a
// scrolling column of whatever you put inside. Used by "notifications." and "quiet hours.".
//
//   <SubPage title="notifications." onLeave={flushPrefs} toast={toast.current}>…</SubPage>
//
// Like Settings → Profile, it's a see-through screen (src/app/_layout.tsx) that fades its own
// grey background in and out, so the page underneath never re-draws (or replays its entrance on
// web). Back (the button, or Android's back button) fades it out, then goes back. `onLeave` runs
// first, e.g. to save a change still waiting.

import { useCallback, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { BackHandler, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { scheduleOnRN } from 'react-native-worklets';
import { ChevronLeft } from 'lucide-react-native';

import { colors, motion, radius, shadow, space, type } from '../../theme';
import { PressableScale } from '../PressableScale';
import { Toast } from '../Toast';
import type { useToast } from '../Toast';

export const SCREEN_PADDING = 20;
export const enterAt = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

type Props = {
  title: string;
  children: ReactNode;
  fallback: Href; // where Back goes if there's nothing to go back to (a reload on web)
  onLeave?: () => void;
  toast?: ReturnType<typeof useToast>['current'];
};

export function SubPage({ title, children, fallback, onLeave, toast }: Props) {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const backdrop = useSharedValue(0);
  const content = useSharedValue(1);
  useEffect(() => {
    backdrop.set(withTiming(1, { duration: motion.fast }));
  }, [backdrop]);

  const onLeaveRef = useRef(onLeave);
  useEffect(() => {
    onLeaveRef.current = onLeave;
  });

  const closing = useRef(false);
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    onLeaveRef.current?.();
    const go = () => (router.canGoBack() ? router.back() : router.replace(fallback));
    content.set(withTiming(0, { duration: motion.fast }));
    backdrop.set(
      withTiming(0, { duration: motion.normal }, (finished) => {
        if (finished) scheduleOnRN(go);
      })
    );
  }, [router, fallback, content, backdrop]);

  // Android's back button, while this page is the one on screen.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        close();
        return true;
      });
      return () => sub.remove();
    }, [close])
  );

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));
  const contentStyle = useAnimatedStyle(() => ({ opacity: content.value }));

  return (
    <View style={styles.screen}>
      <Animated.View pointerEvents="none" style={[styles.backdrop, backdropStyle]} />
      <Animated.View style={[styles.fill, contentStyle]}>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xxl },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <Animated.View entering={enterAt(0)} style={styles.header}>
            <PressableScale onPress={close} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
              <ChevronLeft size={26} color={colors.text} strokeWidth={2.2} />
            </PressableScale>
            <Text style={[type.title, styles.title]} accessibilityRole="header" numberOfLines={1}>
              {title}
            </Text>
          </Animated.View>
          {children}
        </ScrollView>
      </Animated.View>
      {toast !== undefined && <Toast toast={toast} bottom={insets.bottom + space.lg} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1, // no background of its own: see `backdrop`
  },
  fill: {
    flex: 1,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: SCREEN_PADDING,
    gap: space.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    marginBottom: space.xs,
  },
  title: {
    flex: 1,
  },
  backButton: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
});
