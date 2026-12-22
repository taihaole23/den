// "you're invited." for someone who tapped an invite link in iPhone Safari and isn't signed in.
//
//   den.
//   you're invited.
//   ┌ Your suite code ─────────┐
//   │  K  7  Q   2  M  X       │
//   │ [       Copy code      ] │   ← turns green, "Copied"
//   └──────────────────────────┘
//   [■ (▯) Add to iPhone ■■■■■]    ← copies the code too, then shows the steps
//        Join in Safari instead    ← Welcome, with the code remembered (onStay)
//   Already have den.? Open it and type the code.
//
// Why the code is so big: the home-screen app can't see anything saved in Safari, so the code is
// the one thing they have to carry across. The suite's name isn't here because only people who
// are signed in may see it.
//
// Words: inviteOnIphoneCopy in src/lib/suiteCopy.ts.

import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { TextStyle } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Smartphone } from 'lucide-react-native';

import { inviteOnIphoneCopy as copy } from '../../lib/suiteCopy';
import { useLoopClock } from '../../lib/useLoopClock';
import { copyOnWeb } from '../../lib/webClipboard';
import { colors, fonts, motion, radius, shadow, space, statusColors, touchTarget, type } from '../../theme';
import { PressableScale } from '../PressableScale';
import { SwapText } from '../SwapText';
import { AddToIphoneSheet } from '../iphone/AddToIphoneSheet';
import { Wordmark } from '../onboarding/Wordmark';

const SCREEN_PADDING = 20;
const CARD_PADDING = 22;
const MIDDLE_GAP = 14; // between the first three characters and the last three
const SHOW_MS = 1800; // how long "Copied" stays
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

type CopyState = 'idle' | 'copied' | 'failed';

export function InviteOnIphone({ code, onStay }: { code: string; onStay: () => void }) {
  const insets = useSafeAreaInsets();
  const clock = useLoopClock(); // the logo's changing dot
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const [stepsOpen, setStepsOpen] = useState(false);
  const [carried, setCarried] = useState(false); // did "Add to iPhone" really copy the code?
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // The manifest (public/index.html) tells the iPhone "open den. at /app". Without it, iOS may
  // save THIS page's address instead, so the new icon opens on the invite and nobody has to paste.
  // Taken out only while this page is up. (The icon, name and full screen come from other tags.)
  useEffect(() => {
    const manifest = document.querySelector('link[rel="manifest"]');
    manifest?.remove();
    return () => {
      if (manifest) document.head.append(manifest);
    };
  }, []);

  const copyCode = async () => {
    const ok = await copyOnWeb(code);
    setCopyState(ok ? 'copied' : 'failed');
    clearTimeout(timer.current); // tapping again keeps it showing a bit longer
    timer.current = setTimeout(() => setCopyState('idle'), SHOW_MS);
    return ok;
  };

  // The copy starts inside the tap (iPhones insist). The popup doesn't wait for it: it opens with
  // its normal line, which changes to "K7Q2MX is copied…" only once that's true.
  const addToIphone = () => {
    setCarried(false);
    copyCode().then(setCarried);
    setStepsOpen(true);
  };

  // Shrinks the characters on small iPhones so all six always fit on one line.
  const { width } = useWindowDimensions();
  const room = Math.min(width, 440) - 2 * (SCREEN_PADDING + CARD_PADDING) - MIDDLE_GAP;
  const cell = Math.min(46, Math.floor(room / code.length));
  const letter = { width: cell, fontSize: cell + 1, lineHeight: cell + 6 };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.lg },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View entering={FadeIn.duration(motion.slow)}>
          <Wordmark clock={clock} />
        </Animated.View>

        <Animated.View entering={enter(40)} style={styles.words}>
          <Text role="heading" style={styles.title}>
            {copy.title}
          </Text>
          <Text style={styles.line}>{copy.line}</Text>
        </Animated.View>

        <Animated.View entering={enter(100)} style={styles.card}>
          <Text style={styles.cardLabel}>{copy.codeLabel}</Text>
          {/* One line of text, not six boxes, so long-pressing it selects the whole code. */}
          <View role="img" aria-label={code.split('').join(' ')}>
            <Text style={styles.code}>
              {code.split('').map((character, i) => (
                <Text key={i} style={[styles.letter, letter, i === 3 && styles.afterGap]}>
                  {character}
                </Text>
              ))}
            </Text>
          </View>
          <PressableScale onPress={copyCode} accessibilityRole="button">
            <Animated.View
              style={[
                styles.copy,
                {
                  backgroundColor: copyState === 'copied' ? statusColors.home.tagBg : colors.subtleFill,
                  transitionProperty: 'backgroundColor',
                  transitionDuration: 200,
                },
              ]}
            >
              <SwapText style={[styles.copyText, copyState === 'copied' && styles.copyTextDone]}>
                {copy.copy[copyState]}
              </SwapText>
            </Animated.View>
          </PressableScale>
        </Animated.View>

        <Animated.View entering={enter(160)} style={styles.actions}>
          <PressableScale onPress={addToIphone} accessibilityRole="button" style={styles.add}>
            <Smartphone size={21} color={colors.onPrimary} strokeWidth={2.2} />
            <Text style={styles.addText}>{copy.add}</Text>
          </PressableScale>
          <PressableScale onPress={onStay} accessibilityRole="button" style={styles.stay}>
            <Text style={styles.stayText}>{copy.stay}</Text>
          </PressableScale>
        </Animated.View>

        {/* Pushes the last line to the bottom on tall screens. */}
        <View style={styles.spacer} />
        <Animated.View entering={enter(220)}>
          <Text style={styles.already}>{copy.already}</Text>
        </Animated.View>
      </ScrollView>

      {stepsOpen && <AddToIphoneSheet copiedCode={carried ? code : null} onClosed={() => setStepsOpen(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    paddingHorizontal: SCREEN_PADDING,
  },
  words: {
    marginTop: space.xxl,
    gap: space.md,
  },
  title: {
    ...type.title,
    fontSize: 44,
    lineHeight: 46,
    letterSpacing: -1.6,
  },
  line: {
    ...type.bodyLarge,
    color: colors.textMuted,
  },
  card: {
    marginTop: space.xl + 4,
    padding: CARD_PADDING,
    borderRadius: radius.cardLg,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  cardLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
  },
  code: {
    marginTop: space.md,
    marginBottom: space.lg + 4,
    textAlign: 'center',
  },
  letter: {
    // Same width for every character. React Native's types don't list it; this screen is web only.
    display: 'inline-block' as TextStyle['display'],
    textAlign: 'center',
    fontFamily: fonts.extraBold,
    color: colors.text,
  },
  afterGap: {
    marginLeft: MIDDLE_GAP,
  },
  copy: {
    minHeight: touchTarget + 4,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  copyTextDone: {
    color: statusColors.home.tagText,
  },
  actions: {
    marginTop: space.xl,
    gap: space.xs,
  },
  add: {
    minHeight: 60,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm + 2,
  },
  addText: {
    ...type.button,
    fontSize: 17,
  },
  stay: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stayText: {
    fontFamily: fonts.semiBold,
    fontSize: 16,
    color: colors.textMuted,
  },
  spacer: {
    flex: 1,
    minHeight: space.lg,
  },
  already: {
    ...type.body,
    textAlign: 'center',
    color: colors.textMuted,
  },
});
