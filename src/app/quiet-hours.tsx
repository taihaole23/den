// Settings → Notifications → Quiet hours: "quiet hours." (design/Settings — quiet hours@2x.png)
//
//   - The switch, with a summary under it: "11:00 pm – 8:00 am · every night".
//   - time: From / Until cards. Tap one and a picker opens under them
//     (src/components/settings/QuietTimePicker.tsx); tap it again, or Done, to close it.
//   - days ("the night it starts"): S M T W T F S. Tue 11 pm → Wed 8 am counts as Tuesday.
//     At least one stays picked (turn the switch off instead).
//   - A note: pings in quiet hours are skipped, not saved for morning.
//   - "Uses your phone's time zone (Toronto)."
//
// Off = the times and days fade back and can't be tapped (they're kept for next time).
// The switch and the days save at once; times save once you stop tapping for a moment
// (or when you leave the page), so picking 11:30 pm is one save, not three.
// The database works quiet hours out in the time zone saved with them: this phone's, refreshed
// on every save and each time den. opens (src/state/NotificationPrefs.tsx).

import { useEffect, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, FadeIn, interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Redirect } from 'expo-router';
import { Moon } from 'lucide-react-native';

import { AutoHeight } from '../components/AutoHeight';
import { PressableScale } from '../components/PressableScale';
import { Dim } from '../components/settings/Dim';
import { QuietTimePicker } from '../components/settings/QuietTimePicker';
import { Group, Row, SectionLabel } from '../components/settings/SettingsList';
import { SCREEN_PADDING, SubPage, enterAt } from '../components/settings/SubPage';
import { useToast } from '../components/Toast';
import { Toggle } from '../components/Toggle';
import * as Haptics from '../lib/haptics';
import { describeQuiet, formatClock, nightLetters, nightNames, notificationsCopy, quietCopy as copy } from '../lib/notificationCopy';
import { phoneTimeZone } from '../lib/notificationPrefs';
import type { PrefsPatch } from '../lib/notificationPrefs';
import { useNotificationPrefs } from '../state/NotificationPrefs';
import type { PrefsOutcome } from '../state/NotificationPrefs';
import { useSession } from '../state/Session';
import { colors, fonts, motion, radius, shadow, space, statusColors, touchTarget } from '../theme';

const TIME_SAVE_DELAY_MS = 700; // a pause this long after the last tap saves the time
const NIGHT_GAP = 6;
const DAYS_CARD_PADDING = 12;

type Editing = 'from' | 'until' | null;

export default function QuietHoursScreen() {
  const { userId } = useSession();
  if (!userId) return <Redirect href="/" />;
  return <QuietHoursPage />;
}

function QuietHoursPage() {
  const toast = useToast();
  const { width } = useWindowDimensions();
  const { prefs, ready, changePrefs, flushPrefs } = useNotificationPrefs();
  const [editing, setEditing] = useState<Editing>(null);
  const [zone] = useState(phoneTimeZone);

  const report = (outcome: PrefsOutcome) => {
    if (outcome === 'saved' || outcome === 'superseded') return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    toast.show(notificationsCopy.failed(outcome));
  };
  const change = (patch: PrefsPatch, delay = 0) => changePrefs(patch, delay).then(report);

  const warn = (line: string) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    toast.show(line);
  };

  const pickTime = (which: 'from' | 'until', minutes: number) => {
    const other = which === 'from' ? prefs.quietUntil : prefs.quietFrom;
    if (minutes === other) return warn(copy.sameTime); // the database refuses it too
    change(which === 'from' ? { quietFrom: minutes } : { quietUntil: minutes }, TIME_SAVE_DELAY_MS);
  };

  const toggleNight = (night: number) => {
    const on = prefs.quietNights.includes(night);
    if (on && prefs.quietNights.length === 1) return warn(copy.keepOneNight);
    Haptics.selectionAsync().catch(() => {});
    const nights = on ? prefs.quietNights.filter((n) => n !== night) : [...prefs.quietNights, night].sort((a, b) => a - b);
    change({ quietNights: nights });
  };

  // Seven round buttons across the card, as big as fit (46 at most, like the design).
  const night = Math.min(46, Math.floor((width - SCREEN_PADDING * 2 - DAYS_CARD_PADDING * 2 - NIGHT_GAP * 6) / 7));

  return (
    <SubPage title={copy.title} fallback="/notifications" toast={toast.current} onLeave={flushPrefs}>
      <Animated.View entering={enterAt(60)}>
        <Dim when={!ready}>
          <Group>
            <Row
              title={copy.switchTitle}
              subtitle={describeQuiet(prefs.quietFrom, prefs.quietUntil, prefs.quietNights)}
              right={
                <Toggle
                  value={prefs.quietOn}
                  onChange={(on) => {
                    if (!on) setEditing(null);
                    change({ quietOn: on });
                  }}
                  label={copy.switchTitle}
                />
              }
            />
          </Group>
        </Dim>
      </Animated.View>

      <Dim when={!ready || !prefs.quietOn} style={styles.stack}>
        <Animated.View entering={enterAt(120)}>
          <SectionLabel>{copy.timeLabel}</SectionLabel>
          <View style={styles.times}>
            <TimeCard
              label={copy.from}
              minutes={prefs.quietFrom}
              selected={editing === 'from'}
              onPress={() => setEditing((e) => (e === 'from' ? null : 'from'))}
            />
            <TimeCard
              label={copy.until}
              minutes={prefs.quietUntil}
              selected={editing === 'until'}
              onPress={() => setEditing((e) => (e === 'until' ? null : 'until'))}
            />
          </View>
          {/* The picker's space glides open and shut under the cards. */}
          <AutoHeight>
            {editing && (
              <Animated.View entering={FadeIn.duration(motion.normal)} style={styles.pickerCard}>
                <QuietTimePicker
                  key={editing} // a fresh picker for each card
                  label={editing === 'from' ? copy.from : copy.until}
                  value={editing === 'from' ? prefs.quietFrom : prefs.quietUntil}
                  onChange={(m) => pickTime(editing, m)}
                  onDone={() => setEditing(null)}
                />
              </Animated.View>
            )}
          </AutoHeight>
        </Animated.View>

        <Animated.View entering={enterAt(180)}>
          <SectionLabel note={copy.daysNote}>{copy.daysLabel}</SectionLabel>
          <View style={styles.daysCard}>
            {nightLetters.map((letter, i) => (
              <NightButton
                key={i}
                letter={letter}
                name={nightNames[i]}
                size={night}
                selected={prefs.quietNights.includes(i)}
                onPress={() => toggleNight(i)}
              />
            ))}
          </View>
        </Animated.View>
      </Dim>

      <Animated.View entering={enterAt(240)} style={styles.note}>
        <Moon size={22} color={statusColors.sleeping.tagText} strokeWidth={2.2} />
        <Text style={styles.noteText}>{copy.note}</Text>
      </Animated.View>

      <Animated.View entering={enterAt(280)}>
        <Text style={styles.zone}>{copy.zone(zone)}</Text>
      </Animated.View>
    </SubPage>
  );
}

