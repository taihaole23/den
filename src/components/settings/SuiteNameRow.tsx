// Settings → your suite → the suite's name.
//
//   Owner:      shows the name with "Rename" on the right. Tap it, type, then Save (or Enter).
//               Cancel puts it back. Saving goes to the database first (rename_suite, owner only:
//               0013_rename_suite.sql); once it says yes the new name shows everywhere, and
//               roommates get it live.
//   Everyone else: just the name, and who can change it.
//
// Unlike your own name on the Profile page, this doesn't save as you type: every roommate
// sees the suite's name, so it only changes when you say so.

import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import * as Haptics from '../../lib/haptics';
import { renameCopy } from '../../lib/suiteCopy';
import { useSuite } from '../../state/Suite';
import { colors, fonts, radius, space, statusColors, touchTarget, type } from '../../theme';
import { PressableScale } from '../PressableScale';
import { SwapText } from '../SwapText';
import { ROW_INSET, Row } from './SettingsList';

const NAME_MAX = 24; // same as onboarding's "name your suite." (the database allows 40)

export function SuiteNameRow({ isOwner, ownerName }: { isOwner: boolean; ownerName: string | null }) {
  const { suite, renameSuite } = useSuite();
  const [draft, setDraft] = useState<string | null>(null); // null = not editing
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (!isOwner) return <Row title={suite.name} subtitle={renameCopy.ownerOnly(ownerName)} />;

  if (draft === null) {
    return (
      <Row
        title={suite.name}
        subtitle={problem ?? renameCopy.title}
        value={renameCopy.rename}
        onPress={() => {
          setProblem(null);
          setDraft(suite.name);
        }}
        accessibilityLabel={`${renameCopy.title}: ${suite.name}. ${renameCopy.rename}`}
      />
    );
  }

  const cancel = () => {
    if (busy) return;
    setDraft(null);
    setProblem(null);
  };

  const save = async () => {
    if (busy) return;
    const name = draft.trim();
    if (!name) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setProblem(renameCopy.problems.badName);
      return;
    }
    if (name === suite.name) return cancel(); // nothing changed
    setBusy(true);
    setProblem(null);
    const result = await renameSuite(name);
    setBusy(false);
    if (result.ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setDraft(null);
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setProblem(renameCopy.problems[result.reason]);
    }
  };

  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={save}
          autoFocus
          selectTextOnFocus
          maxLength={NAME_MAX}
          editable={!busy}
          returnKeyType="done"
          placeholder={renameCopy.placeholder}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          accessibilityLabel={renameCopy.title}
        />
        <SwapText style={[styles.subtitle, problem !== null && styles.problem]} numberOfLines={2}>
          {problem ?? (busy ? renameCopy.saving : renameCopy.hint)}
        </SwapText>
      </View>
      <PressableScale onPress={cancel} haptic={false} accessibilityRole="button" accessibilityLabel="Cancel" hitSlop={6}>
        <Text style={styles.cancel}>Cancel</Text>
      </PressableScale>
      <PressableScale
        style={[styles.save, busy && styles.saveBusy]}
        onPress={save}
        accessibilityRole="button"
        accessibilityLabel={renameCopy.save}
        accessibilityState={{ busy }}
      >
        <Text style={type.button}>{renameCopy.save}</Text>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: ROW_INSET,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  input: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.text,
    paddingVertical: space.xs,
    paddingHorizontal: space.sm,
    marginLeft: -space.sm, // the text lines up with the rows above and below
    borderRadius: radius.sm,
    backgroundColor: colors.subtleFill,
    outlineWidth: 0, // web: the grey box already shows where you're typing (same as the List tab)
    outlineColor: 'transparent',
  },
  subtitle: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textMuted,
  },
  problem: {
    color: statusColors.hang.tagText,
  },
  cancel: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
    paddingVertical: space.md,
  },
  save: {
    minHeight: touchTarget,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBusy: {
    opacity: 0.5,
  },
});
