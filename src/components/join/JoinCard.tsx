// The cards on the invite-link screen (src/app/join/[code].tsx).
//
// JoinCard: "Join Suite 4B?"
//   ┌──────────────────────────────────┐
//   │  (J)(S)(🦊)                       │   ← roommates: initial or emoji in their colour, never photos
//   │  Join Suite 4B?                   │
//   │  Jordan, Sam and Priya are in.    │
//   │  [■■■■■■■■ Join ■■■■■■■■]          │   ← black, shrinks when pressed, spinner while joining
//   │            Not now                │
//   └──────────────────────────────────┘
//
// JoinNote: everything else (already in it, in another suite, the link didn't work).
//   An icon in a soft circle, one bold line, one muted line, then a black button and maybe a
//   quiet text link under it.

import type { ComponentType } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LucideProps } from 'lucide-react-native';

import { Avatar } from '../Avatar';
import { PressableScale } from '../PressableScale';
import { SwapText } from '../SwapText';
import { ReadyButton } from '../onboarding/ReadyButton';
import { joinCopy } from '../../lib/suiteCopy';
import type { PeekMember } from '../../lib/suite';
import { colors, fonts, radius, shadow, space, statusColors, touchTarget, type } from '../../theme';

const AVATAR = 56;
const OVERLAP = 14; // how far each avatar tucks under the one before it
const MAX_AVATARS = 6; // a suite holds 8; past 6 the row gets a "+2" bubble instead

type JoinCardProps = {
  suiteName: string;
  members: PeekMember[];
  busy: boolean;
  problem: string | null; // a red line under Join (offline, etc.), or null
  onJoin: () => void;
  onNotNow: () => void;
};

export function JoinCard({ suiteName, members, busy, problem, onJoin, onNotNow }: JoinCardProps) {
  const shown = members.length > MAX_AVATARS ? members.slice(0, MAX_AVATARS - 1) : members;
  const extra = members.length - shown.length;

  return (
    <View style={styles.card}>
      {members.length > 0 ? (
        <View style={styles.avatarRow} accessible accessibilityLabel={joinCopy.whoIsIn(members.map((m) => m.name))}>
          {shown.map((m, i) => (
            <Avatar
              // No `photo`: the card never shows photos before you've joined.
              key={`${m.name}-${i}`}
              person={{ name: m.name, color: m.color, emoji: m.emoji }}
              size={AVATAR}
              style={[styles.avatar, i > 0 && styles.tucked]}
            />
          ))}
          {extra > 0 ? (
            <View style={[styles.avatar, styles.tucked, styles.more]}>
              <Text style={styles.moreText}>+{extra}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.words}>
        <Text style={styles.question}>{joinCopy.question(suiteName)}</Text>
        <Text style={styles.line}>{joinCopy.whoIsIn(members.map((m) => m.name))}</Text>
      </View>

      <View style={styles.actions}>
        <ReadyButton label={joinCopy.join} enabled busy={busy} onPress={onJoin} />
        {problem ? (
          <View accessibilityRole="alert">
            <SwapText style={styles.problem}>{problem}</SwapText>
          </View>
        ) : null}
        <TextLink label={joinCopy.notNow} onPress={onNotNow} disabled={busy} />
      </View>
    </View>
  );
}

type Tone = 'home' | 'hang' | 'out'; // borrows a status's soft colours for the icon circle

type JoinNoteProps = {
  icon: ComponentType<LucideProps>;
  tone: Tone;
  title: string;
  line: string;
  button?: { label: string; onPress: () => void };
  link?: { label: string; onPress: () => void };
};

export function JoinNote({ icon: Icon, tone, title, line, button, link }: JoinNoteProps) {
  const toneColors = statusColors[tone];
  return (
    <View style={styles.card}>
      <View style={styles.noteTop}>
        <View style={[styles.noteIcon, { backgroundColor: toneColors.tagBg }]}>
          <Icon size={24} color={toneColors.tagText} strokeWidth={2.2} />
        </View>
        <View style={styles.noteWords}>
          <Text style={styles.noteTitle}>{title}</Text>
          <Text style={styles.line}>{line}</Text>
        </View>
      </View>
      {button || link ? (
        <View style={styles.actions}>
          {button ? <ReadyButton label={button.label} enabled onPress={button.onPress} /> : null}
          {link ? <TextLink label={link.label} onPress={link.onPress} /> : null}
        </View>
      ) : null}
    </View>
  );
}

// A quiet text button ("Not now"), still a full 44px tall to tap.
function TextLink({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <PressableScale
      style={styles.textLink}
      onPress={onPress}
      disabled={disabled}
      haptic={false}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={styles.textLinkLabel}>{label}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.cardLg,
    padding: space.lg + 4,
    gap: space.lg + 4,
    ...shadow.card,
  },
  avatarRow: {
    flexDirection: 'row',
  },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: radius.pill,
    borderWidth: 3,
    borderColor: colors.card, // a white ring, so tucked avatars read as separate circles
  },
  tucked: {
    marginLeft: -OVERLAP,
  },
  more: {
    backgroundColor: colors.subtleFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreText: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.textMuted,
  },
  words: {
    gap: space.xs,
  },
  question: {
    fontFamily: fonts.extraBold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.5,
    color: colors.text,
  },
  line: {
    ...type.body,
    color: colors.textMuted,
  },
  actions: {
    gap: space.xs,
  },
  problem: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: space.sm,
    color: statusColors.hang.tagText,
  },
  textLink: {
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textLinkLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 16,
    color: colors.textMuted,
  },
  noteTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md + 2,
  },
  noteIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteWords: {
    flex: 1,
    gap: space.xs,
    paddingTop: 2,
  },
  noteTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 23,
    color: colors.text,
  },
});
