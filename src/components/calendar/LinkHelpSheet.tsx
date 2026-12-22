// "Where's my link?": how to find a calendar's link, for Profile → Calendar on the website.
//
//   where's your calendar?            Apple Calendar
//   ┌───────────────────────┐         (1) Open the Calendar app and tap…
//   │ Apple               › │         (2) Tap the info button next to…
//   │ Google              › │    →    (3) Turn on Public Calendar, then…
//   │ Outlook             › │         ┌ Anyone with this link can read… ┐
//   │ School or somethi…  › │         [      Paste calendar link       ]
//   └───────────────────────┘                Somewhere else
//
// Opened from a row on the page it goes straight to that calendar's steps (`start`). Opened from
// the paste sheet it starts at the list. The words are in calendarLinkCopy.ts (linkHelp).
//
// Google and Outlook only show the link on a computer, so on a phone the button there is "Got it":
// there's nothing to paste yet.

import { useEffect, useRef, useState } from 'react';
import type { ComponentRef, Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { TextStyle } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { calendarLinkCopy as copy, linkHelp, splitBold, type HelpKey } from '../../lib/calendarLinkCopy';
import { useIsBoard } from '../../lib/useIsBoard';
import { colors, fonts, motion, radius, shadow, space, touchTarget, type } from '../../theme';
import { PressableScale } from '../PressableScale';
import { Group, Row } from '../settings/SettingsList';
import { Sheet, SheetScrollView } from '../Sheet';
import type { SheetHandle } from '../Sheet';

// Lets code (not the Tab key) focus a Text. Works on the website; React Native's types only list it for View.
const canFocus = { tabIndex: -1 } as object;
const noFocusRing = { outlineStyle: 'none' } as unknown as TextStyle; // it isn't a button

type Props = {
  ref?: Ref<SheetHandle>;
  start: HelpKey | null; // null = begin at the list
  onPaste: () => void; // must run inside the tap (webClipboard.ts)
  onDone: () => void;
  onClosed: () => void;
};

export function LinkHelpSheet({ ref, start, onPaste, onDone, onClosed }: Props) {
  const insets = useSafeAreaInsets();
  const isBoard = useIsBoard();
  const [picked, setPicked] = useState<HelpKey | null>(start);
  const help = linkHelp.find((h) => h.key === picked);

  // Moving between the list and the steps removes the row that had the focus. Put it on the new
  // title, so a keyboard or VoiceOver carries on from there. (SheetDialog handles the opening.)
  const title = useRef<ComponentRef<typeof Text>>(null);
  const shown = useRef(picked);
  useEffect(() => {
    if (shown.current === picked) return;
    shown.current = picked;
    (title.current as unknown as HTMLElement | null)?.focus?.({ preventScroll: true });
  }, [picked]);

  const waitForComputer = !!help?.onComputer && !isBoard;

  return (
    <Sheet ref={ref} onClosed={onClosed}>
      <SheetScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + space.xl }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Outside the fade: while something fades in it can't take the focus. */}
        <Text ref={title} role="heading" {...canFocus} style={[styles.title, noFocusRing]}>
          {help ? help.title : copy.helpLabel}
        </Text>
        <Animated.View key={picked ?? 'list'} entering={FadeIn.duration(motion.normal)} style={styles.page}>
          {!help && <LinkHelpRows onPick={setPicked} />}

          {help && (
            <>
              <View style={styles.steps}>
                {help.steps.map((step, i) => (
                  <View key={step} style={styles.step}>
                    {help.inOrder && (
                      <View style={styles.number}>
                        <Text style={styles.numberText}>{i + 1}</Text>
                      </View>
                    )}
                    <Text style={styles.stepText}>
                      {splitBold(step).map((part, n) => (
                        <Text key={n} style={part.bold && styles.stepBold}>
                          {part.text}
                        </Text>
                      ))}
                    </Text>
                  </View>
                ))}
              </View>

              <View style={styles.notes}>
                {help.notes.map((note) => (
                  <Text key={note} style={styles.note}>
                    {note}
                  </Text>
                ))}
                <Text style={[styles.note, styles.warning]}>{copy.helpWarning}</Text>
              </View>

              <View>
                <PressableScale
                  onPress={waitForComputer ? onDone : onPaste}
                  style={styles.button}
                  accessibilityRole="button"
                >
                  <Text style={type.button}>{waitForComputer ? copy.helpDone : copy.paste}</Text>
                </PressableScale>
                {start === null && (
                  <PressableScale onPress={() => setPicked(null)} style={styles.textButton} accessibilityRole="button">
                    <Text style={styles.textButtonLabel}>{copy.helpBack}</Text>
                  </PressableScale>
                )}
              </View>
            </>
          )}
        </Animated.View>
      </SheetScrollView>
    </Sheet>
  );
}

// The four places a calendar can live. Also on the page itself, before anything's added.
export function LinkHelpRows({ onPick }: { onPick: (key: HelpKey) => void }) {
  return (
    <Group>
      {linkHelp.map((h) => (
        <Row key={h.key} title={h.row} onPress={() => onPick(h.key)} />
      ))}
    </Group>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 20,
    paddingTop: space.sm,
    gap: space.xl,
  },
  page: {
    gap: space.xl,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 24,
    letterSpacing: -0.5,
    color: colors.text,
  },
  steps: {
    gap: space.lg,
  },
  step: {
    flexDirection: 'row',
    gap: space.md + 2,
  },
  number: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    ...shadow.card,
  },
  numberText: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.text,
  },
  stepText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 16,
    lineHeight: 23,
    paddingTop: 4, // lines the first line up with the number
    color: colors.text,
  },
  stepBold: {
    fontFamily: fonts.bold,
  },
  notes: {
    gap: space.sm,
  },
  note: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
  warning: {
    fontFamily: fonts.bold,
    color: colors.text,
  },
  button: {
    minHeight: touchTarget + 8,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textButton: {
    minHeight: touchTarget,
    marginTop: space.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textButtonLabel: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.textMuted,
  },
});
