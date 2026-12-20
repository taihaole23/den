// The little menu that pops out of the + on Home.
//
//   tap +        → screen dims, the menu grows out of its top-right corner
//                  with one small overshoot, rows fade in one after another
//   tap outside  → everything fades away
//
// It's drawn inside a Modal so the dim covers the whole screen (tab bar too)
// and Android's back button closes it.

import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from '../../lib/haptics';
import { IS_WEB, cssEase, setAfterFirstFrame, webTransition } from '../../lib/webMotion';
import type { LucideIcon } from 'lucide-react-native';

import { colors, fonts, motion, radius, shadow, space } from '../../theme';
import { PressableScale } from '../PressableScale';

export type PlusMenuItem = {
  key: string;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  tint: { bg: string; fg: string }; // pastel circle + icon colour
  onPress: () => void;
};

// Where the + button is on screen, measured when it's tapped.
export type Anchor = { x: number; y: number; width: number; height: number };

type Props = {
  open: boolean;
  anchor: Anchor | null;
  edge: number; // gap between the menu and the right edge of the screen
  items: PlusMenuItem[];
  onClose: () => void;
};

const MENU_WIDTH = 300;
const POINTER = 14; // a square this size, turned 45°, makes the little pointer
const GAP = 12; // space between the + button and the top of the menu
const START_SCALE = 0.6; // how small the menu is when it starts popping out
const ROW_STAGGER = 40; // ms between each row appearing

const easeOut = { duration: motion.normal, easing: Easing.out(Easing.cubic) };
const easeIn = { duration: motion.fast, easing: Easing.in(Easing.quad) };
// Easing.back overshoots its target once and settles: a "pop" with no wobble.
const pop = { duration: 280, easing: Easing.out(Easing.back(1.6)) };

// The same moves for the website, as CSS transitions (see lib/webMotion.ts).
const webDimOpen = webTransition(['opacity'], motion.normal, cssEase.outCubic);
const webDimClose = webTransition(['opacity'], motion.fast, cssEase.inQuad);
const webMenuOpen = webTransition(['opacity', 'transform'], [motion.normal, 280], [cssEase.outCubic, cssEase.outBack]);
const webMenuClose = webTransition(['opacity', 'transform'], motion.fast, cssEase.inQuad);

export function PlusMenu({ open, anchor, edge, items, onClose }: Props) {
  const { width: screenWidth } = useWindowDimensions();

  // The Modal stays on screen a little after `open` turns false,
  // so the closing fade can play before it disappears.
  const [visible, setVisible] = useState(open);
  const shown = useSharedValue(0); // 0 = hidden, 1 = shown. Drives the dim and the menu's fade.
  const scale = useSharedValue(START_SCALE);

  // Opening, part 1: put the Modal on screen.
  if (open && !visible) setVisible(true);

  // Opening, part 2 (and closing): animate once the Modal is really there,
  // so the animation doesn't start while the screen is still busy building it.
  useEffect(() => {
    if (!visible) return;

    if (IS_WEB) {
      if (open) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        // A fresh open has only just been put on screen: let it draw small and clear first.
        const id = requestAnimationFrame(() => {
          shown.set(1);
          scale.set(1);
        });
        return () => cancelAnimationFrame(id);
      }
      shown.set(0);
      scale.set(0.92);
      const timer = setTimeout(() => setVisible(false), motion.fast); // re-opening cancels this
      return () => clearTimeout(timer);
    }

    if (open) {
      if (shown.get() === 0) scale.set(START_SCALE); // fresh open: start small
      shown.set(withTiming(1, easeOut));
      scale.set(withTiming(1, pop));
      // Haptics aren't available everywhere (e.g. web), so failures are ignored.
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } else {
      scale.set(withTiming(0.92, easeIn));
      shown.set(
        withTiming(0, easeIn, (finished) => {
          // Only hide if nobody re-opened the menu halfway through closing.
          if (finished) scheduleOnRN(setVisible, false);
        }),
      );
    }
  }, [open, visible, shown, scale]);

  const dimStyle = useAnimatedStyle(() => ({ opacity: shown.value }));
  const menuStyle = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ scale: scale.value }],
  }));

  if (!anchor) return null;

  // Line the menu up with the screen edge, just below the + button,
  // and aim the pointer at the middle of the button.
  const width = Math.min(MENU_WIDTH, screenWidth - edge * 2);
  const left = screenWidth - edge - width;
  const top = anchor.y + anchor.height + GAP;
  const pointerLeft = anchor.x + anchor.width / 2 - left - POINTER / 2;

  return (
    <Modal
      transparent
      visible={visible}
      animationType="none" // we animate it ourselves
      onRequestClose={onClose} // Android back button
      statusBarTranslucent // Android: let the dim cover the status bar too…
      navigationBarTranslucent // …and the navigation bar
    >
      {/* Tap anywhere outside the menu to close it */}
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close menu">
        <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dimStyle, open ? webDimOpen : webDimClose]} />
      </Pressable>

      <Animated.View
        accessibilityRole="menu"
        style={[styles.menu, { top, left, width }, menuStyle, open ? webMenuOpen : webMenuClose]}
      >
        <View style={[styles.pointer, { left: pointerLeft }]} />
        {items.map((item, i) => (
          <MenuRow key={item.key} item={item} index={i} open={open} />
        ))}
      </Animated.View>
    </Modal>
  );
}

// ─── One row: pastel icon circle, title, subtitle ───────────────────────────
type RowProps = {
  item: PlusMenuItem;
  index: number;
  open: boolean;
};

function MenuRow({ item, index, open }: RowProps) {
  const appear = useSharedValue(0);

  // Each row fades and slides up a beat after the one above it.
  useEffect(() => {
    if (!open) return; // on close, the whole menu fades together instead
    if (IS_WEB) return setAfterFirstFrame(appear, 1);
    appear.set(0);
    appear.set(withDelay(60 + index * ROW_STAGGER, withTiming(1, { duration: 180, easing: Easing.out(Easing.cubic) })));
  }, [open, index, appear]);

  const style = useAnimatedStyle(() => ({
    opacity: appear.value,
    transform: [{ translateY: (1 - appear.value) * 6 }],
  }));

  const Icon = item.icon;

  return (
    <Animated.View style={[style, webTransition(['opacity', 'transform'], 180, cssEase.outCubic, 60 + index * ROW_STAGGER)]}>
      <PressableScale
        onPress={item.onPress}
        scaleTo={0.97}
        style={styles.row}
        accessibilityRole="menuitem"
        accessibilityLabel={item.title}
        accessibilityHint={item.subtitle}
      >
        <View style={[styles.iconCircle, { backgroundColor: item.tint.bg }]}>
          <Icon size={20} color={item.tint.fg} strokeWidth={2.2} />
        </View>
        <View style={styles.rowText}>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.subtitle}>{item.subtitle}</Text>
        </View>
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dim: {
    backgroundColor: 'rgba(17, 17, 20, 0.18)',
  },
  menu: {
    position: 'absolute',
    padding: space.sm,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    transformOrigin: 'top right', // grow out of the corner nearest the + button
    ...shadow.floating,
  },
  pointer: {
    position: 'absolute',
    top: -POINTER / 2 + 1, // half pokes out above the card, half hides behind it
    width: POINTER,
    height: POINTER,
    borderRadius: 3,
    backgroundColor: colors.card,
    transform: [{ rotate: '45deg' }],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.sm + 2,
    borderRadius: radius.md,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 17,
    letterSpacing: -0.2,
    color: colors.text,
  },
  subtitle: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textMuted,
  },
});
