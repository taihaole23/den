// The home picker (Map step 5, owner only): "drag the map under the pin".
//
//   - A home mark sits still in the middle of the visible map. You drag the MAP, not the
//     mark, until the mark sits on your building. (Easier to aim with a finger than
//     dragging a small pin, and your finger never covers the spot you're aiming at.)
//   - "Middle" = the middle of the space left by `padding`, which is exactly the point
//     MapLibre calls the map's centre. So whatever the screen reads from onCenterChange
//     is the spot under the mark.
//   - Panel at the bottom:  [◎ jump to me]  [ Cancel ]  [ Set here ]
//
// The screen does the work (saving, finding you); this only draws.

import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, FadeOutDown } from 'react-native-reanimated';
import { LocateFixed } from 'lucide-react-native';

import { colors, fonts, motion, radius, shadow, space } from '../../theme';
import { PressableScale } from '../PressableScale';
import { HomeMark } from './MapPin';

// Plain presets only, with a bezier easing on web (see MapPersonCard.tsx).
const panelIn = FadeInDown.duration(motion.normal).easing(Easing.bezier(0.33, 1, 0.68, 1));
const panelOut = FadeOutDown.duration(motion.fast);
const markIn = FadeIn.duration(motion.normal);
const markOut = FadeOut.duration(motion.fast);

type Props = {
  padding: { top: number; bottom: number; left: number; right: number };
  bottom: number; // where the panel sits, from the bottom of the screen
  line: string;
  saving: boolean;
  finding: boolean; // "jump to me" is looking for you
  labels: { jumpToMe: string; cancel: string; save: string; saving: string };
  onJumpToMe: () => void;
  onCancel: () => void;
  onSave: () => void;
};

export function MapHomePicker({ padding, bottom, line, saving, finding, labels, onJumpToMe, onCancel, onSave }: Props) {
  return (
    <>
      {/* The mark. pointerEvents none: drags go straight through to the map. */}
      <Animated.View
        entering={markIn}
        exiting={markOut}
        pointerEvents="none"
        style={[styles.markArea, { top: padding.top, bottom: padding.bottom, left: padding.left, right: padding.right }]}
      >
        <HomeMark />
      </Animated.View>

      <Animated.View entering={panelIn} exiting={panelOut} style={[styles.panel, { bottom }]}>
        <Text style={styles.line}>{line}</Text>
        <View style={styles.row}>
          <PressableScale
            onPress={onJumpToMe}
            disabled={finding || saving}
            accessibilityRole="button"
            accessibilityLabel={labels.jumpToMe}
            style={styles.jump}
          >
            {finding ? (
              <ActivityIndicator color={colors.text} />
            ) : (
              <LocateFixed size={22} color={colors.text} strokeWidth={2.2} />
            )}
          </PressableScale>
          {/* PressableScale styles its inner part, so a plain wrapper does the stretching. */}
          <View style={styles.grow}>
            <PressableScale
              onPress={onCancel}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel={labels.cancel}
              style={[styles.button, styles.cancel]}
            >
              <Text style={styles.cancelText}>{labels.cancel}</Text>
            </PressableScale>
          </View>
          <View style={styles.grow}>
            <PressableScale
              onPress={onSave}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel={labels.save}
              style={[styles.button, styles.save]}
            >
              <Text style={styles.saveText}>{saving ? labels.saving : labels.save}</Text>
            </PressableScale>
          </View>
        </View>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  markArea: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  panel: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.cardLg,
    backgroundColor: colors.card,
    ...shadow.floating,
  },
  line: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 20,
    color: colors.textMuted,
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    gap: space.sm,
  },
  jump: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: {
    flex: 1,
  },
  button: {
    height: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancel: {
    backgroundColor: colors.subtleFill,
  },
  cancelText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  save: {
    backgroundColor: colors.primary,
  },
  saveText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.onPrimary,
  },
});
