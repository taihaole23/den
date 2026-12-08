// One roommate:  (J)  Jordan              ( ● Sleeping )
//                     until 9:00 am
// The whole row shrinks slightly when pressed.
//
// What the status part shows comes from `view` (describeStatus in src/lib/statusCopy.ts):
//   current → coloured pill + "until 9:00 am"
//   expired → grey pill with a hollow dot + "was studying · ended 11:00 pm"
//   none    → no pill, just "no status yet"
//
// On press it also measures where its avatar is on screen, so the roommate
// page can fly the avatar from right here into place.
//
// When their status changes live, nothing snaps: the pill morphs (StatusPill), the line
// underneath swaps softly (SwapText), and a first-ever pill fades in.
//
// No `onPress` = not tappable, but still alive (Settings → Profile's "how your roommates see
// you" preview, which changes as you type).
//
// `still` = a frozen picture of the row: not tappable, nothing animated or measured. Used for
// the pieces of a row turning to dust (DustAway), which each draw their own copy, so it
// has to be cheap. `flat` also leaves off the card's shadow: the pieces cut it off anyway,
// and drawing dozens of blurry shadows is what made phones freeze at the start of the dust.

import { useRef } from 'react';
import type { ComponentRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import type { Member } from '../../lib/members';
import type { StatusView } from '../../lib/statusCopy';
import { avatarColors, colors, fonts, motion, radius, shadow, space } from '../../theme';
import { PressableScale } from '../PressableScale';
import type { Anchor } from './PlusMenu';
import { StatusPill, StillStatusPill } from '../StatusPill';
import { SwapText } from '../SwapText';
import { statusLabels } from '../statusIcons';

type Props = {
  person: Pick<Member, 'id' | 'name' | 'color'>;
  view: StatusView;
  onPress?: (avatar: Anchor | null) => void; // where the avatar is, if it could be measured
  still?: boolean;
  flat?: boolean; // no shadow (only with `still`)
};

export function RoommateRow({ person, view, onPress, still = false, flat = false }: Props) {
  const avatar = avatarColors[person.color];
  const avatarRef = useRef<ComponentRef<typeof View>>(null);

  const handlePress = () => {
    if (!onPress) return;
    const node = avatarRef.current;
    if (!node) return onPress(null);
    node.measureInWindow((x, y, width, height) => onPress({ x, y, width, height }));
  };

  const content = (
    <>
      {/* collapsable={false} makes sure this View really exists on Android, so it can be measured */}
      <View ref={avatarRef} collapsable={false} style={[styles.avatar, { backgroundColor: avatar.bg }]}>
        <Text style={[styles.initial, { color: avatar.text }]}>{Array.from(person.name)[0]?.toUpperCase() ?? '?'}</Text>
      </View>

      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={1}>
          {person.name}
        </Text>
        {still ? (
          <Text style={styles.note} numberOfLines={1}>
            {view.line}
          </Text>
        ) : (
          <SwapText style={styles.note} numberOfLines={1}>
            {view.line}
          </SwapText>
        )}
      </View>

      {view.kind !== 'none' &&
        (still ? (
          <StillStatusPill status={view.key} expired={view.kind === 'expired'} />
        ) : (
          <Animated.View entering={FadeIn.duration(motion.normal)}>
            <StatusPill status={view.key} expired={view.kind === 'expired'} />
          </Animated.View>
        ))}
    </>
  );

  if (still) return <View style={[styles.row, !flat && styles.shadow]}>{content}</View>;
  if (!onPress) return <View style={[styles.row, styles.shadow]}>{content}</View>;

  return (
    <PressableScale
      onPress={handlePress}
      style={[styles.row, styles.shadow]}
      scaleTo={0.97} // big cards need less shrink than small buttons
      accessibilityRole="button"
      accessibilityLabel={
        view.kind === 'current' ? `${person.name}, ${statusLabels[view.key]}, ${view.line}` : `${person.name}, ${view.line}`
      }
    >
      {content}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md + 2,
    paddingVertical: space.md,
    paddingLeft: space.md + 2,
    paddingRight: space.lg,
    borderRadius: radius.cardLg,
    backgroundColor: colors.card,
  },
  shadow: {
    ...shadow.card,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
  },
  text: {
    flex: 1,
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 22,
    color: colors.text,
  },
  note: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 20,
    color: colors.textMuted,
  },
});
