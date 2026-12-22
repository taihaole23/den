// iPhone Safari only: a small card above the island on Home. "Nicer full screen. Add it to iPhone."
//
//   Show me → the "put den. on your iPhone." popup. The card stays, in case they get lost.
//   ×       → gone for good on this phone (src/lib/iphoneTip.ts).
//
// It lives in the tabs' overlay (src/app/(tabs)/_layout.tsx), so the popup can cover the island.

import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';
import { X } from 'lucide-react-native';

import { TIP_HEIGHT, useIphoneTip } from '../../lib/iphoneTip';
import { colors, fonts, motion, radius, shadow, space, touchTarget } from '../../theme';
import { PressableScale } from '../PressableScale';
import { AddToIphoneSheet } from './AddToIphoneSheet';

const NARROW = 350; // on the smallest iPhones the words need the icon's room

// The first time, it slides up after Home's own cards have landed. Coming back from another tab,
// it only fades, like the tabs do.
const arrive = FadeInDown.duration(motion.slow).delay(700).easing(Easing.out(Easing.cubic));
const comeBack = FadeIn.duration(motion.normal);
const leave = FadeOut.duration(motion.fast);

type Props = {
  onHome: boolean; // the card only shows on Home
  bottom: number; // how far up from the bottom of the screen it sits
};

export function SafariTip({ onHome, bottom }: Props) {
  const { visible, close } = useIphoneTip();
  const { width } = useWindowDimensions();
  const [stepsOpen, setStepsOpen] = useState(false);
  const [firstTime, setFirstTime] = useState(true);
  if (firstTime && visible && !onHome) setFirstTime(false);

  return (
    <>
      {visible && onHome && (
        // The id: WebSplash skips this card when it looks for the first real screen.
        <View id="iphone-tip" pointerEvents="box-none" style={[styles.holder, { bottom }]}>
          <Animated.View entering={firstTime ? arrive : comeBack} exiting={leave} style={styles.card}>
            {width >= NARROW && (
              <Image source={require('../../../assets/icon.png')} style={styles.icon} accessible={false} />
            )}
            <View style={styles.words}>
              <Text style={styles.title}>Nicer full screen</Text>
              <Text style={styles.line}>Add it to iPhone</Text>
            </View>
            <PressableScale onPress={() => setStepsOpen(true)} accessibilityRole="button" style={styles.show}>
              <Text style={styles.showText}>Show me</Text>
            </PressableScale>
            <Pressable
              onPress={close}
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={({ pressed }) => [styles.close, pressed && styles.closePressed]}
            >
              <X size={20} color={colors.textMuted} strokeWidth={2.2} />
            </Pressable>
          </Animated.View>
        </View>
      )}
      {stepsOpen && <AddToIphoneSheet copiedCode={null} onClosed={() => setStepsOpen(false)} />}
    </>
  );
}

const styles = StyleSheet.create({
  // Same width as the island below it.
  holder: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 440,
    minHeight: TIP_HEIGHT,
    paddingLeft: space.lg,
    paddingRight: space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.card,
    ...shadow.floating,
  },
  icon: {
    width: 44,
    height: 44,
    marginRight: space.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.subtleFill,
  },
  words: {
    flex: 1,
    marginRight: space.sm,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  line: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 19,
    color: colors.textMuted,
  },
  show: {
    minHeight: touchTarget,
    paddingHorizontal: space.lg,
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  showText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.onPrimary,
  },
  close: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  closePressed: {
    opacity: 0.5,
  },
});
