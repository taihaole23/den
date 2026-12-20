// Change status: "what are you up to?"
// Opens from the centre button in the island, or "Change" on the home card.
//
// The middle scrolls (SheetScrollView) so nothing gets cut off on short screens;
// "Update status" stays pinned at the bottom. Statuses are a looping wheel
// (StatusWheel); the time pills scroll sideways if they don't fit.
//
// Custom opens a "( −  until 11:45 pm  + )" row under the time pills (TimeStepper);
// the row's height glides open and shut (AutoHeight).
//
// Picks are kept on this screen until "Update status" is tapped. Closing any
// other way (X, swipe down, back button) throws them away.

import { useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from '../lib/haptics';
import { useRouter } from 'expo-router';
import { X } from 'lucide-react-native';

import { AutoHeight } from '../components/AutoHeight';
import { ScrollView } from 'react-native-gesture-handler';

import { Chip } from '../components/Chip';
import { PressableScale } from '../components/PressableScale';
import { Sheet, SheetScrollView } from '../components/Sheet';
import { StatusWheel } from '../components/StatusWheel';
import type { SheetHandle } from '../components/Sheet';
import { SwapText } from '../components/SwapText';
import { TimeStepper, startingTime } from '../components/TimeStepper';
import { Toggle } from '../components/Toggle';
import {
  durationInfo,
  durations,
  formatUntil,
  statusChipLabels,
  statusOrder,
  statusPhrases,
  untilIChange,
} from '../lib/statusCopy';
import type { DurationKey } from '../lib/statusCopy';
import { useMyStatus } from '../state/MyStatus';
import { colors, fonts, motion, radius, shadow, space, statusColors, type } from '../theme';
import type { StatusKey } from '../theme';

// The wheel's pills, in order (after the last one comes the first again).
const wheelItems = statusOrder.map((key) => ({ key, label: statusChipLabels[key], dot: statusColors[key].dot }));

// When a word in the sentence changes width, the words after it glide over.
const glide = LinearTransition.duration(180).easing(Easing.out(Easing.cubic));
// The Custom row fading in as it opens. (Plain preset only: see memory note on web entering animations.)
const appear = FadeIn.duration(motion.normal).delay(motion.fast).easing(Easing.bezier(0.33, 1, 0.68, 1));

export default function StatusScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const sheet = useRef<SheetHandle>(null);
  const { myStatus, duration: savedDuration, letSuiteKnow: savedLetSuiteKnow, updateMyStatus } = useMyStatus();

  // Start from whatever I picked last time (or Home, if I've never set one).
  const [status, setStatus] = useState<StatusKey>(myStatus?.key ?? 'home');
  const [duration, setDuration] = useState<DurationKey>(savedDuration);
  const [letSuiteKnow, setLetSuiteKnow] = useState(savedLetSuiteKnow);
  // Custom's end time. Starts on my current end time if I picked Custom last time, else ~an hour away.
  const [customUntil, setCustomUntil] = useState(() =>
    startingTime(savedDuration === 'custom' && myStatus?.endsAt ? new Date(myStatus.endsAt) : null),
  );
  const custom = duration === 'custom';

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
    sheet.current?.close(() => updateMyStatus({ status, duration, until: custom ? customUntil : undefined, letSuiteKnow }));
  };

  const phrase = statusPhrases[status];
  const time = durationInfo(duration);
  // "for an hour", or with Custom: "until 11:45 pm" (or "until 4:35 am tomorrow").
  const timeLead = custom ? 'until' : time.lead;
  const timeWord = custom ? formatUntil(customUntil) : time.word;

  return (
    <Sheet ref={sheet} onClosed={leave}>
      <View style={styles.topRow}>
        <PressableScale onPress={close} style={styles.closeButton} accessibilityRole="button" accessibilityLabel="Close">
          <X size={24} color={colors.text} strokeWidth={2.2} />
        </PressableScale>
      </View>

      <SheetScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {/* Question + live sentence: "I'm studying for an hour" */}
        <View style={styles.header}>
          <Text style={styles.title}>what are you up to?</Text>
          <View
            style={styles.sentence}
            accessible
            accessibilityLiveRegion="polite"
            accessibilityLabel={`${phrase.me} ${phrase.word} ${timeLead} ${timeWord}`}
          >
            <Animated.View layout={glide}>
              <SwapText style={styles.muted}>{phrase.me}</SwapText>
            </Animated.View>
            <Animated.View layout={glide}>
              <SwapText style={styles.bold}>{phrase.word}</SwapText>
            </Animated.View>
            <Animated.View layout={glide}>
              <SwapText style={styles.muted}>{timeLead}</SwapText>
            </Animated.View>
            <Animated.View layout={glide}>
              <SwapText style={styles.bold}>{timeWord}</SwapText>
            </Animated.View>
          </View>
        </View>

        <StatusWheel items={wheelItems} value={status} onChange={setStatus} />

        <View accessibilityRole="radiogroup">
          {/* "Until I change": its own full-width line, first. The timed ones sit below. */}
          <View style={[styles.durations, styles.openRow]}>
            <Chip
              size="small"
              label={untilIChange.chip}
              selected={duration === 'open'}
              onPress={() => setDuration('open')}
            />
          </View>
          {/* Fills the row when there's room; scrolls sideways when there isn't. */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.durationScroll}
            contentContainerStyle={[styles.durations, styles.durationContent]}
          >
            {durations.map((d) => (
              <Chip
                key={d.key}
                size="small"
                label={d.chip}
                selected={duration === d.key}
                onPress={() => setDuration(d.key)}
              />
            ))}
          </ScrollView>
          {/* Custom's time picker. Zero tall when closed; glides open when Custom is picked. */}
          <AutoHeight>
            {custom && (
              <Animated.View entering={appear} style={styles.customRow}>
                <TimeStepper value={customUntil} onChange={setCustomUntil} tone="light" />
              </Animated.View>
            )}
          </AutoHeight>
        </View>

        <View style={styles.toggleCard}>
          <View style={styles.toggleText}>
            <Text style={styles.toggleTitle}>Let the suite know</Text>
            <Text style={styles.toggleNote}>Pings roommates who opted in</Text>
          </View>
          <Toggle value={letSuiteKnow} onChange={setLetSuiteKnow} label="Let the suite know" />
        </View>

      </SheetScrollView>

      {/* Pinned below the scrolling part, so it's never cut off. */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.lg }]}>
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

const SIDE = space.lg + 4; // the screen's side margin

const styles = StyleSheet.create({
  // Only as tall as its content (the sheet fits it); shrinks and scrolls on a short screen.
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: SIDE,
    paddingTop: space.xs,
    paddingBottom: space.xl,
    gap: space.lg + 2,
  },
  topRow: {
    paddingHorizontal: SIDE,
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
  durations: {
    flexDirection: 'row',
    gap: space.sm,
  },
  // The sideways row reaches the screen edges (so pills slide off the edge rather
  // than vanish at the margin), with room above and below for the picked pill's grow + shadow.
  durationScroll: {
    marginHorizontal: -SIDE,
    marginVertical: -space.md,
  },
  durationContent: {
    flexGrow: 1,
    paddingHorizontal: SIDE,
    paddingVertical: space.md,
  },
  openRow: {
    marginBottom: space.sm,
  },
  customRow: {
    flexDirection: 'row',
    paddingTop: space.sm + 2,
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
  footer: {
    paddingHorizontal: SIDE,
    paddingTop: space.sm,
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
