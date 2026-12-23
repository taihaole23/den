// Making a plan, step 1: what it is and who's coming.
//
//   what's the plan?
//   [ Name it                     ]
//   ( Dinner ) ( Movie night ) ( Game ni…     ← fills the name in
//   who's coming?
//    (J✓)   (S)    (P)    (A)
//   (          Pick a time          )         ← says what's missing until both are there
//    or add Jordan to Movie night, Fri 8:00   ← only from a roommate's page
//
// It only draws. What was typed and picked lives in src/app/plan/new.tsx, so step 2 and back
// loses nothing.

import { useRef } from 'react';
import type { ComponentRef, ReactNode } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { UserPlus } from 'lucide-react-native';

import { newPlanCopy as copy, nextLabel, planIdeas } from '../../lib/planCopy';
import { pressed } from '../../lib/pressed';
import { useIsBoard } from '../../lib/useIsBoard';
import { colors, fonts, motion, radius, space, statusColors, touchTarget, type } from '../../theme';
import type { AvatarPerson } from '../Avatar';
import { PressableScale } from '../PressableScale';
import { SwapText } from '../SwapText';
import { PlanFace } from './PlanFace';

const NAME_MAX = 40; // the database's limit
const noFocusRing = { outlineStyle: 'none' } as unknown as TextStyle;

export type Roommate = AvatarPerson & { id: string };

type Props = {
  title: string;
  onTitle: (title: string) => void;
  roommates: Roommate[];
  picked: string[];
  onToggle: (id: string) => void;
  onNext: () => void;
  onInvite: () => void;
  add: { label: string; onPress: () => void } | null; // "or add Jordan to …"
  busy: boolean; // that's being saved
  problem: string | null;
};

export function WhatStep({ title, onTitle, roommates, picked, onToggle, onNext, onInvite, add, busy, problem }: Props) {
  const box = useRef<ComponentRef<typeof TextInput>>(null);
  const isBoard = useIsBoard();

  if (roommates.length === 0) {
    return (
      <View>
        <Text style={styles.title} accessibilityRole="header">
          {copy.whatTitle}
        </Text>
        <Text style={styles.alone}>{copy.alone}</Text>
        <Text style={styles.aloneLine}>{copy.aloneLine}</Text>
        <View style={styles.gapAbove} />
        <PressableScale onPress={onInvite} style={styles.button} accessibilityRole="button" accessibilityLabel={copy.invite}>
          <UserPlus size={20} color={colors.onPrimary} strokeWidth={2.4} />
          <Text style={type.button}>{copy.invite}</Text>
        </PressableScale>
      </View>
    );
  }

  const named = title.trim() !== '';
  const ready = named && picked.length > 0;
  const label = nextLabel(named, picked.length > 0);
  const next = () => {
    if (busy) return;
    if (!named) return box.current?.focus();
    if (!ready) return;
    Keyboard.dismiss();
    onNext();
  };

  const ideas = planIdeas.map((idea) => (
    <Idea
      key={idea}
      label={idea}
      selected={title.trim() === idea}
      onPress={() => {
        Keyboard.dismiss();
        onTitle(idea);
      }}
    />
  ));

  return (
    <View>
      <Text style={styles.title} accessibilityRole="header">
        {copy.whatTitle}
      </Text>
      <TextInput
        ref={box}
        value={title}
        onChangeText={onTitle}
        maxLength={NAME_MAX}
        placeholder={copy.namePlaceholder}
        placeholderTextColor={colors.textMuted}
        returnKeyType="done"
        onSubmitEditing={() => ready && next()}
        style={[styles.field, noFocusRing]}
        accessibilityLabel={copy.name}
      />
      {/* A mouse can't swipe a row sideways, so on the board the ideas wrap instead. */}
      {isBoard ? (
        <View style={[styles.ideas, styles.ideasWrap]}>{ideas}</View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={styles.ideasScroll}
          contentContainerStyle={styles.ideas}
        >
          {ideas}
        </ScrollView>
      )}

      <Text style={styles.who}>{copy.who}</Text>
      <View style={styles.faces}>
        {roommates.map((r) => (
          <Face
            key={r.id}
            person={r}
            picked={picked.includes(r.id)}
            // Up to five share one row; more than that go four to a row.
            width={`${100 / (roommates.length === 5 ? 5 : 4)}%`}
            onPress={() => onToggle(r.id)}
          />
        ))}
      </View>

      {problem ? (
        <Text style={styles.problem} accessibilityRole="alert">
          {problem}
        </Text>
      ) : (
        <View style={styles.gapAbove} />
      )}
      <PressableScale
        onPress={next}
        scaleTo={ready ? undefined : 1}
        style={[styles.button, (!ready || busy) && styles.waiting]}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: named && !ready }}
      >
        <SwapText style={type.button}>{label}</SwapText>
      </PressableScale>
      {add && (
        <PressableScale onPress={add.onPress} style={styles.add} accessibilityRole="button" accessibilityLabel={add.label} accessibilityState={{ busy }}>
          <Text style={styles.addText} numberOfLines={2}>
            {busy ? copy.asking : add.label}
          </Text>
        </PressableScale>
      )}
    </View>
  );
}