// "From / 11:00 pm". Picked = a black ring, while its picker is open.
function TimeCard({ label, minutes, selected, onPress }: { label: string; minutes: number; selected: boolean; onPress: () => void }) {
  const ring = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    ring.set(withTiming(selected ? 1 : 0, { duration: motion.fast, easing: Easing.out(Easing.quad) }));
  }, [selected, ring]);
  const ringStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(ring.value, [0, 1], [colors.card, colors.primary]),
  }));

  return (
    <PressableScale
      style={styles.timeCardOuter}
      scaleTo={0.97}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${formatClock(minutes)}`}
      accessibilityState={{ expanded: selected }}
    >
      <Animated.View style={[styles.timeCard, ringStyle]}>
        <Text style={styles.timeLabel}>{label}</Text>
        <Text style={styles.timeValue} numberOfLines={1} adjustsFontSizeToFit>
          {formatClock(minutes)}
        </Text>
      </Animated.View>
    </PressableScale>
  );
}

// One night: black with a white letter when picked, grey when not. Eases, no bounce.
function NightButton({
  letter,
  name,
  size,
  selected,
  onPress,
}: {
  letter: string;
  name: string;
  size: number;
  selected: boolean;
  onPress: () => void;
}) {
  const on = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    on.set(withTiming(selected ? 1 : 0, { duration: 180, easing: Easing.out(Easing.quad) }));
  }, [selected, on]);
  const fill = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.value, [0, 1], [colors.subtleFill, colors.primary]),
    transform: [{ scale: 0.94 + on.value * 0.06 }],
  }));
  const ink = useAnimatedStyle(() => ({
    color: interpolateColor(on.value, [0, 1], [colors.textMuted, colors.onPrimary]),
  }));

  return (
    <PressableScale
      onPress={onPress}
      haptic={false} // toggleNight buzzes (or warns) itself
      hitSlop={Math.max(0, Math.ceil((touchTarget - size) / 2))}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${name} night`}
    >
      <Animated.View style={[styles.night, { width: size, height: size }, fill]}>
        <Animated.Text style={[styles.nightText, ink]}>{letter}</Animated.Text>
      </Animated.View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: space.xl,
  },
  times: {
    flexDirection: 'row',
    gap: space.md,
  },
  timeCardOuter: {
    flex: 1,
  },
  timeCard: {
    backgroundColor: colors.card,
    borderRadius: radius.cardLg,
    borderWidth: 2,
    paddingHorizontal: 18,
    paddingVertical: 16,
    gap: 2,
    minHeight: 96,
    justifyContent: 'center',
    ...shadow.card,
  },
  timeLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
  },
  timeValue: {
    fontFamily: fonts.extraBold,
    fontSize: 30,
    letterSpacing: -0.8,
    color: colors.text,
  },
  // Flat (no shadow): AutoHeight clips while it glides, and a clipped shadow looks broken.
  pickerCard: {
    marginTop: space.md,
    padding: space.lg,
    backgroundColor: colors.card,
    borderRadius: radius.card,
  },
  daysCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: DAYS_CARD_PADDING,
    backgroundColor: colors.card,
    borderRadius: radius.pill,
    ...shadow.card,
  },
  night: {
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nightText: {
    fontFamily: fonts.extraBold,
    fontSize: 17,
  },
  note: {
    flexDirection: 'row',
    gap: space.md,
    padding: 20,
    borderRadius: radius.card,
    backgroundColor: statusColors.sleeping.tagBg,
  },
  noteText: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 16,
    lineHeight: 23,
    color: statusColors.sleeping.tagText,
  },
  zone: {
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
