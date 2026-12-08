// The white pill floating above the island:  (⌂) (Y) (J) (S) (P) (A)
//                                             home You Jordan …
// Tap one to fly the map there. Each avatar's corner dot is their status colour;
// someone who's gone quiet (idle) gets a hollow grey ring instead.
// Someone not sharing has no pin on the map, so here their avatar is faded: the row is
// the only place they show up. The home button only shows once there's a home spot.
// The selected one gets a black ring (faded in, not snapped) and a bold name.
// Scrolls sideways if the suite is bigger than the screen.

import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { House } from 'lucide-react-native';

import type { MapPerson } from '../../data/mockMap';
import type { Freshness } from '../../lib/mapCopy';
import { avatarColors, colors, fonts, motion, radius, shadow, space, statusColors } from '../../theme';
import { PressableScale } from '../PressableScale';

const AVATAR = 44;
export const AVATAR_ROW_HEIGHT = 86;

type Props = {
  people: { person: MapPerson; fresh: Freshness }[];
  selectedId: string | null; // 'home' for the home button
  onPress: (id: string) => void; // a person's id, or 'home'
  showHome: boolean; // false = no home spot set yet
};

export function MapAvatarRow({ people, selectedId, onPress, showHome }: Props) {
  return (
    <View style={styles.row}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.content}>
        {showHome && (
          <Item label="home" selected={selectedId === 'home'} onPress={() => onPress('home')}>
            <View style={[styles.avatar, styles.homeAvatar]}>
              <House size={22} color={colors.onPrimary} strokeWidth={2.2} />
            </View>
          </Item>
        )}
        {people.map(({ person, fresh }) => {
          const avatar = avatarColors[person.color];
          return (
            <Item key={person.id} label={person.isMe ? 'You' : person.name} selected={selectedId === person.id} onPress={() => onPress(person.id)}>
              <View style={[styles.avatar, { backgroundColor: avatar.bg }, fresh === 'off' && styles.notSharing]}>
                <Text style={[styles.initial, { color: avatar.text }]}>{Array.from(person.name)[0]?.toUpperCase()}</Text>
              </View>
              {fresh === 'idle' ? (
                <View style={[styles.cornerDot, styles.idleRing]} />
              ) : person.status ? (
                <View style={[styles.cornerDot, { backgroundColor: statusColors[person.status].dot }]} />
              ) : null}
            </Item>
          );
        })}
      </ScrollView>
    </View>
  );
}

function Item({
  label,
  selected,
  onPress,
  children,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const ring = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    ring.set(withTiming(selected ? 1 : 0, { duration: motion.normal, easing: Easing.out(Easing.cubic) }));
  }, [selected, ring]);
  const ringStyle = useAnimatedStyle(() => ({ opacity: ring.value, transform: [{ scale: 0.9 + ring.value * 0.1 }] }));

  return (
    <PressableScale onPress={onPress} style={styles.item} accessibilityLabel={`Show ${label} on the map`}>
      <View style={styles.avatarSlot}>
        <Animated.View pointerEvents="none" style={[styles.selectedRing, ringStyle]} />
        {children}
      </View>
      <Text style={[styles.label, selected && styles.labelSelected]} numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    height: AVATAR_ROW_HEIGHT,
    borderRadius: 40,
    backgroundColor: colors.card,
    overflow: 'hidden',
    ...shadow.floating,
  },
  content: {
    paddingHorizontal: space.md,
    alignItems: 'center',
    gap: space.xs,
  },
  item: {
    width: 56,
    alignItems: 'center',
    gap: 4,
  },
  avatarSlot: {
    width: AVATAR + 8,
    height: AVATAR + 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notSharing: {
    opacity: 0.45,
  },
  homeAvatar: {
    backgroundColor: colors.primary,
  },
  initial: {
    fontFamily: fonts.extraBold,
    fontSize: 17,
  },
  selectedRing: {
    position: 'absolute',
    width: AVATAR + 8,
    height: AVATAR + 8,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.text,
  },
  cornerDot: {
    position: 'absolute',
    right: 2,
    bottom: 3,
    width: 14,
    height: 14,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: colors.card,
  },
  idleRing: {
    borderRadius: radius.pill,
    borderWidth: 3,
    borderColor: '#9A9DA5',
    backgroundColor: colors.card,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textMuted,
  },
  labelSelected: {
    fontFamily: fonts.bold,
    color: colors.text,
  },
});
