// Change status: "what are you up to?"
// Opens from the centre button in the island, or "Change" on the home card.
//
// Picks are kept on this screen until "Update status" is tapped. Closing any
// other way (X, swipe down, back button) throws them away.

import { useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { X } from 'lucide-react-native';

import { Chip } from '../components/Chip';
import { PressableScale } from '../components/PressableScale';
import { Sheet } from '../components/Sheet';
import type { SheetHandle } from '../components/Sheet';
import { SwapText } from '../components/SwapText';
import { Toggle } from '../components/Toggle';
import { durationInfo, durations, statusChipLabels, statusOrder, statusPhrases } from '../lib/statusCopy';
import type { DurationKey } from '../lib/statusCopy';
import { useMyStatus } from '../state/MyStatus';
import { colors, fonts, radius, shadow, space, statusColors, type } from '../theme';
import type { StatusKey } from '../theme';

// When a word in the sentence changes width, the words after it glide over.
const glide = LinearTransition.duration(180).easing(Easing.out(Easing.cubic));

export default function StatusScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const sheet = useRef<SheetHandle>(null);
  const { myStatus, duration: savedDuration, letSuiteKnow: savedLetSuiteKnow, updateMyStatus } = useMyStatus();

  // Start from whatever I picked last time (or Home, if I've never set one).
  const [status, setStatus] = useState<StatusKey>(myStatus?.key ?? 'home');
  const [duration, setDuration] = useState<DurationKey>(savedDuration);
  const [letSuiteKnow, setLetSuiteKnow] = useState(savedLetSuiteKnow);

  // Leave the screen (called once the sheet has slid away). If there's nothing
  // to go back to (e.g. the page was refreshed in a browser), go Home instead.
  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const close = () => sheet.current?.close();

  // Android back button: slide the sheet away instead of vanishing instantly.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      sheet.current?.close();
      return true; // "we handled it"
    });
    return () => sub.remove();
  }, []);

  const update = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    // Change the status only after the sheet is gone, so the centre button's
    // bounce happens where you can see it.
    sheet.current?.close(() => updateMyStatus({ status, duration, letSuiteKnow }));
  };

  const phrase = statusPhrases[status];
  const time = durationInfo(duration);

  return (
    <Sheet ref={sheet} onClosed={leave}>
      <View style={[styles.body, { paddingBottom: insets.bottom + space.lg }]}>
        <View style={styles.topRow}>
          <PressableScale
            onPress={close}
            style={styles.closeButton}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <X size={24} color={colors.text} strokeWidth={2.2} />
          </PressableScale>
        </View>

        {/* Question + live sentence: "I'm studying for an hour" */}
        <View style={styles.header}>
          <Text style={styles.title}>what are you up to?</Text>
          <View
            style={styles.sentence}
            accessible
            accessibilityLiveRegion="polite"
            accessibilityLabel={`${phrase.me} ${phrase.word} ${time.lead} ${time.word}`}
          >
            <Animated.View layout={glide}>
              <SwapText style={styles.muted}>{phrase.me}</SwapText>
            </Animated.View>
            <Animated.View layout={glide}>
              <SwapText style={styles.bold}>{phrase.word}</SwapText>
            </Animated.View>
            <Animated.View layout={glide}>
              <SwapText style={styles.muted}>{time.lead}</SwapText>
            </Animated.View>
            <Animated.View layout={glide}>
              <SwapText style={styles.bold}>{time.word}</SwapText>
            </Animated.View>
          </View>
        </View>

        <View style={styles.statuses} accessibilityRole="radiogroup">
          {statusOrder.map((key) => (
            <Chip
              key={key}
              label={statusChipLabels[key]}
              dot={statusColors[key].dot}
              selected={status === key}
              onPress={() => setStatus(key)}
            />
          ))}
        </View>

        <View style={styles.durations} accessibilityRole="radiogroup">
          {durations.map((d) => (
            <Chip
              key={d.key}
              size="small"
              label={d.chip}
              selected={duration === d.key}
              onPress={() => setDuration(d.key)}
            />
          ))}
        </View>

        <View style={styles.toggleCard}>
          <View style={styles.toggleText}>
            <Text style={styles.toggleTitle}>Let the suite know</Text>
            <Text style={styles.toggleNote}>Pings roommates who opted in</Text>
          </View>
          <Toggle value={letSuiteKnow} onChange={setLetSuiteKnow} label="Let the suite know" />
        </View>

        <View style={styles.spacer} />

        <PressableScale
          onPress={update}
          haptic={false} // the success buzz in update() replaces the usual tap
          style={styles.updateButton}
          accessibilityRole="button"
          accessibilityLabel="Update status"
        >
          <Text style={styles.updateText}>Update status</Text>
        </PressableScale>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
    paddingHorizontal: space.lg + 4,
    gap: space.lg + 2,
  },
  topRow: {
    alignItems: 'flex-end',
    marginTop: -space.xs, // tuck up next to the grabber
  },
  closeButton: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  header: {
    alignItems: 'center',
    gap: space.sm,
    marginTop: -space.sm,
  },
  title: {
    ...type.title,
    textAlign: 'center',
  },
  sentence: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    columnGap: 6,
  },
  muted: {
    fontFamily: fonts.medium,
    fontSize: 17,
    lineHeight: 24,
    color: colors.textMuted,
  },
  bold: {
    fontFamily: fonts.extraBold,
    fontSize: 17,
    lineHeight: 24,
    color: colors.text,
  },
  statuses: {
    alignItems: 'center',
    gap: space.sm,
  },
  durations: {
    flexDirection: 'row',
    gap: space.sm,
  },
  toggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md + 2,
    paddingHorizontal: space.lg + 4,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  toggleText: {
    flex: 1,
  },
  toggleTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.text,
  },
  toggleNote: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textMuted,
  },
  spacer: {
    flex: 1,
  },
  updateButton: {
    height: 58,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.floating,
  },
  updateText: {
    ...type.button,
    fontSize: 17,
  },
});
