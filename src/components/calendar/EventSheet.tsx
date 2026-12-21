// Profile → Calendar → tap an event: change how it shows to roommates.
//
//   Fri 25 · 1:00–2:30
//   name roommates see   [ Chem lab              ]
//   counts as            ( Busy ) ( Free ) ( Team )
//   [               Save               ]
//          Hide from roommates                    ← "Show it again" if it's hidden
//        Use my calendar's version                ← only once it's been edited
//
// Nothing here touches the real calendar: a rename and a Busy / Free / Team pick are saved as
// den.'s own edits (title_override / kind_override), which imports never undo.
// Typing a name that matches the calendar's again (or clearing the box) drops the rename.
//
// The phone keyboard covers the bottom of the screen without moving anything, so a spacer at
// the bottom grows with it (useAnimatedKeyboard) and pushes the sheet's inside up above it.

import { useState } from 'react';
import type { Ref } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextStyle } from 'react-native';
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CalendarEventRow, EventKind } from '../../lib/calendar/types';
import { calendarCopy as copy, kindLabels } from '../../lib/calendarCopy';
import { colors, fonts, radius, space, touchTarget, type } from '../../theme';
import { Chip } from '../Chip';
import { PressableScale } from '../PressableScale';
import { Sheet, SheetScrollView } from '../Sheet';
import type { SheetHandle } from '../Sheet';

const NAME_MAX = 80; // the database's limit (calendar_events.title_override)
const KINDS: EventKind[] = ['busy', 'free', 'team'];
// Web only: no blue focus ring around the box ('none' isn't in React Native's types).
const noFocusRing = { outlineStyle: 'none' } as unknown as TextStyle;

export type EventPatch = { title_override: string | null; kind_override: EventKind | null };

type Props = {
  ref?: Ref<SheetHandle>;
  row: CalendarEventRow;
  when: string; // "Fri 25 · 1:00–2:30"
  onSave: (patch: EventPatch | null) => void; // null = nothing changed (just close)
  onHide: () => void;
  onShow: () => void;
  onClosed: () => void;
};

export function EventSheet({ ref, row, when, onSave, onHide, onShow, onClosed }: Props) {
  const insets = useSafeAreaInsets();
  const calendarTitle = row.title ?? 'Busy'; // what the calendar itself gives roommates
  const [name, setName] = useState(row.title_override ?? calendarTitle);
  const [kind, setKind] = useState<EventKind>(row.kind_override ?? row.kind);
  const edited = row.title_override !== null || row.kind_override !== null;

  const keyboard = useAnimatedKeyboard();
  const keyboardSpace = useAnimatedStyle(() => ({ height: keyboard.height.value }));

  const save = () => {
    const trimmed = name.trim();
    const patch: EventPatch = {
      title_override: trimmed === '' || trimmed === calendarTitle ? null : trimmed,
      kind_override: kind === row.kind ? null : kind,
    };
    const same = patch.title_override === row.title_override && patch.kind_override === row.kind_override;
    onSave(same ? null : patch);
  };

  return (
    <Sheet ref={ref} onClosed={onClosed}>
      <SheetScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + space.lg }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={styles.title} numberOfLines={2}>
            {row.title_override ?? calendarTitle}
          </Text>
          <Text style={styles.when}>
            {when}
            {row.removed ? ` · ${copy.hidden}` : ''}
          </Text>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{copy.nameLabel}</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            maxLength={NAME_MAX}
            placeholder={calendarTitle}
            placeholderTextColor={colors.textMuted}
            returnKeyType="done"
            onSubmitEditing={save}
            style={[styles.input, noFocusRing]}
            accessibilityLabel={copy.nameLabel}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>{copy.kindLabel}</Text>
          <View style={styles.chips} accessibilityRole="radiogroup">
            {KINDS.map((k) => (
              <Chip key={k} size="small" label={kindLabels[k]} selected={kind === k} onPress={() => setKind(k)} />
            ))}
          </View>
        </View>

        <PressableScale onPress={save} style={styles.saveButton} accessibilityRole="button" accessibilityLabel={copy.save}>
          <Text style={type.button}>{copy.save}</Text>
        </PressableScale>

        <View style={styles.links}>
          <TextButton label={row.removed ? copy.show : copy.hide} onPress={row.removed ? onShow : onHide} />
          {edited && (
            <TextButton
              label={copy.undoEdits}
              muted
              onPress={() => onSave({ title_override: null, kind_override: null })}
            />
          )}
        </View>

        <Animated.View style={keyboardSpace} />
      </SheetScrollView>
    </Sheet>
  );
}

function TextButton({ label, onPress, muted = false }: { label: string; onPress: () => void; muted?: boolean }) {
  return (
    <PressableScale onPress={onPress} style={styles.textButton} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={[styles.textButtonLabel, muted && styles.textButtonMuted]}>{label}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 20,
    paddingTop: space.sm,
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
  when: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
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
    fontSize: 17,
    color: colors.text,
  },
  chips: {
    flexDirection: 'row',
    gap: space.sm,
  },
  saveButton: {
    minHeight: touchTarget + 8,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  links: {
    alignItems: 'center',
    gap: space.xs,
    marginTop: -space.sm,
  },
  textButton: {
    minHeight: touchTarget,
    paddingHorizontal: space.lg,
    justifyContent: 'center',
  },
  textButtonLabel: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  textButtonMuted: {
    color: colors.textMuted,
  },
});
