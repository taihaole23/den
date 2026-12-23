// Desktop board: the island-style switcher at the top of the right-hand panel.
//
//   ┌────────────────────────────────────────────────┐
//   │ [🛍 List]   📅 Calendar   📍 Map   ⚙ Settings   │   ← white pill, grey pill behind the active one
//   └────────────────────────────────────────────────┘
//
// No Home: on the board, Home is the left column. While a roommate's page is open in the
// panel, no tab is highlighted. The grey pill glides between tabs (eased, no wobble) like the
// phone's island. Smaller windows drop the icons so the labels still fit, and the
// smallest keep only the icons.

import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { usePathname, useRouter } from 'expo-router';
import { CalendarDays, MapPin, ShoppingBag, SlidersHorizontal } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { isPanelTab } from '../../lib/boardPanelTab';
import type { PanelTab } from '../../lib/boardPanelTab';
import { colors, fonts, radius, shadow, space } from '../../theme';

const TABS: { path: PanelTab; label: string; Icon: LucideIcon }[] = [
  { path: '/list', label: 'List', Icon: ShoppingBag },
  { path: '/week', label: 'Calendar', Icon: CalendarDays },
  { path: '/map', label: 'Map', Icon: MapPin },
  { path: '/settings', label: 'Settings', Icon: SlidersHorizontal },
];

const PADDING = 5;
// Window widths. From ICONS_FROM: icon and label. From LABELS_FROM: labels only. Below: icons only.
const ICONS_FROM = 1000;
const LABELS_FROM = 880;
const pillGlide = { duration: 260, easing: Easing.out(Easing.cubic) };

type Slot = { x: number; width: number };

export function BoardTabSwitcher() {
  const pathname = usePathname();
  const router = useRouter();
  const { width: windowWidth } = useWindowDimensions();
  const showLabels = windowWidth >= LABELS_FROM;
  const showIcons = windowWidth >= ICONS_FROM || !showLabels;
  const active = isPanelTab(pathname) ? pathname : null;

  // Where each tab sits inside the pill, measured once laid out (tabs differ in width).
  const [slots, setSlots] = useState<Record<string, Slot>>({});
  const onTabLayout = (path: PanelTab) => (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    setSlots((s) => (s[path]?.x === x && s[path]?.width === width ? s : { ...s, [path]: { x, width } }));
  };

  const pillX = useSharedValue(0);
  const pillWidth = useSharedValue(0);
  const pillShown = useSharedValue(0);
  const target = active ? slots[active] : undefined;
  useEffect(() => {
    if (!target) {
      pillShown.set(withTiming(0, pillGlide)); // a roommate's page is open: no tab highlighted
      return;
    }
    if (pillShown.get() === 0) {
      // Appearing (first time, or back from a roommate): fade in on the spot, no slide.
      pillX.set(target.x);
      pillWidth.set(target.width);
    } else {
      pillX.set(withTiming(target.x, pillGlide));
      pillWidth.set(withTiming(target.width, pillGlide));
    }
    pillShown.set(withTiming(1, pillGlide));
  }, [target, pillX, pillWidth, pillShown]);

  const pillStyle = useAnimatedStyle(() => ({
    opacity: pillShown.value,
    width: pillWidth.value,
    transform: [{ translateX: pillX.value }],
  }));

  return (
    <View style={styles.island} accessibilityRole="tablist">
      <Animated.View style={[styles.pill, pillStyle]} />
      {TABS.map(({ path, label, Icon }) => {
        const focused = active === path;
        const tint = focused ? colors.text : colors.textMuted;
        return (
          <Pressable
            key={path}
            onLayout={onTabLayout(path)}
            onPress={() => router.navigate(path)}
            style={({ pressed }) => [styles.tab, !showLabels && styles.iconTab, pressed && styles.pressed]}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
          >
            {showIcons && <Icon size={20} color={tint} strokeWidth={2} />}
            {showLabels && (
              <Text style={[styles.label, { color: tint, fontFamily: focused ? fonts.bold : fonts.semiBold }]}>
                {label}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  island: {
    flexDirection: 'row',
    padding: PADDING,
    gap: space.xs,
    backgroundColor: colors.card,
    borderRadius: radius.pill,
    ...shadow.card,
  },
  pill: {
    position: 'absolute',
    top: PADDING,
    bottom: PADDING,
    left: 0,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 44,
    paddingHorizontal: space.lg + 2,
    borderRadius: radius.pill,
  },
  iconTab: {
    paddingHorizontal: space.md,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
  label: {
    fontSize: 15,
  },
});
