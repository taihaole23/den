// The floating "island" tab bar.
//
//   ┌──────────────────────────────────────────┐
//   │ [Home]   Map    ( ● )    List  Settings  │   ← white pill
//   └──────────────────────────────────────────┘
//
// - 5 equal slots: 4 tabs + an empty middle slot for the black status button.
// - One grey "active" pill sits behind the tabs and springs to the active slot.
// - Icons bounce when tapped; the centre button shrinks when pressed,
//   and bounces when my status changes.

import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from '../lib/haptics';
import { useIsBoard } from '../lib/useIsBoard';
import { IS_WEB, cssEase, webTransition } from '../lib/webMotion';
import { useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { CircleDashed, House, MapPin, ShoppingBag, SlidersHorizontal } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { scheduleOnRN } from 'react-native-worklets';

import { useMyStatus } from '../state/MyStatus';
import { colors, fonts, motion, radius, shadow, space, statusColors, type } from '../theme';
import type { StatusKey } from '../theme';
import { statusIcons, statusLabels } from './statusIcons';

// Which icon each tab uses. Keys are the file (or folder) names in src/app/(tabs)/.
const tabIcons: Record<string, LucideIcon> = {
  '(home)': House,
  map: MapPin,
  list: ShoppingBag,
  settings: SlidersHorizontal,
};

const ISLAND_HEIGHT = 72;
const ISLAND_PADDING = 6;
const CENTRE_SIZE = 64; // the black circle
const CENTRE_RING = 7; // soft grey ring around it
const CENTRE_LIFT = 22; // how far the button pokes up above the island

// Timed animations (not springs): they glide to the end and stop dead, with no
// tiny wobbles. Ease-out = starts quick, slows gently into place.
const pillGlide = { duration: 260, easing: Easing.out(Easing.cubic) };
const settle = { duration: motion.normal, easing: Easing.out(Easing.cubic) };
// The pill's glide on the website, as a CSS transition (see lib/webMotion.ts).
const webPillGlide = webTransition(['transform'], 260, cssEase.outCubic);

const ISLAND_BOTTOM_GAP = space.md; // space between the island and the bottom of the screen

// How much of the bottom of the screen the island (and the centre button
// poking up out of it) covers. Scrolling screens add this as bottom padding
// so their last item can scroll clear of the island.
// On the desktop board there's no island, just the bottom edge of the panel.
export function useIslandClearance() {
  const insets = useSafeAreaInsets();
  const isBoard = useIsBoard();
  if (isBoard) return ISLAND_BOTTOM_GAP;
  return insets.bottom + ISLAND_BOTTOM_GAP + ISLAND_HEIGHT + CENTRE_LIFT;
}

// Tabs 0,1 sit in slots 0,1. Tabs 2,3 skip the middle slot and sit in slots 3,4.
const slotForTab = (tabIndex: number) => (tabIndex < 2 ? tabIndex : tabIndex + 1);

// Haptics aren't available everywhere (e.g. web), so failures are ignored.
const buzz = (style: Haptics.ImpactFeedbackStyle) => {
  Haptics.impactAsync(style).catch(() => {});
};

export function IslandTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  // Width of one slot, measured once the island is laid out on screen.
  const slotWidth = useSharedValue(0);
  // Which slot the grey pill is over. Animated, so it can sit "between" slots mid-slide.
  const activeSlot = useSharedValue(slotForTab(state.index));

  useEffect(() => {
    activeSlot.set(IS_WEB ? slotForTab(state.index) : withTiming(slotForTab(state.index), pillGlide));
  }, [state.index, activeSlot]);

  // Web: the glide switches on only once the pill has been drawn in its first spot. Otherwise
  // measuring the island on page load (width 0 → real width) would slide it in from the left.
  const [webGlide, setWebGlide] = useState(false);

  const onIslandLayout = (e: LayoutChangeEvent) => {
    slotWidth.set((e.nativeEvent.layout.width - ISLAND_PADDING * 2) / 5);
    if (IS_WEB && !webGlide) requestAnimationFrame(() => requestAnimationFrame(() => setWebGlide(true)));
  };

  const pillStyle = useAnimatedStyle(() => ({
    width: slotWidth.value,
    opacity: slotWidth.value > 0 ? 1 : 0, // hide until measured
    transform: [{ translateX: activeSlot.value * slotWidth.value }],
  }));

  const renderTab = (tabIndex: number) => {
    const route = state.routes[tabIndex];
    if (!route) return null;
    const { options } = descriptors[route.key];
    const focused = state.index === tabIndex;

    const onPress = () => {
      // Let the navigator know, so screens can react to a tap on their own tab later.
      const event = emitter.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });
      if (!focused && !event.defaultPrevented) {
        navigateToTab(route.key);
      }
    };

    return (
      <TabButton
        key={route.key}
        label={options.title ?? route.name}
        Icon={tabIcons[route.name] ?? House}
        focused={focused}
        onPress={onPress}
      />
    );
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: insets.bottom + ISLAND_BOTTOM_GAP }]}
    >
      <View style={styles.island} onLayout={onIslandLayout}>
        <Animated.View style={[styles.activePill, pillStyle, webGlide && webPillGlide]} />
        {renderTab(0)}
        {renderTab(1)}
        <View style={styles.slot} />
        {renderTab(2)}
        {renderTab(3)}
      </View>

      <View pointerEvents="box-none" style={styles.centreHolder}>
        <CentreButton onPress={() => router.push('/status')} />
      </View>
    </View>
  );
}

