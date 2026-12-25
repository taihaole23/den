// A settings row for something you shouldn't do by accident (Sign out, Leave suite).
//
//   first tap   → turns red: "Tap again to leave" + a warning line
//   second tap  → (within 3 seconds) does it: "Leaving…"
//   no 2nd tap  → calms back down after 3 seconds
//   it failed   → calms down and shows the problem line instead, until the next tap
//
// The warning is worked out at the first tap (`warning()`), so it's based on what the
// app knows right then (e.g. who's still in the suite).

import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import * as Haptics from '../lib/haptics';
import type { LucideIcon } from 'lucide-react-native';

import { colors, fonts, radius, shadow, space, statusColors, touchTarget } from '../theme';
import { PressableScale } from './PressableScale';
import { SwapText } from './SwapText';

const CONFIRM_MS = 3000; // how long the red "Tap again…" waits before calming down

type Props = {
  icon?: LucideIcon; // left out = no round icon (Settings' rows, like the design)
  title: string; // "Sign out"
  confirmTitle: string; // "Tap again to sign out"
  busyTitle: string; // "Signing out…"
  subtitle: string; // shown when calm
  warning: () => string; // shown while red; worked out at the first tap
  onConfirm: () => Promise<string | void>; // a string = it failed, and that's what to show
  flat?: boolean; // inside a <Group>: no card of its own
  resetWhenDone?: boolean; // worked → back to calm, for actions that keep you on the page
};

type Phase = 'calm' | 'confirming' | 'busy';

export function ConfirmRow({ icon: Icon, title, confirmTitle, busyTitle, subtitle, warning, onConfirm, flat, resetWhenDone }: Props) {
  const [phase, setPhase] = useState<Phase>('calm');
  const [warningLine, setWarningLine] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const press = async () => {
    if (phase === 'busy') return;
    clearTimeout(timer.current);
    setProblem(null);

    if (phase === 'calm') {
      setWarningLine(warning());
      setPhase('confirming');
      timer.current = setTimeout(() => setPhase('calm'), CONFIRM_MS);
      return;
    }

    setPhase('busy');
    const failed = await onConfirm();
    if (failed) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setProblem(failed);
      setPhase('calm');
    } else {
      // Success buzz. The screen usually goes away by itself straight after.
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (resetWhenDone) setPhase('calm');
    }
  };

  const red = phase !== 'calm';
  const shownTitle = phase === 'busy' ? busyTitle : phase === 'confirming' ? confirmTitle : title;
  const shownSubtitle = red ? warningLine : (problem ?? subtitle);

  return (
    <PressableScale
      style={[styles.row, !Icon && styles.rowNoIcon, flat && styles.rowFlat]}
      onPress={press}
      accessibilityRole="button"
      accessibilityLabel={shownTitle}
      accessibilityHint={shownSubtitle}
    >
      {Icon && (
        <View style={[styles.icon, red && styles.iconWarn]}>
          <Icon size={20} color={red ? statusColors.hang.tagText : colors.text} strokeWidth={2.2} />
        </View>
      )}
      <View style={styles.text}>
        <SwapText style={[styles.title, red && styles.titleWarn]}>{shownTitle}</SwapText>
        <SwapText style={[styles.subtitle, problem !== null && !red && styles.subtitleProblem]} numberOfLines={2}>
          {shownSubtitle}
        </SwapText>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  rowNoIcon: {
    paddingHorizontal: 20, // lines up with Settings' other rows
  },
  rowFlat: {
    borderRadius: 0,
    boxShadow: 'none',
    elevation: 0,
    shadowOpacity: 0,
  },
  icon: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWarn: {
    backgroundColor: statusColors.hang.tagBg,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  titleWarn: {
    color: statusColors.hang.tagText,
  },
  subtitle: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textMuted,
  },
  subtitleProblem: {
    color: statusColors.hang.tagText,
  },
});
