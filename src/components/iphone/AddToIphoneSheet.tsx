// "put den. on your iPhone.": three steps, with a picture that plays them in a loop.
// Tap a step to jump to it. The same popup as the front page's (site/public/index.html), so a
// change to one belongs in the other too. The words come from src/lib/addToIphoneCopy.ts.
//
// It's drawn on top of the screen you're on, not opened as a page of its own: a page would change
// the address in Safari, and that address is what Add to Home Screen looks at.
//
// Website only (iPhone Safari). `copiedCode`: an invite code that really was copied, or null.

import { useEffect, useId, useRef, useState } from 'react';
import type { ComponentRef, ReactNode } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import type { CSSAnimationKeyframes } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ellipsis, Share, SquarePlus } from 'lucide-react-native';

import { addToIphoneCopy } from '../../lib/addToIphoneCopy';
import { cssEase, webTransition } from '../../lib/webMotion';
import { avatarColors, colors, fonts, radius, shadow, space, type } from '../../theme';
import { PressableScale } from '../PressableScale';
import { Sheet, SheetScrollView } from '../Sheet';
import type { SheetHandle } from '../Sheet';

// Lets code (not the Tab key) focus a Text. Works on the website; React Native's types only list it for View.
const canFocus = { tabIndex: -1 } as object;

const STEP_MS = 2700; // how long each picture stays before the next (same as front.js)

type Props = { copiedCode: string | null; onClosed: () => void };