// ─── One tab: icon + small label. Icon bounces when tapped. ─────────────────
type TabButtonProps = {
  label: string;
  Icon: LucideIcon;
  focused: boolean;
  onPress: () => void;
};

function TabButton({ label, Icon, focused, onPress }: TabButtonProps) {
  const iconScale = useSharedValue(1);

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: iconScale.value }],
  }));

  const handlePress = () => {
    // Squish, pop, settle (300ms total). Starting with a squish means every
    // tap shows a reaction, even rapid taps while the last bounce is still going.
    iconScale.set(
      withSequence(
        withTiming(0.88, { duration: 60, easing: Easing.out(Easing.quad) }),
        withTiming(1.15, { duration: 110, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: 130, easing: Easing.inOut(Easing.quad) }),
      ),
    );
    buzz(Haptics.ImpactFeedbackStyle.Light);
    onPress();
  };

  const tint = focused ? colors.text : colors.textMuted;

  return (
    <Pressable
      onPress={handlePress}
      style={styles.slot}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
    >
      <Animated.View style={iconStyle}>
        <Icon size={24} color={tint} strokeWidth={2} />
      </Animated.View>
      <Text
        style={[styles.label, { color: tint, fontFamily: focused ? fonts.bold : fonts.semiBold }]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

// ─── The black centre button showing MY status. ─────────────────────────────
// When my status changes it squishes, swaps its icon and dot while small,
// then pops back up: a little "got it!".
// No status yet? A dashed circle and no dot.
function CentreButton({ onPress }: { onPress: () => void }) {
  const { myView } = useMyStatus();
  const scale = useSharedValue(1);
  const target: StatusKey | null = myView.kind === 'none' ? null : myView.key; // null = no status yet

  // The status the button is showing. It trails `target` by a moment so the
  // icon can swap in the middle of the bounce rather than before it.
  const [shown, setShown] = useState<StatusKey | null>(target);
  const StatusIcon = shown ? statusIcons[shown] : CircleDashed;

  useEffect(() => {
    if (target === shown) return;
    const next = target;

    const swapAndPop = () => {
      setShown(next);
      buzz(Haptics.ImpactFeedbackStyle.Light);
      scale.set(
        withSequence(
          withTiming(1.15, { duration: 130, easing: Easing.out(Easing.quad) }),
          withTiming(1, { duration: 140, easing: Easing.inOut(Easing.quad) }),
        ),
      );
    };

    // Squish first. Once it's small, swap the icon and pop back up.
    scale.set(
      withTiming(0.8, { duration: 90, easing: Easing.in(Easing.quad) }, (finished) => {
        if (finished) scheduleOnRN(swapAndPop);
      }),
    );
  }, [target, shown, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      onPress={() => {
        // Medium = a firmer thump than the tabs' light tick.
        buzz(Haptics.ImpactFeedbackStyle.Medium);
        onPress();
      }}
      onPressIn={() => {
        scale.set(withTiming(0.9, { duration: motion.fast }));
      }}
      onPressOut={() => {
        scale.set(withTiming(1, settle));
      }}
      accessibilityRole="button"
      accessibilityLabel={target ? `Your status: ${statusLabels[target]}. Tap to change.` : 'No status yet. Tap to set one.'}
    >
      <Animated.View style={[styles.centreRing, animatedStyle]}>
        <View style={styles.centreButton}>
          <StatusIcon size={28} color={colors.onPrimary} strokeWidth={2} />
          {shown && <View style={[styles.statusDot, { backgroundColor: statusColors[shown].dot }]} />}
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    alignItems: 'center',
  },
  island: {
    width: '100%',
    maxWidth: 440,
    height: ISLAND_HEIGHT,
    padding: ISLAND_PADDING,
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderRadius: radius.pill,
    ...shadow.floating,
  },
  activePill: {
    position: 'absolute',
    top: ISLAND_PADDING,
    left: ISLAND_PADDING,
    height: ISLAND_HEIGHT - ISLAND_PADDING * 2,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
  },
  slot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  label: {
    ...type.label,
  },
  centreHolder: {
    position: 'absolute',
    top: -CENTRE_LIFT,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  centreRing: {
    padding: CENTRE_RING,
    borderRadius: radius.pill,
    backgroundColor: colors.background,
  },
  centreButton: {
    width: CENTRE_SIZE,
    height: CENTRE_SIZE,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.floating,
  },
  statusDot: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 16,
    height: 16,
    borderRadius: radius.pill,
    borderWidth: 3,
    borderColor: colors.primary,
  },
});
