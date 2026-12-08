// The owner's "New code" pill under the invite code (Invite sheet only).
// Tap twice, because a new code means links you've already sent stop working:
//
//   first tap   → turns pink: "Tap again: old code stops working"
//   second tap  → (within 3 seconds) "Making a new one…", then the code above swaps
//   no 2nd tap  → calms back down after 3 seconds
//   worked      → success buzz, "New code ready" for a moment
//   failed      → error buzz, the problem in red for a few seconds
//
//   <NewCodeButton onConfirm={resetCode} />   (a string back = it failed, and that's what to show)

import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';
import * as Haptics from '../../lib/haptics';
import { RefreshCw } from 'lucide-react-native';

import { PressableScale } from '../PressableScale';
import { SwapText } from '../SwapText';
import { newCodeCopy } from '../../lib/suiteCopy';
import { colors, fonts, radius, space, statusColors, touchTarget } from '../../theme';

const CONFIRM_MS = 3000; // how long "Tap again…" waits before calming down
const SHOW_MS = 2400; // how long "New code ready" or a problem stays

type Phase = 'calm' | 'confirming' | 'busy' | 'done' | 'problem';

type Props = { onConfirm: () => Promise<string | void> };

export function NewCodeButton({ onConfirm }: Props) {
  const [phase, setPhase] = useState<Phase>('calm');
  const [problem, setProblem] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []); // tidy up if the sheet closes

  const calmAfter = (ms: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPhase('calm'), ms);
  };

  const press = async () => {
    if (phase === 'busy') return;
    if (phase !== 'confirming') {
      setPhase('confirming');
      calmAfter(CONFIRM_MS);
      return;
    }

    clearTimeout(timer.current);
    setPhase('busy');
    const failed = await onConfirm();
    if (failed) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setProblem(failed);
      setPhase('problem');
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setPhase('done');
    }
    calmAfter(SHOW_MS);
  };

  const label = {
    calm: newCodeCopy.button,
    confirming: newCodeCopy.confirm,
    busy: newCodeCopy.busy,
    done: newCodeCopy.done,
    problem,
  }[phase];
  const warn = phase === 'confirming' || phase === 'problem';
  const iconColor = warn ? statusColors.hang.tagText : phase === 'done' ? statusColors.home.tagText : colors.text;

  return (
    <PressableScale onPress={press} accessibilityRole="button" accessibilityLabel={label}>
      <Animated.View
        style={[
          styles.pill,
          {
            backgroundColor: warn ? statusColors.hang.tagBg : phase === 'done' ? statusColors.home.tagBg : colors.background,
            // Reanimated 4 CSS-style transition: fades the background when it changes.
            transitionProperty: 'backgroundColor',
            transitionDuration: 200,
          },
        ]}
      >
        <RefreshCw size={18} color={iconColor} strokeWidth={2.4} />
        <SwapText
          style={[styles.label, warn && styles.labelWarn, phase === 'done' && styles.labelDone]}
          numberOfLines={2}
        >
          {label}
        </SwapText>
      </Animated.View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
  },
  label: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
    textAlign: 'center',
  },
  labelWarn: {
    color: statusColors.hang.tagText,
  },
  labelDone: {
    color: statusColors.home.tagText,
  },
});
