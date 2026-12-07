// Everything you need to bring a roommate in, in one block:
//
//   ┌──────────────────────────┐
//   │        ▣ QR code ▣        │   ← draws in when it appears
//   │  ( K7Q2MX      [Copy] )   │   ← Copy → "✓ Copied!"
//   └──────────────────────────┘
//   [ ⇪  Share invite link    ]
//   In the suite
//   (M)(J)(S) ( )  note          ← people overlap a little; empty seats pulse
//
// Used by the onboarding Invite screen and the Invite sheet from Home's + menu.
// The screen around it supplies the title and anything below.
// Give it `onNewCode` (the Invite sheet does, for the owner only) and a tap-twice
// "New code" pill appears under the code. A new code swaps in and the QR draws again.
//
//   <InvitePanel suite={suite} members={[me]} emptySeats={2} note="just you so far…" />

import { useEffect, useRef, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import * as Clipboard from 'expo-clipboard';
import { Share as ShareIcon } from 'lucide-react-native';

import { PressableScale } from '../PressableScale';
import { SwapText } from '../SwapText';
import { CopyButton } from './CopyButton';
import { EmptySeat } from './EmptySeat';
import { NewCodeButton } from './NewCodeButton';
import { QrCode } from './QrCode';
import { inviteLink } from '../../data/mock';
import type { Person, Suite } from '../../data/mock';
import { avatarColors, colors, fonts, motion, radius, shadow, space, type } from '../../theme';

const SEAT = 56;
const OVERLAP = 10; // how far each avatar overlaps the one before it
const SHARE_LABEL = 'Share invite link';

type Props = {
  suite: Suite;
  members: Pick<Person, 'id' | 'name' | 'color'>[]; // who's in already, me first
  emptySeats: number;
  note?: string; // short muted line after the seats, e.g. "just you so far…"
  // When the blocks start fading in (ms), or null to skip it (e.g. inside a
  // sheet, which already slides in on its own). The QR still draws in either way.
  enterDelay?: number | null;
  // Owner only: make a new code. A string back = it failed, and that's what to show.
  onNewCode?: () => Promise<string | void>;
};

export function InvitePanel({ suite, members, emptySeats, note, enterDelay = 60, onNewCode }: Props) {
  const link = inviteLink(suite.code);
  const enter = (step: number) =>
    enterDelay === null ? undefined : FadeInDown.duration(motion.slow).delay(enterDelay + step * 60);

  // ─── Share ───
  // Opens the phone's share sheet. Where there isn't one (e.g. some desktop
  // browsers), copy the link instead and say so on the button.
  const [shareLabel, setShareLabel] = useState(SHARE_LABEL);
  const labelTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(labelTimer.current), []);

  const share = async () => {
    const message = `Join ${suite.name} on den. Code ${suite.code}, or tap: ${link}`;
    try {
      await Share.share({ message });
    } catch (error) {
      // In a browser, closing the share sheet counts as an "error". That's fine.
      if (error instanceof Error && error.name === 'AbortError') return;
      try {
        await Clipboard.setStringAsync(link);
      } catch {
        return; // can't share or copy here: leave it be
      }
      setShareLabel('Link copied!');
      clearTimeout(labelTimer.current);
      labelTimer.current = setTimeout(() => setShareLabel(SHARE_LABEL), 1600);
    }
  };

  return (
    <View>
      {/* ─── QR + code ─── */}
      <Animated.View entering={enter(0)} style={styles.card}>
        <View style={styles.qrFrame}>
          <QrCode value={link} />
        </View>

        <View style={styles.codeRow}>
          {/* SwapText: a new code fades in instead of snapping. */}
          <View accessible accessibilityLabel={`Invite code ${suite.code.split('').join(' ')}`}>
            <SwapText style={styles.code}>{suite.code}</SwapText>
          </View>
          <CopyButton text={suite.code} />
        </View>

        {onNewCode ? (
          <View style={styles.newCode}>
            <NewCodeButton onConfirm={onNewCode} />
          </View>
        ) : null}
      </Animated.View>

      <Animated.View entering={enter(1)}>
        <PressableScale
          style={styles.shareButton}
          onPress={share}
          accessibilityRole="button"
          accessibilityLabel={SHARE_LABEL}
        >
          <ShareIcon size={22} color={colors.onPrimary} strokeWidth={2.2} />
          <SwapText style={styles.shareText}>{shareLabel}</SwapText>
        </PressableScale>
      </Animated.View>

      {/* ─── Who's in so far ─── */}
      <Animated.View entering={enter(2)} style={styles.members}>
        <Text style={styles.membersTitle}>In the suite</Text>
        <View style={styles.seatRow}>
          <View style={styles.people}>
            {members.map((person, i) => (
              <MemberAvatar key={person.id} person={person} first={i === 0} />
            ))}
          </View>
          {Array.from({ length: emptySeats }, (_, i) => (
            <EmptySeat key={i} size={SEAT} index={i} />
          ))}
          {note ? <Text style={styles.note}>{note}</Text> : null}
        </View>
      </Animated.View>
    </View>
  );
}

function MemberAvatar({ person, first }: { person: Pick<Person, 'name' | 'color'>; first: boolean }) {
  const avatar = avatarColors[person.color];
  const initial = Array.from(person.name)[0]?.toUpperCase() ?? '?'; // Array.from keeps emoji whole

  return (
    <View
      style={[styles.avatar, { backgroundColor: avatar.bg }, !first && styles.tucked]}
      accessible
      accessibilityLabel={person.name}
    >
      <Text style={[styles.initial, { color: avatar.text }]}>{initial}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.cardLg,
    padding: space.lg + 4,
    gap: space.lg + 2,
    alignItems: 'center',
    ...shadow.card,
  },
  qrFrame: {
    padding: space.md,
    borderRadius: radius.card,
    borderWidth: 2,
    borderColor: colors.subtleFill,
  },
  codeRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 6,
    paddingLeft: space.lg + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.background,
  },
  newCode: {
    alignSelf: 'stretch',
    marginTop: -space.sm, // sit close to the code it changes
  },
  code: {
    fontFamily: fonts.extraBold,
    fontSize: 24,
    letterSpacing: 5,
    color: colors.text,
  },
  shareButton: {
    marginTop: space.md,
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
  },
  shareText: {
    ...type.button,
    fontSize: 17,
  },
  members: {
    marginTop: space.xl,
    gap: space.md,
  },
  membersTitle: {
    ...type.heading,
    fontFamily: fonts.extraBold,
    fontSize: 18,
  },
  seatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  people: {
    flexDirection: 'row',
  },
  avatar: {
    width: SEAT,
    height: SEAT,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Each avatar after the first sits over the edge of the one before it, with a
  // ring the colour of the background so the overlap reads as a clean cut.
  tucked: {
    marginLeft: -OVERLAP,
    borderWidth: 3,
    borderColor: colors.background,
  },
  initial: {
    fontFamily: fonts.extraBold,
    fontSize: 22,
  },
  note: {
    flexShrink: 1,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.textMuted,
  },
});
