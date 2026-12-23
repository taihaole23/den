// The two answers, side by side:  ( Can't make it )  ( I'm in )
// Black = the one to notice: my answer if I've given one, otherwise "I'm in".

import { StyleSheet, Text, View } from 'react-native';

import { planCopy } from '../../lib/planCopy';
import type { Answer } from '../../lib/plans/types';
import { colors, fonts, radius, space } from '../../theme';
import { PressableScale } from '../PressableScale';

type Props = { answer: Answer; title: string; onAnswer: (answer: 'in' | 'no') => void };

export function AnswerButtons({ answer, title, onAnswer }: Props) {
  return (
    <View style={styles.row}>
      {(['no', 'in'] as const).map((value) => {
        const black = (answer ?? 'in') === value;
        const label = value === 'in' ? planCopy.yes : planCopy.no;
        return (
          <View key={value} style={styles.half}>
            <PressableScale
              onPress={() => onAnswer(value)}
              style={[styles.button, black && styles.black]}
              accessibilityRole="button"
              accessibilityState={{ selected: answer === value }}
              accessibilityLabel={`${label}, ${title}`}
            >
              <Text style={[styles.label, black && styles.blackLabel]}>{label}</Text>
            </PressableScale>
          </View>
        );
      })}
    </View>
  );
}

// Quiet buttons sit straight on the grey background, so they're a shade darker than subtleFill.
export const QUIET_BUTTON = '#E4E5E9';

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: space.sm,
  },
  half: {
    flex: 1,
  },
  button: {
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: QUIET_BUTTON,
  },
  black: {
    backgroundColor: colors.primary,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  blackLabel: {
    color: colors.onPrimary,
  },
});
