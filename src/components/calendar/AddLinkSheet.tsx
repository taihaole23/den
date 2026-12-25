// Profile → Calendar on the website → "Paste calendar link". Two steps in one sheet:
//
//   Paste your link.                        Found it.
//   calendar link                           12 events in the next two weeks
//   [ https://…                    ]   →    calendar name
//   That's a web page, not a…  (red)        [ ● Classes                    ]
//   [          Check it            ]        [         Add calendar         ]
//          Where's my link?                       Use a different link
//
// `link` comes from the page: it reads what's copied during the tap (iPhones only allow it then)
// and hands it over when it's ready, maybe after the sheet has opened. It never replaces something typed.
// A problem keeps whatever was typed. The link itself only ever goes to den.'s server (links.ts).

import { useEffect, useRef, useState } from 'react';
import type { ComponentRef, Ref } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextStyle } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { addLink, checkLink, type LinkProblem } from '../../lib/calendar/links';
import type { SourceSetting } from '../../lib/calendar/merge';
import { calendarLinkCopy as copy, linkProblemLines } from '../../lib/calendarLinkCopy';
import * as Haptics from '../../lib/haptics';
import { useIsBoard } from '../../lib/useIsBoard';
import { colors, fonts, motion, radius, space, statusColors, touchTarget, type } from '../../theme';
import { PressableScale } from '../PressableScale';
import { Sheet, SheetScrollView } from '../Sheet';
import type { SheetHandle } from '../Sheet';

const NAME_MAX = 80; // the database's limit (calendar_sources.name)
const noFocusRing = { outlineStyle: 'none' } as unknown as TextStyle;

type Props = {
  ref?: Ref<SheetHandle>;
  link: string; // what was copied, '' if nothing (yet)
  onAdded: (source: SourceSetting) => Promise<void>; // the button stays busy until it's done
  onHelp: () => void; // "Where's my link?"
  onClosed: () => void;
};

type Found = { name: string; color: string; count: number };

