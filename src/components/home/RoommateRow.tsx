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

import { useRef } from 'react';
import type { ComponentRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import type { Member } from '../../lib/members';
import type { StatusView } from '../../lib/statusCopy';
import { avatarColors, colors, fonts, motion, radius, shadow, space } from '../../theme';
import { PressableScale } from '../PressableScale';
import type { Anchor } from './PlusMenu';
import { StatusPill } from '../StatusPill';
import { SwapText } from '../SwapText';
import { statusLabels } from '../statusIcons';

type Props = {
  person: Pick<Member, 'id' | 'name' | 'color'>;
  view: StatusView;
  onPress?: (avatar: Anchor | null) => void; // where the avatar is, if it could be measured
};

export function RoommateRow({ person, view, onPress }: Props) {
  const avatar = avatarColors[person.color];
  const avatarRef = useRef<ComponentRef<typeof View>>(null);

  const handlePress = () => {
    if (!onPress) return;
    const node = avatarRef.current;
    if (!node) return onPress(null);
    node.measureInWindow((x, y, width, height) => onPress({ x, y, width, height }));
  };

  return (
    <PressableScale
      onPress={handlePress}
      style={styles.row}
      scaleTo={0.97} // big cards need less shrink than small buttons
      accessibilityRole="button"
      accessibilityLabel={
        view.kind === 'current' ? `${person.name}, ${statusLabels[view.key]}, ${view.line}` : `${person.name}, ${view.line}`
      }
    >
      {/* collapsable={false} makes sure this View really exists on Android, so it can be measured */}
      <View ref={avatarRef} collapsable={false} style={[styles.avatar, { backgroundColor: avatar.bg }]}>
        <Text style={[styles.initial, { color: avatar.text }]}>{Array.from(person.name)[0]?.toUpperCase() ?? '?'}</Text>
      </View>

      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={1}>
          {person.name}
        </Text>
        <SwapText style={styles.note} numberOfLines={1}>
          {view.line}
        </SwapText>
      </View>

      {view.kind !== 'none' && (
        <Animated.View entering={FadeIn.duration(motion.normal)}>
          <StatusPill status={view.key} expired={view.kind === 'expired'} />
        </Animated.View>
      )}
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
