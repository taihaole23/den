// The QR scanner, opened by the ⌗ button on "find your suite." (phones only: that button isn't
// there on web).
//
//   ( × )
//   point it at the code.
//
//        ┌─            ─┐
//                              ← the camera, darkened around a rounded window
//        └─            ─┘
//      Your roommate's invite QR…
//
//      [ Type the code instead ]
//
// What happens when it sees a QR:
//   a den. code (link, den:// link or bare code; parseInviteCode decides)
//     → freeze the picture, join (join_suite, via src/state/Suite.tsx)
//     → worked: the corners turn green, a tick pops in, buzz, Home ~0.4 s later
//     → already in a suite: "Taking you there…", then Home
//     → anything else: a line under the window, and scanning picks up again
//   any other QR → "That's not a den. code." for 2 s (that same QR is ignored meanwhile)
//
// The camera reports the same QR many times a second, so `busy` (a ref, which changes at once,
// unlike state) makes sure a code is joined exactly once. A code that failed for good (wrong,
// full) is ignored for the rest of this visit, so holding the phone still doesn't use up the
// 10-wrong-codes-an-hour limit. Offline / "something went wrong" can retry after 3 s.
//
// Camera permission: asked each time this opens, until it's allowed. Said no → a calm card with "Type the code
// instead" and "Allow camera" (or "Open settings" once Android won't ask again).
//
// See-through screen (src/app/_layout.tsx) that fades its own background in, like Profile.

import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { Check, ScanQrCode, X } from 'lucide-react-native';

import { PressableScale } from '../components/PressableScale';
import { SwapText } from '../components/SwapText';
import * as Haptics from '../lib/haptics';
import { parseInviteCode } from '../lib/inviteLink';
import type { SuiteActionProblem } from '../lib/suite';
import { scanCopy, suiteErrorCopy } from '../lib/suiteCopy';
import { useSuite } from '../state/Suite';
import { colors, fonts, motion, radius, shadow, space, statusColors, touchTarget, type } from '../theme';

const WINDOW = 248; // the see-through square in the middle
const WINDOW_RADIUS = 36;
const CORNER = 44; // length of each corner mark
const SCRIM = 'rgba(17, 17, 20, 0.55)'; // the darkened camera around the window
const NOT_DEN_MS = 2000;
const RETRY_MS = 3000; // offline / unknown: the same code can be tried again after this
const HOME_AFTER_MS = 400; // time to see the tick
const TAKE_YOU_THERE_MS = 1400; // time to read "Taking you there…"

// After these, scanning more codes can't help (every try would fail the same way): stay frozen.
const STOP_FOR: SuiteActionProblem[] = ['tooManyTries', 'noProfile', 'signedOut'];
// After these, the same QR is wrong for good: ignore it until the scanner is closed.
const NEVER_AGAIN: SuiteActionProblem[] = ['badCode', 'suiteFull'];

type Line = { text: string; problem: boolean };
const HINT: Line = { text: scanCopy.hint, problem: false };

export default function ScanScreen() {
  const router = useRouter();
  // request: true → asks the moment this opens (Android: "Allow den. to take pictures?"), or
  // answers at once if it's already allowed. `permission` stays null until there's an answer.
  const [permission, requestPermission] = useCameraPermissions({ request: true });
  const [asking, setAsking] = useState(false); // "Allow camera" tapped: the question is on screen

  const askAgain = () => {
    setAsking(true);
    requestPermission()
      .catch(() => {})
      .finally(() => setAsking(false));
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace('/onboarding/suite'));

  // Still finding out, or the question is on screen: just the background, no "camera's off" flash.
  const waiting = !permission || asking;

  if (permission?.granted) return <Scanner onClose={close} />;
  return (
    <Animated.View entering={FadeIn.duration(motion.fast)} style={[styles.screen, styles.light]}>
      {waiting ? null : <Denied canAskAgain={permission.canAskAgain} onAllow={askAgain} onClose={close} />}
    </Animated.View>
  );
}

