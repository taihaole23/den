// A calm white card that stands in for the roommate rows when there's nothing to list:
//
//   ┌──────────────────────────────────────┐
//   │ just you so far.                      │
//   │ Share your code and your roommates    │
//   │ show up here.                         │
//   │ [ 👤+ Invite roommates ]              │   ← only if there's an action
//   └──────────────────────────────────────┘
//
// Used on Home for "just me in the suite" and "couldn't reach den.", and on the roommate page
// for "No calendar yet."

import { StyleSheet, Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';

import { colors, fonts, radius, shadow, space, touchTarget, type } from '../../theme';
import { PressableScale } from '../PressableScale';

type Props = {
  title: string;
  line: string;
  action?: { label: string; icon: LucideIcon; onPress: () => void };
};

export function SuiteNoteCard({ title, line, action }: Props) {
  const Icon = action?.icon;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.line}>{line}</Text>

      {action && Icon && (
        <PressableScale
          onPress={action.onPress}
          style={styles.button}
          accessibilityRole="button"
          accessibilityLabel={action.label}
        >
          <Icon size={18} color={colors.onPrimary} strokeWidth={2.2} />
          <Text style={type.button}>{action.label}</Text>
        </PressableScale>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.xs,
    padding: space.xl,
    borderRadius: radius.cardLg,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  title: {
    ...type.heading,
    fontFamily: fonts.extraBold,
  },
  line: {
    ...type.body,
    color: colors.textMuted,
  },
  button: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: touchTarget,
    marginTop: space.md,
    paddingHorizontal: space.lg + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
});
