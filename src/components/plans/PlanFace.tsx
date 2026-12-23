// Someone's avatar in a plan, wearing their answer:
//   in           → a small green check on the corner
//   can't make it → faded
//   no answer     → plain
// Both ease in when an answer arrives live.

import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { Check } from 'lucide-react-native';

import type { Answer } from '../../lib/plans/types';
import { colors, motion, radius, statusColors } from '../../theme';
import { Avatar } from '../Avatar';
import type { AvatarPerson } from '../Avatar';

const BADGE = 17;

export function PlanFace({ person, answer, size }: { person: AvatarPerson; answer: Answer; size: number }) {
  const duration = useReducedMotion() ? 0 : motion.normal;
  const isIn = answer === 'in';
  return (
    <View>
      <Animated.View style={{ opacity: answer === 'no' ? 0.35 : 1, transitionProperty: 'opacity', transitionDuration: duration }}>
        <Avatar person={person} size={size} />
      </Animated.View>
      <Animated.View
        style={[
          styles.badge,
          {
            opacity: isIn ? 1 : 0,
            transform: [{ scale: isIn ? 1 : 0.4 }],
            transitionProperty: ['opacity', 'transform'],
            transitionDuration: duration,
          },
        ]}
      >
        <Check size={9} color={colors.card} strokeWidth={5} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: BADGE,
    height: BADGE,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.card,
    backgroundColor: statusColors.home.dot,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