export function AddToIphoneSheet({ copiedCode, onClosed }: Props) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const sheet = useRef<SheetHandle>(null);
  const titleId = useId();
  const title = useRef<ComponentRef<typeof Text>>(null);
  // `turn` goes up with every tap, so tapping the step you're on restarts its time too.
  const [{ step, turn }, setShown] = useState({ step: 0, turn: 0 });

  // The loop. With reduced motion the picture stays on the step you picked.
  useEffect(() => {
    if (reduceMotion) return;
    const next = (step + 1) % addToIphoneCopy.steps.length;
    const timer = setTimeout(() => setShown({ step: next, turn }), STEP_MS);
    return () => clearTimeout(timer);
  }, [step, turn, reduceMotion]);

  // What a real page would do for us: VoiceOver starts at the title and goes back to the button
  // afterwards, and Escape closes it.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const before = document.activeElement as HTMLElement | null;
    (title.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') sheet.current?.close();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      before?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <View style={StyleSheet.absoluteFill} role="dialog" aria-modal aria-labelledby={titleId}>
      <Sheet ref={sheet} onClosed={onClosed}>
        <SheetScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Text ref={title} id={titleId} role="heading" {...canFocus} style={styles.title}>
            {addToIphoneCopy.title}
          </Text>
          <Text style={styles.sub}>{copiedCode ? addToIphoneCopy.copied(copiedCode) : addToIphoneCopy.sub}</Text>

          <View style={styles.stage} aria-hidden>
            <Scene on={step === 0}>
              <MenuPicture />
              {(step === 0 || reduceMotion) && (
                <View key={turn} style={StyleSheet.absoluteFill}>
                  <Fingertip place={styles.onMore} duration={1500} still={reduceMotion} />
                  <Fingertip place={styles.onShare} duration={1500} delay={1000} still={reduceMotion} />
                </View>
              )}
            </Scene>
            <Scene on={step === 1}>
              <ListPicture />
              {(step === 1 || reduceMotion) && <Fingertip key={turn} place={styles.onAddToHome} still={reduceMotion} />}
            </Scene>
            <Scene on={step === 2}>
              <AddPicture />
              {(step === 2 || reduceMotion) && <Fingertip key={turn} place={styles.onAdd} still={reduceMotion} />}
            </Scene>
          </View>

          <View style={styles.steps}>
            {addToIphoneCopy.steps.map((item, i) => {
              const on = i === step;
              return (
                <Pressable
                  key={item.title}
                  onPress={() => setShown({ step: i, turn: turn + 1 })}
                  accessibilityRole="button"
                  aria-current={on ? 'step' : undefined}
                  style={styles.step}
                >
                  <View style={[styles.number, on && styles.numberOn]} aria-hidden>
                    <Text style={[styles.numberText, on && styles.numberTextOn]}>{i + 1}</Text>
                  </View>
                  <View style={styles.stepWords}>
                    <Text style={[styles.stepTitle, on && styles.stepTitleOn]}>{item.title}</Text>
                    <Text style={styles.stepLine}>{item.line}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </SheetScrollView>

        <View style={[styles.footer, { paddingBottom: insets.bottom + space.lg }]}>
          <PressableScale onPress={() => sheet.current?.close()} accessibilityRole="button" style={styles.done}>
            <Text style={type.button}>{addToIphoneCopy.done}</Text>
          </PressableScale>
        </View>
      </Sheet>
    </View>
  );
}

// ─── The pictures: small drawings of the iPhone's own screens, in Apple's font and colours ───

const IOS_BLUE = '#0A7AFF';
const IOS_GREEN = '#34C759';

const sceneFade = webTransition(['opacity'], 250, cssEase.outQuad);

function Scene({ on, children }: { on: boolean; children: ReactNode }) {
  return <Animated.View style={[StyleSheet.absoluteFill, sceneFade, { opacity: on ? 1 : 0 }]}>{children}</Animated.View>;
}

// Step 1: the ••• button, with Share at the top of its menu.
function MenuPicture() {
  return (
    <>
      <View style={[styles.ios, styles.menu]}>
        <View style={[styles.row, { height: 44 }]}>
          <Text style={styles.hit}>Share</Text>
          <Share size={20} color={colors.text} strokeWidth={2} />
        </View>
        <View style={[styles.row, styles.line, { height: 34 }]}>
          <View style={[styles.bar, { width: '58%' }]} />
        </View>
        <View style={[styles.row, styles.line, { height: 34 }]}>
          <View style={[styles.bar, { width: '42%' }]} />
        </View>
      </View>
      <View style={[styles.ios, styles.address]}>
        <Text style={[styles.iosText, { fontSize: 14 }]}>den.ericzhong.ca</Text>
      </View>
      <View style={[styles.ios, styles.more]}>
        <Ellipsis size={22} color={colors.text} strokeWidth={3} />
      </View>
    </>
  );
}

// Step 2: the share sheet's list, scrolled down.
function ListPicture() {
  return (
    <View style={[styles.ios, styles.list]}>
      <View style={[styles.row, { height: 56 }]}>
        <Text style={styles.iosText}>Add to Quick Note</Text>
      </View>
      <View style={[styles.row, styles.line, { height: 56 }]}>
        <Text style={styles.iosText}>Find on Page</Text>
      </View>
      <View style={[styles.row, styles.line, { height: 56 }]}>
        <Text style={styles.hit}>Add to Home Screen</Text>
        <SquarePlus size={20} color={colors.text} strokeWidth={2} />
      </View>
    </View>
  );
}

// Step 3: the last dialog.
function AddPicture() {
  return (
    <View style={[styles.ios, styles.add]}>
      <View style={[styles.row, { height: 46 }]}>
        <Text style={styles.iosText}>Cancel</Text>
        <Text style={[styles.hit, { color: IOS_BLUE }]}>Add</Text>
      </View>
      <View style={[styles.row, styles.line, styles.nameRow]}>
        <Image source={require('../../../assets/icon.png')} style={styles.icon} />
        <Text style={[styles.iosText, { color: colors.text }]}>den.</Text>
      </View>
      <View style={[styles.row, styles.line, { height: 46 }]}>
        <Text style={[styles.iosText, { color: colors.text }]}>Open as Web App</Text>
        <View style={styles.switch}>
          <View style={styles.knob} />
        </View>
      </View>
    </View>
  );
}

// A see-through circle that lands, presses and lifts. Plays once each time it's drawn.
const tap: CSSAnimationKeyframes<ViewStyle> = {
  '0%': { opacity: 0, transform: [{ scale: 1.5 }] },
  '18%': { opacity: 0, transform: [{ scale: 1.5 }] },
  '38%': { opacity: 1, transform: [{ scale: 1 }] },
  '50%': { opacity: 1, transform: [{ scale: 0.8 }] },
  '66%': { opacity: 0, transform: [{ scale: 1.15 }] },
  '100%': { opacity: 0, transform: [{ scale: 1.15 }] },
};

type FingertipProps = { place: ViewStyle; duration?: number; delay?: number; still: boolean };

function Fingertip({ place, duration = 2600, delay = 0, still }: FingertipProps) {
  const press = {
    opacity: 0,
    animationName: tap,
    animationDuration: duration,
    animationDelay: delay,
    animationTimingFunction: cssEase.outCubic,
  };
  return <Animated.View style={[styles.finger, place, !still && press]} />;
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  content: {
    paddingTop: space.lg,
    paddingHorizontal: space.xl,
  },
  title: {
    ...type.title,
    fontSize: 28,
    lineHeight: 32,
    outlineWidth: 0, // it only takes focus so VoiceOver starts here
  },
  sub: {
    ...type.body,
    fontSize: 16,
    color: colors.textMuted,
    marginTop: space.xs + 2,
  },
  stage: {
    height: 196,
    marginTop: space.lg,
    borderRadius: radius.card,
    backgroundColor: avatarColors.grey.bg, // a shade under the sheet's grey, so the white pictures stand out
    overflow: 'hidden',
  },
  steps: {
    marginTop: space.sm,
  },
  step: {
    minHeight: 64,
    paddingVertical: space.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md + 2,
  },
  number: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
  },
  numberOn: {
    backgroundColor: colors.primary,
  },
  numberText: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.textMuted,
  },
  numberTextOn: {
    color: colors.onPrimary,
  },
  stepWords: {
    flex: 1,
  },
  stepTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 22,
    color: colors.textMuted,
  },
  stepTitleOn: {
    color: colors.text,
  },
  stepLine: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 19,
    color: colors.textMuted,
  },
  footer: {
    paddingTop: space.md,
    paddingHorizontal: space.xl,
  },
  done: {
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },

  // The pictures
  ios: {
    position: 'absolute',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    ...shadow.floating,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
  line: {
    borderTopWidth: 1,
    borderTopColor: colors.subtleFill,
  },
  iosText: {
    fontFamily: 'System',
    fontSize: 15,
    color: colors.textMuted,
  },
  hit: {
    fontFamily: 'System',
    fontWeight: '600',
    fontSize: 15,
    color: colors.text,
  },
  bar: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
  },
  menu: {
    right: 22,
    top: 16,
    width: 200,
  },
  address: {
    left: 22,
    right: 80,
    bottom: 14,
    height: 46,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  more: {
    right: 22,
    bottom: 14,
    width: 46,
    height: 46,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    left: 26,
    right: 26,
    top: -14,
  },
  add: {
    left: 26,
    right: 26,
    top: 20,
  },
  nameRow: {
    height: 64,
    justifyContent: 'flex-start',
    gap: space.md,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.subtleFill,
  },
  switch: {
    width: 46,
    height: 27,
    padding: 2,
    alignItems: 'flex-end',
    borderRadius: radius.pill,
    backgroundColor: IOS_GREEN,
  },
  knob: {
    width: 23,
    height: 23,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
  },
  finger: {
    position: 'absolute',
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: 'rgba(17, 17, 20, 0.35)',
    backgroundColor: 'rgba(17, 17, 20, 0.16)',
  },
  onMore: { right: 25, bottom: 17 },
  onShare: { right: 30, top: 18 },
  onAddToHome: { right: 34, top: 106 },
  onAdd: { right: 34, top: 23 },
});