function Idea({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const duration = useReducedMotion() ? 0 : 180;
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label} {...pressed(selected)}>
      <Animated.View
        style={[
          styles.idea,
          { backgroundColor: selected ? colors.primary : colors.card, transitionProperty: 'backgroundColor', transitionDuration: duration },
        ]}
      >
        <Text style={[styles.ideaText, selected && styles.ideaTextOn]}>{label}</Text>
      </Animated.View>
    </PressableScale>
  );
}

type FaceProps = { person: Roommate; picked: boolean; width: `${number}%`; onPress: () => void };

function Face({ person, picked, width, onPress }: FaceProps): ReactNode {
  const duration = useReducedMotion() ? 0 : motion.normal;
  return (
    <View style={{ width }}>
      <PressableScale
        onPress={onPress}
        style={styles.face}
        accessibilityRole="button"
        accessibilityLabel={person.name}
        {...pressed(picked)}
      >
        <Animated.View
          style={{
            opacity: picked ? 1 : 0.45,
            transform: [{ scale: picked ? 1.06 : 1 }],
            transitionProperty: ['opacity', 'transform'],
            transitionDuration: duration,
          }}
        >
          <PlanFace person={person} answer={picked ? 'in' : null} size={52} />
        </Animated.View>
        <Text style={[styles.faceName, picked && styles.faceNameOn]} numberOfLines={1}>
          {person.name}
        </Text>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    ...type.title,
    fontSize: 28,
    lineHeight: 32,
  },
  field: {
    height: 54,
    marginTop: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text,
  },
  // Runs to the edges of the sheet, so the ideas slide out from under its side.
  ideasScroll: {
    marginHorizontal: -20,
  },
  ideas: {
    flexDirection: 'row',
    gap: space.sm,
    paddingTop: space.sm + 2,
    paddingHorizontal: 20,
  },
  ideasWrap: {
    flexWrap: 'wrap',
    paddingHorizontal: 0,
  },
  idea: {
    height: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
  },
  ideaText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  ideaTextOn: {
    color: colors.onPrimary,
  },
  who: {
    marginTop: space.xl + 2,
    marginBottom: space.md,
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  faces: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: space.lg,
  },
  face: {
    alignItems: 'center',
    gap: space.xs + 2,
    paddingHorizontal: 2,
  },
  faceName: {
    maxWidth: '100%',
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.textMuted,
  },
  faceNameOn: {
    color: colors.text,
  },
  // Its own box, not a margin on the button: that would be part of what you can tap.
  gapAbove: {
    height: space.xl + space.xs,
  },
  button: {
    height: 54,
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  waiting: {
    opacity: 0.35,
  },
  problem: {
    marginTop: space.lg,
    marginBottom: space.sm,
    textAlign: 'center',
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: statusColors.hang.tagText,
  },
  add: {
    minHeight: touchTarget,
    marginTop: space.xs + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    textAlign: 'center',
    color: colors.textMuted,
  },
  alone: {
    ...type.heading,
    marginTop: space.xl,
  },
  aloneLine: {
    ...type.body,
    marginTop: space.xs,
    color: colors.textMuted,
  },
});