// ─── The camera, once it's allowed ───────────────────────────────────────────
function Scanner({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { joinSuite } = useSuite();
  const camera = useRef<CameraView>(null);
  const busy = useRef(false); // true from the moment a den. code is seen
  const skip = useRef(new Map<string, number>()); // QR text → ignore it until this time (ms)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [line, setLine] = useState<Line>(HINT);
  const [joining, setJoining] = useState(false);
  const done = useSharedValue(0); // 0 → 1 when joining worked: green corners + tick

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);
  const later = (ms: number, then: () => void) => {
    timers.current.push(setTimeout(then, ms));
  };

  const onScan = async ({ data }: BarcodeScanningResult) => {
    if (busy.current) return;
    const now = Date.now();
    if (now < (skip.current.get(data) ?? 0)) return;

    const code = parseInviteCode(data);
    if (!code) {
      skip.current.set(data, now + NOT_DEN_MS);
      Haptics.selectionAsync().catch(() => {});
      setLine({ text: scanCopy.notDen, problem: true });
      later(NOT_DEN_MS, () => setLine((shown) => (shown.text === scanCopy.notDen ? HINT : shown)));
      return;
    }

    busy.current = true; // every later frame is ignored from here
    camera.current?.pausePreview().catch(() => {});
    setJoining(true);
    setLine({ text: scanCopy.joining, problem: false });
    const result = await joinSuite(code);

    if (result.ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      done.set(withTiming(1, { duration: motion.normal, easing: Easing.out(Easing.cubic) }));
      setJoining(false);
      setLine({ text: scanCopy.joined, problem: false });
      later(HOME_AFTER_MS, () => router.replace('/')); // replace: "back" from Home shouldn't land here
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    setJoining(false);
    if (result.reason === 'alreadyInSuite') {
      setLine({ text: suiteErrorCopy.alreadyInSuite(result.suite?.name ?? null), problem: false });
      later(TAKE_YOU_THERE_MS, () => router.replace('/'));
      return;
    }
    setLine({ text: suiteErrorCopy[result.reason], problem: true });
    if (STOP_FOR.includes(result.reason)) return; // stays frozen; "Type the code instead" still works
    skip.current.set(data, NEVER_AGAIN.includes(result.reason) ? Infinity : Date.now() + RETRY_MS);
    camera.current?.resumePreview().catch(() => {});
    busy.current = false;
  };

  const cornerStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(done.get(), [0, 1], [colors.onPrimary, statusColors.home.dot]),
  }));
  const tickStyle = useAnimatedStyle(() => ({
    opacity: done.get(),
    transform: [{ scale: 0.6 + 0.4 * done.get() }],
  }));

  return (
    <Animated.View entering={FadeIn.duration(motion.fast)} style={[styles.screen, styles.dark]}>
      <StatusBar style="light" />
      <CameraView
        ref={camera}
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={onScan}
      />

      <View style={[styles.overlay, { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.xl }]}>
        <View style={styles.above}>
          <PressableScale
            style={styles.closeButton}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={scanCopy.close}
            hitSlop={8}
          >
            <X size={22} color={colors.text} strokeWidth={2.4} />
          </PressableScale>
          <Text style={[type.title, styles.titleOnCamera]}>{scanCopy.title}</Text>
        </View>

        <View style={styles.middle}>
          <View style={styles.window}>
            {/* The darkened camera around the window: one huge rounded border with a hole in
            the middle. Drawn from the window itself so the hole always lines up with it. */}
            <View pointerEvents="none" style={styles.scrim} />
            <Animated.View style={[styles.corner, styles.topLeft, cornerStyle]} />
            <Animated.View style={[styles.corner, styles.topRight, cornerStyle]} />
            <Animated.View style={[styles.corner, styles.bottomLeft, cornerStyle]} />
            <Animated.View style={[styles.corner, styles.bottomRight, cornerStyle]} />
            {joining ? <ActivityIndicator color={colors.onPrimary} size="large" /> : null}
            <Animated.View style={[styles.tick, tickStyle]}>
              <Check size={34} color={colors.onPrimary} strokeWidth={3} />
            </Animated.View>
          </View>
          <View style={[styles.lineBox, line.problem && styles.lineBoxProblem]}>
            <SwapText style={styles.lineText}>{line.text}</SwapText>
          </View>
        </View>

        <PressableScale
          style={[styles.typeButton, styles.above]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={scanCopy.typeInstead}
        >
          <Text style={styles.typeButtonText}>{scanCopy.typeInstead}</Text>
        </PressableScale>
      </View>
    </Animated.View>
  );
}

