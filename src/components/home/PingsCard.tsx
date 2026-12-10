// The "know who's home." card on Home: asks, nicely, to turn on pings (push notifications).
// Sits under my status card, above Roommates.
//
//   Ask      ┌──────────────────────────────────────┐
//            │ know who's home.                      │
//            │ Get a ping when a roommate changes…   │
//            │ ┌──────────────────────────────────┐ │
//            │ │ [d.] den. · now                  │ │  ← a little pretend ping
//            │ │ Sam's home.  Go say hi.          │ │
//            │ └──────────────────────────────────┘ │
//            │ [   Turn on   ]  [ Not now ]          │
//            └──────────────────────────────────────┘
//   Blocked  "pings are off." + [ Open settings ] [ Not now ]
//   On       green: "✓ You're on. Quiet while you sleep."  → fades away after 2 s
//
// When it shows: only on the phone (never on web), only if notifications aren't allowed yet, and
// only if "Not now" isn't in effect (src/lib/pingsCardSnooze.ts). Home only exists once you're
// signed in and in a suite (the tabs redirect to onboarding otherwise), so it never shows there.
//
// Every time den. comes back to the front (or the dev-only reset runs), it checks again: so after "Open settings" → switch on →
// back to den., it notices, saves this phone's push token and says "You're on."
//
// Motion: the space opens up (height glides from 0) while the card fades and slides up a little;
// switching Ask → On glides the height and turns the card green; closing does the reverse.

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Linking from 'expo-linking';
import { Check } from 'lucide-react-native';

import * as Haptics from '../../lib/haptics';
import { isPingsCardSnoozed, onPingsCardReset, snoozePingsCard } from '../../lib/pingsCardSnooze';
import { askPushPermission, checkPushPermission, savePushToken } from '../../lib/push';
import type { PushPermission } from '../../lib/push';
import { pingsCardCopy as copy } from '../../lib/pushCopy';
import { colors, fonts, motion, radius, shadow, space, statusColors, touchTarget, type } from '../../theme';
import { PressableScale } from '../PressableScale';

type Phase = 'hidden' | 'ask' | 'blocked' | 'on';
type Drawn = Exclude<Phase, 'hidden'>;

const ON_MS = 2000; // how long "You're on." stays before fading away
// The box that opens and closes hides whatever pokes out of it (overflow: hidden), which would
// also cut off the card's soft shadow. So it's this much bigger on every side than the card, and
// pulled back by the same amount with negative margins.
const SHADOW_ROOM = 20;
const ease = Easing.out(Easing.cubic);
const green = statusColors.home;

type Props = {
  gapAbove: number; // space between my status card and this one (part of the opening animation)
  previewName?: string; // a roommate's name for the pretend ping
};

export function PingsCard(props: Props) {
  if (Platform.OS === 'web') return null; // push only exists on the phone
  return <PingsCardOnPhone {...props} />;
}