export function AddLinkSheet({ ref, link, onAdded, onHelp, onClosed }: Props) {
  const insets = useSafeAreaInsets();
  const isBoard = useIsBoard();
  const box = useRef<ComponentRef<typeof TextInput>>(null);
  const [typed, setTyped] = useState<string | null>(null); // null = not touched yet: show `link`
  const text = typed ?? link;
  const [found, setFound] = useState<Found | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<LinkProblem | null>(null);

  // On a computer, start each step in its box. (On a phone the keyboard would jump up over the sheet.)
  useEffect(() => {
    if (isBoard) (box.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
  }, [isBoard, found]);

  const fail = (reason: LinkProblem) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    setProblem(reason);
  };

  const check = async () => {
    if (busy) return;
    if (!text.trim()) return fail('badLink');
    setBusy(true);
    setProblem(null);
    const answer = await checkLink(text.trim());
    setBusy(false);
    if (!answer.ok) return fail(answer.reason);
    setFound(answer);
    setName(answer.name);
  };

  const add = async () => {
    if (busy || !found) return;
    setBusy(true);
    setProblem(null);
    const chosen = name.trim() || found.name;
    const answer = await addLink(text.trim(), chosen);
    if (!answer.ok) {
      setBusy(false);
      return fail(answer.reason);
    }
    await onAdded({ calendar_key: answer.key, name: chosen, color: found.color, mode: 'off' });
  };

  const startOver = () => {
    setFound(null);
    setProblem(null);
  };

  return (
    <Sheet ref={ref} onClosed={onClosed}>
      <SheetScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + space.xl }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {!found ? (
          <View style={styles.step}>
            <View style={styles.header}>
              <Text style={styles.title}>{copy.pasteTitle}</Text>
              <Text style={styles.line}>{copy.pasteLine}</Text>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>{copy.linkLabel}</Text>
              <TextInput
                ref={box}
                value={text}
                onChangeText={(next) => {
                  setTyped(next);
                  setProblem(null);
                }}
                editable={!busy}
                placeholder={copy.linkPlaceholder}
                placeholderTextColor={colors.textMuted}
                inputMode="url"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                spellCheck={false}
                returnKeyType="go"
                onSubmitEditing={() => void check()}
                style={[styles.input, noFocusRing]}
                accessibilityLabel={copy.linkLabel}
              />
              <Problem reason={problem} />
            </View>
            <View style={styles.buttons}>
              <MainButton label={busy ? copy.checking : copy.check} busy={busy} onPress={() => void check()} />
              <TextButton label={copy.helpOpen} busy={busy} onPress={onHelp} />
            </View>
          </View>
        ) : (
          <Animated.View entering={FadeIn.duration(motion.normal)} style={styles.step}>
            <View style={styles.header}>
              <Text style={styles.title}>{copy.foundTitle}</Text>
              <Text style={styles.line} accessibilityLiveRegion="polite">
                {copy.count(found.count)}
              </Text>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>{copy.nameLabel}</Text>
              <View style={[styles.input, styles.nameBox]}>
                <View style={[styles.dot, { backgroundColor: found.color }]} />
                <TextInput
                  ref={box}
                  value={name}
                  onChangeText={setName}
                  editable={!busy}
                  maxLength={NAME_MAX}
                  placeholder={found.name}
                  placeholderTextColor={colors.textMuted}
                  returnKeyType="done"
                  onSubmitEditing={() => void add()}
                  style={[styles.nameInput, noFocusRing]}
                  accessibilityLabel={copy.nameLabel}
                />
              </View>
              {problem ? <Problem reason={problem} /> : <Text style={styles.note}>{copy.nameNote}</Text>}
            </View>
            <View style={styles.buttons}>
              <MainButton label={busy ? copy.adding : copy.add} busy={busy} onPress={() => void add()} />
              <TextButton label={copy.useAnother} busy={busy} onPress={startOver} />
            </View>
          </Animated.View>
        )}
      </SheetScrollView>
    </Sheet>
  );
}

function Problem({ reason }: { reason: LinkProblem | null }) {
  if (!reason) return null;
  return (
    <Animated.View entering={FadeIn.duration(motion.normal)}>
      <Text style={styles.problem} accessibilityRole="alert">
        {linkProblemLines[reason]}
      </Text>
    </Animated.View>
  );
}

function MainButton({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={busy}
      style={[styles.button, busy && styles.buttonBusy]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy }}
    >
      <Text style={type.button}>{label}</Text>
    </PressableScale>
  );
}

function TextButton({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={busy}
      style={styles.textButton}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={styles.textButtonLabel}>{label}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 20,
    paddingTop: space.sm,
  },
  step: {
    gap: space.xl,
  },
  header: {
    gap: space.xs,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 24,
    letterSpacing: -0.5,
    color: colors.text,
  },
  line: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 21,
    color: colors.textMuted,
  },
  field: {
    gap: space.sm,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.textMuted,
    marginLeft: space.xs,
  },
  input: {
    minHeight: touchTarget + 8,
    paddingHorizontal: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    fontFamily: fonts.semiBold,
    fontSize: 17, // 16 or more, or iPhones zoom in
    color: colors.text,
  },
  nameBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  nameInput: {
    flex: 1,
    minWidth: 0,
    minHeight: touchTarget + 8,
    fontFamily: fonts.semiBold,
    fontSize: 17,
    color: colors.text,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: radius.pill,
  },
  note: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textMuted,
    marginLeft: space.xs,
  },
  problem: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 20,
    color: statusColors.hang.tagText,
    marginLeft: space.xs,
  },
  buttons: {
    gap: space.xs,
  },
  button: {
    minHeight: touchTarget + 8,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonBusy: {
    opacity: 0.6,
  },
  textButton: {
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textButtonLabel: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.textMuted,
  },
});