// ─── Camera not allowed ──────────────────────────────────────────────────────
function Denied({ canAskAgain, onAllow, onClose }: { canAskAgain: boolean; onAllow: () => void; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.deniedScreen, { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.xl }]}>
      <PressableScale
        style={[styles.closeButton, styles.closeOnLight]}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={scanCopy.close}
        hitSlop={8}
      >
        <X size={22} color={colors.text} strokeWidth={2.4} />
      </PressableScale>

      <Animated.View entering={FadeIn.duration(motion.slow)} style={styles.deniedCard}>
        <View style={styles.deniedIcon}>
          <ScanQrCode size={26} color={statusColors.out.tagText} strokeWidth={2.2} />
        </View>
        <Text style={type.title}>{scanCopy.deniedTitle}</Text>
        <Text style={styles.deniedLine}>{scanCopy.deniedLine}</Text>

        <PressableScale style={styles.primaryButton} onPress={onClose} accessibilityRole="button">
          <Text style={styles.primaryButtonText}>{scanCopy.typeInstead}</Text>
        </PressableScale>
        <PressableScale
          style={styles.secondaryButton}
          // Android stops showing the question after a second "no": only Settings can change it then.
          onPress={canAskAgain ? onAllow : () => Linking.openSettings().catch(() => {})}
          accessibilityRole="button"
        >
          <Text style={styles.secondaryButtonText}>{canAskAgain ? scanCopy.allow : scanCopy.openSettings}</Text>
        </PressableScale>
      </Animated.View>
    </View>
  );
}

const FILL = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;
const HOLE = 2000; // how far the scrim's border reaches past the window (off every screen edge)

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  dark: {
    backgroundColor: '#000000',
    overflow: 'hidden', // the scrim reaches far off screen
  },
  light: {
    backgroundColor: colors.background,
  },
  scrim: {
    position: 'absolute',
    top: -HOLE,
    left: -HOLE,
    width: WINDOW + HOLE * 2,
    height: WINDOW + HOLE * 2,
    borderWidth: HOLE,
    borderRadius: WINDOW_RADIUS + HOLE, // makes the hole's own corners WINDOW_RADIUS round
    borderColor: SCRIM,
  },
  overlay: {
    ...FILL,
    paddingHorizontal: 20,
  },
  above: {
    zIndex: 1, // over the scrim, which reaches out from the window across the whole screen
  },
  closeButton: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeOnLight: {
    ...shadow.card,
  },
  titleOnCamera: {
    marginTop: space.xl,
    color: colors.onPrimary,
  },
  middle: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xl,
  },
  window: {
    width: WINDOW,
    height: WINDOW,
    alignItems: 'center',
    justifyContent: 'center',
  },
  corner: {
    position: 'absolute',
    width: CORNER,
    height: CORNER,
  },
  topLeft: {
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: WINDOW_RADIUS,
  },
  topRight: {
    top: 0,
    right: 0,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: WINDOW_RADIUS,
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: WINDOW_RADIUS,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: WINDOW_RADIUS,
  },
  tick: {
    position: 'absolute',
    width: 72,
    height: 72,
    borderRadius: radius.pill,
    backgroundColor: statusColors.home.dot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lineBox: {
    maxWidth: 320,
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    backgroundColor: 'rgba(17, 17, 20, 0.6)',
  },
  lineBoxProblem: {
    backgroundColor: statusColors.hang.tagText,
  },
  lineText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    lineHeight: 21,
    color: colors.onPrimary,
    textAlign: 'center',
  },
  typeButton: {
    alignSelf: 'center',
    minHeight: 56,
    paddingHorizontal: space.xl + 4,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeButtonText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  deniedScreen: {
    flex: 1,
    paddingHorizontal: 20,
  },
  deniedCard: {
    marginTop: space.xl,
    backgroundColor: colors.card,
    borderRadius: radius.cardLg,
    padding: space.lg + 4,
    gap: space.md,
    ...shadow.card,
  },
  deniedIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: statusColors.out.tagBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deniedLine: {
    ...type.bodyLarge,
    color: colors.textMuted,
    marginBottom: space.sm,
  },
  primaryButton: {
    minHeight: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.onPrimary,
  },
  secondaryButton: {
    minHeight: 52,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
});