function PingsCardOnPhone({ gapAbove, previewName }: Props) {
  const [phase, setPhaseState] = useState<Phase>('hidden');
  // What's drawn. It stays on the last state while the card fades out, so the words don't vanish
  // mid-fade; it's cleared once the card is fully closed.
  const [drawn, setDrawn] = useState<Drawn | null>(null);

  // Read by the "back to the front" check, which runs outside React's render.
  const phaseNow = useRef<Phase>('hidden');
  const asking = useRef(false); // Android's prompt is up: the app goes to the back and returns
  const lastPermission = useRef<PushPermission | null>(null);
  const onTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const setPhase = useCallback((next: Phase) => {
    phaseNow.current = next;
    setPhaseState(next);
    if (next !== 'hidden') setDrawn(next);
    clearTimeout(onTimer.current);
    if (next === 'on') {
      onTimer.current = setTimeout(() => {
        phaseNow.current = 'hidden';
        setPhaseState('hidden');
      }, ON_MS);
    }
  }, []);

  const showOn = useCallback(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setPhase('on');
  }, [setPhase]);

  // Given the permission, decide what to show. Runs when Home opens and every time den.
  // comes back to the front.
  const decide = useCallback(async (permission: PushPermission) => {
    if (asking.current) return; // the Turn on button is handling this one
    const before = lastPermission.current;
    lastPermission.current = permission;
    const showing = phaseNow.current === 'ask' || phaseNow.current === 'blocked';

    if (permission === 'unavailable') return; // couldn't tell: leave things as they are
    if (permission === 'granted') {
      // Turned on outside the card (the phone's settings)? Save the token now, not next launch.
      if (before !== null && before !== 'granted') savePushToken();
      if (showing) showOn();
      return;
    }
    if (phaseNow.current === 'on') return; // mid-"You're on.": let it finish
    if (await isPingsCardSnoozed()) {
      if (showing) setPhase('hidden');
      return;
    }
    setPhase(permission); // 'ask' or 'blocked'
  }, [setPhase, showOn]);

  useEffect(() => {
    const check = () => {
      checkPushPermission().then(decide);
    };
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    const stopReset = onPingsCardReset(check); // Settings → developer → Reset pings card
    return () => {
      sub.remove();
      stopReset();
      clearTimeout(onTimer.current);
    };
  }, [decide]);

  // ─── Buttons ───
  const turnOn = async () => {
    asking.current = true;
    const permission = await askPushPermission();
    asking.current = false;
    lastPermission.current = permission;
    if (permission === 'granted') {
      savePushToken(); // right away, not next time den. opens
      showOn();
    } else if (permission === 'blocked') {
      setPhase('blocked');
    }
    // 'ask' = they closed the prompt or said no once; Android lets us ask again, so stay as is.
  };

  const notNow = () => {
    snoozePingsCard();
    setPhase('hidden');
  };

  const openSettings = () => {
    Linking.openSettings().catch(() => {});
    // Coming back to den. runs decide(), which notices if they switched pings on.
  };

  // ─── Motion ───
  const open = phase !== 'hidden';
  const progress = useSharedValue(0); // 0 = closed, 1 = open
  const boxHeight = useSharedValue(0); // gap + card + shadow room, measured
  const measured = useRef(false);
  const tint = useSharedValue(0); // 0 = white card, 1 = green ("You're on.")

  useEffect(() => {
    progress.set(
      withTiming(open ? 1 : 0, { duration: motion.slow, easing: ease }, (finished) => {
        if (finished && !open) scheduleOnRN(setDrawn, null);
      })
    );
  }, [open, progress]);

  // Follows what's drawn (not `phase`), so "You're on." stays green while it fades away.
  useEffect(() => {
    tint.set(withTiming(drawn === 'on' ? 1 : 0, { duration: motion.slow, easing: ease }));
  }, [drawn, tint]);

  const onLayout = (e: LayoutChangeEvent) => {
    const next = e.nativeEvent.layout.height;
    if (!measured.current) {
      boxHeight.set(next); // first time: no glide, the opening animation handles it
      measured.current = true;
    } else {
      boxHeight.set(withTiming(next, { duration: motion.slow, easing: ease }));
    }
  };

  const boxStyle = useAnimatedStyle(() => ({
    height: boxHeight.value * progress.value,
    marginBottom: -SHADOW_ROOM * progress.value, // so the shadow room takes no space once open
  }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * space.md }],
    backgroundColor: interpolateColor(tint.value, [0, 1], [colors.card, green.tagBg]),
  }));

  if (!drawn) return null;

  return (
    <Animated.View style={[styles.box, boxStyle]}>
      <View onLayout={onLayout} style={[styles.measure, { paddingTop: gapAbove }]}>
        <Animated.View style={[styles.card, cardStyle]}>
          {/* Keyed, so each state fades in when it takes over */}
          <Animated.View key={drawn} entering={FadeIn.duration(motion.normal)}>
            {drawn === 'ask' && <AskContent previewName={previewName} onTurnOn={turnOn} onNotNow={notNow} />}
            {drawn === 'blocked' && <BlockedContent onOpenSettings={openSettings} onNotNow={notNow} />}
            {drawn === 'on' && <OnContent />}
          </Animated.View>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

// ─── The three states ───

function AskContent({
  previewName,
  onTurnOn,
  onNotNow,
}: {
  previewName?: string;
  onTurnOn: () => void;
  onNotNow: () => void;
}) {
  return (
    <View style={styles.stack}>
      <View style={styles.words}>
        <Text style={styles.title}>{copy.askTitle}</Text>
        <Text style={styles.line}>{copy.askLine}</Text>
      </View>

      {/* The pretend ping drops in just after the card arrives */}
      <Animated.View
        entering={FadeInDown.duration(motion.slow).delay(motion.fast)}
        style={styles.preview}
        accessible
        accessibilityLabel={`Example ping: ${copy.previewTitle(previewName)} ${copy.previewLine}`}
      >
        <View style={styles.previewHead}>
          <AppMark />
          <Text style={styles.previewApp}>den.</Text>
          <Text style={styles.previewTime}>· {copy.previewTime}</Text>
        </View>
        <Text style={styles.previewTitle}>{copy.previewTitle(previewName)}</Text>
        <Text style={styles.previewLine}>{copy.previewLine}</Text>
      </Animated.View>

      <Buttons primary={copy.turnOn} onPrimary={onTurnOn} onNotNow={onNotNow} />
    </View>
  );
}

function BlockedContent({ onOpenSettings, onNotNow }: { onOpenSettings: () => void; onNotNow: () => void }) {
  return (
    <View style={styles.stack}>
      <View style={styles.words}>
        <Text style={styles.title}>{copy.blockedTitle}</Text>
        <Text style={styles.line}>{copy.blockedLine}</Text>
      </View>
      <Buttons primary={copy.openSettings} onPrimary={onOpenSettings} onNotNow={onNotNow} />
    </View>
  );
}

function OnContent() {
  return (
    <View style={styles.onRow} accessibilityLiveRegion="polite">
      <View style={styles.onCheck}>
        <Check size={16} color={colors.onPrimary} strokeWidth={3} />
      </View>
      <Text style={styles.onText}>
        <Text style={styles.onTitle}>{copy.onTitle}</Text> {copy.onLine}
      </Text>
    </View>
  );
}

function Buttons({ primary, onPrimary, onNotNow }: { primary: string; onPrimary: () => void; onNotNow: () => void }) {
  return (
    <View style={styles.buttons}>
      <PressableScale
        onPress={onPrimary}
        style={[styles.button, styles.primary]}
        accessibilityRole="button"
        accessibilityLabel={primary}
      >
        <Text style={type.button}>{primary}</Text>
      </PressableScale>
      <PressableScale
        onPress={onNotNow}
        style={[styles.button, styles.secondary]}
        accessibilityRole="button"
        accessibilityLabel={copy.notNow}
      >
        <Text style={styles.secondaryText}>{copy.notNow}</Text>
      </PressableScale>
    </View>
  );
}

// A tiny den. app icon for the pretend ping: white "d" + the green full stop, on black.
function AppMark() {
  return (
    <View style={styles.mark}>
      <Text style={styles.markLetter}>d</Text>
      <View style={styles.markDot} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    overflow: 'hidden', // clips the card while the space opens and closes
    marginHorizontal: -SHADOW_ROOM,
  },
  measure: {
    position: 'absolute', // takes its natural height, whatever the box's height is right now
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: SHADOW_ROOM,
    paddingBottom: SHADOW_ROOM,
  },
  card: {
    padding: space.xl - 2,
    borderRadius: radius.cardLg,
    ...shadow.card,
  },
  stack: {
    gap: space.lg,
  },
  words: {
    gap: space.xs,
  },
  title: {
    ...type.heading,
    fontFamily: fonts.extraBold,
  },
  line: {
    ...type.body,
    color: colors.textMuted,
  },

  // The pretend ping
  preview: {
    gap: 2,
    padding: space.md + 2,
    borderRadius: radius.md + 2,
    backgroundColor: colors.background,
  },
  previewHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    marginBottom: space.xs,
  },
  previewApp: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  previewTime: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textMuted,
  },
  previewTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  previewLine: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textMuted,
  },
  mark: {
    width: 20,
    height: 20,
    borderRadius: 6,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    paddingTop: 1,
  },
  markLetter: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    lineHeight: 17,
    color: colors.onPrimary,
  },
  markDot: {
    width: 3,
    height: 3,
    marginLeft: 1,
    borderRadius: 2,
    backgroundColor: green.dot,
  },

  // Buttons
  buttons: {
    flexDirection: 'row',
    gap: space.sm,
  },
  button: {
    minHeight: touchTarget,
    paddingHorizontal: space.lg + 2,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    backgroundColor: colors.primary,
  },
  secondary: {
    backgroundColor: colors.subtleFill,
  },
  secondaryText: {
    ...type.button,
    color: colors.text,
  },

  // "You're on."
  onRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  onCheck: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: green.dot,
  },
  onText: {
    flex: 1,
    fontFamily: fonts.semiBold,
    fontSize: 16,
    color: green.tagText,
  },
  onTitle: {
    fontFamily: fonts.extraBold,
  },
});
