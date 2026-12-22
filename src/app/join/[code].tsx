// The invite-link screen: https://den.ericzhong.ca/join/K7Q2MX (phone or web, tapped link or
// typed address: Expo Router lands them all here). What you see depends on who you are:
//
//   signed out, iPhone Safari → "you're invited.": the code, and how to put den. on the iPhone
//                        (src/components/join/InviteOnIphone.tsx). "Join in Safari instead" → next line.
//   signed out         → the code is remembered on this device (src/lib/pendingInvite.ts), then
//                        Welcome. After sign-in + profile, the start route brings you back here.
//   no profile yet     → remembered too, then Profile (same way back).
//   no suite           → a quick look at the suite (peek_suite), then the "Join Suite 4B?" card
//                        (roommates' initials / emoji in their colours, never photos).
//                        Join → success buzz, Home. Not now → "find your suite."
//   in THAT suite      → "You're already in Suite 4B. Taking you home…", then Home.
//   in another suite   → "You're in Suite 3A. Leave it first…" + Back home. Nothing is left for you.
//   the link's no good → a friendly line + "Type a code instead" (→ "find your suite.").
//     (wrong or reset code, suite full, too many wrong codes, offline, or not a code at all)
//
// The iPhone home-screen app is different: its icon may have been added from the invite page, and
// then it opens HERE every time, not just once. So there:
//   in any suite       → Home at once: no "already in" pause, no "You're in Suite 3A."
//   code already dealt with (joined, Not now, no good: src/lib/usedInvite.ts) → the normal start.
//
// The remembered code is forgotten on Join, Not now, Type a code instead, when you turn out to
// be in a suite already, and when the code is definitely wrong. Offline keeps it, to try later.
// Words: joinCopy in src/lib/suiteCopy.ts.

import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check, House, Unlink } from 'lucide-react-native';

import { InviteOnIphone } from '../../components/join/InviteOnIphone';
import { JoinCard, JoinNote } from '../../components/join/JoinCard';
import * as Haptics from '../../lib/haptics';
import { parseInviteCode } from '../../lib/inviteLink';
import { clearPendingInvite, savePendingInvite, usePendingInvite } from '../../lib/pendingInvite';
import { getPlace } from '../../lib/place';
import { peekSuite } from '../../lib/suite';
import type { PeekMember, PeekResult } from '../../lib/suite';
import { joinCopy } from '../../lib/suiteCopy';
import { saveUsedInvite, useUsedInvite } from '../../lib/usedInvite';
import { useMyProfile } from '../../state/MyStatus';
import { useSession } from '../../state/Session';
import { useSuite } from '../../state/Suite';
import { colors, motion, space, type } from '../../theme';

const SCREEN_PADDING = 20;
const MIN_SPINNER_MS = 500; // so a fast reply doesn't just flicker the spinner
const TAKE_YOU_HOME_MS = 1400; // time to read "Taking you home…"
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

type Problem = keyof typeof joinCopy.problems;
type Shown =
  | { kind: 'blank' } // on our way somewhere else
  | { kind: 'invite'; code: string } // signed out in iPhone Safari
  | { kind: 'looking' }
  | { kind: 'card'; suite: { name: string; members: PeekMember[] } }
  | { kind: 'already'; suiteName: string | null }
  | { kind: 'elsewhere'; suiteName: string }
  | { kind: 'problem'; reason: Problem };

export default function JoinScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ code: string }>();
  const code = parseInviteCode(String(params.code ?? '')); // null = not a den. code
  const { userId } = useSession();
  const { savedProfile, profileChecked } = useMyProfile();
  const { savedSuite, suiteChecked, joinSuite } = useSuite();
  const pending = usePendingInvite();

  const [peeked, setPeeked] = useState<{ code: string; result: PeekResult } | null>(null);
  const [retry, setRetry] = useState(0); // "Try again" after offline: bumps to peek again
  const [after, setAfter] = useState<Shown | null>(null); // what a Join tap turned up, if anything
  const [busy, setBusy] = useState(false);
  const [joinProblem, setJoinProblem] = useState<string | null>(null);
  // iPhone Safari gets the invite page first, until they choose "Join in Safari instead".
  const [offerIphone, setOfferIphone] = useState(() => getPlace() === 'iphone-safari');
  const inviteCode = !userId && offerIphone ? code : null;

  // iPhone home-screen app (see the top): is there nothing to do here but open den. normally?
  const [inApp] = useState(() => getPlace() === 'iphone-app');
  const usedInvite = useUsedInvite();
  const usedUp = !!code && usedInvite === code;
  const skipToStart = inApp && !busy && !after && (usedUp || !!savedSuite);

  // ─── What to show ───
  let shown: Shown;
  if (after) shown = after;
  else if (usedInvite === undefined || skipToStart) shown = { kind: 'blank' }; // a split second at most
  else if (inviteCode) shown = { kind: 'invite', code: inviteCode };
  else if (!userId || (profileChecked && !savedProfile)) shown = { kind: 'blank' }; // the effect below moves on
  else if (!profileChecked || !suiteChecked) shown = { kind: 'looking' };
  else if (savedSuite && !busy) // busy = I've just joined it: keep the card up until we leave for Home
    shown =
      savedSuite.code === code
        ? { kind: 'already', suiteName: savedSuite.name }
        : { kind: 'elsewhere', suiteName: savedSuite.name };
  else if (!code) shown = { kind: 'problem', reason: 'badCode' };
  else if (peeked?.code !== code) shown = { kind: 'looking' };
  else if (peeked.result.ok) shown = { kind: 'card', suite: peeked.result.suite };
  else shown = { kind: 'problem', reason: peeked.result.reason };

  // ─── Not signed in / no profile: remember the code, go set up first ───
  const sentAway = useRef(false);
  useEffect(() => {
    if (sentAway.current || inviteCode || usedInvite === undefined || skipToStart) return;
    const to = !userId ? '/onboarding' : profileChecked && !savedProfile ? '/onboarding/profile' : null;
    if (!to) return;
    sentAway.current = true;
    (code ? savePendingInvite(code) : Promise.resolve()).then(() => router.replace(to));
  }, [userId, profileChecked, savedProfile, code, inviteCode, usedInvite, skipToStart, router]);

  // ─── Home-screen app, nothing to do here: the normal start ("/" sends you on if you're not set up) ───
  useEffect(() => {
    if (!skipToStart) return;
    clearPendingInvite(); // first, or the start route would send us straight back here
    router.replace('/');
  }, [skipToStart, router]);

  // ─── No suite: peek at the one the code is for ───
  // A wrong code counts as one of your 10 wrong guesses an hour, so peek only ONCE per code
  // (the ref also stops React's development double-run from guessing twice).
  const needsPeek =
    usedInvite !== undefined && !usedUp && !!userId && profileChecked && suiteChecked && !!savedProfile && !savedSuite && !!code;
  const peekedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!needsPeek || !code || peekedFor.current === `${code}#${retry}`) return;
    peekedFor.current = `${code}#${retry}`;
    peekSuite(code).then((result) => setPeeked({ code, result }));
  }, [needsPeek, code, retry]);

  // ─── Forget the remembered code once it's done its job (or can't) ───
  const settled =
    shown.kind === 'already' ||
    shown.kind === 'elsewhere' ||
    (shown.kind === 'problem' && (shown.reason === 'badCode' || shown.reason === 'tooManyTries'));
  useEffect(() => {
    if (settled && pending) clearPendingInvite();
  }, [settled, pending]);
  const badCode = shown.kind === 'problem' && shown.reason === 'badCode';
  useEffect(() => {
    if (badCode && code) saveUsedInvite(code);
  }, [badCode, code]);

  // ─── Already in this suite: a moment to read it, then Home ───
  const goingHome = shown.kind === 'already';
  useEffect(() => {
    if (!goingHome) return;
    const timer = setTimeout(() => router.replace('/'), TAKE_YOU_HOME_MS);
    return () => clearTimeout(timer);
  }, [goingHome, router]);

  // ─── Buttons ───
  const join = async () => {
    if (busy || !code) return;
    setBusy(true);
    setJoinProblem(null);
    const [result] = await Promise.all([joinSuite(code), wait(MIN_SPINNER_MS)]);

    if (result.ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setAfter({ kind: 'blank' }); // so "you're already in it" never flashes on the way out
      await Promise.all([clearPendingInvite(), saveUsedInvite(code)]);
      router.replace('/'); // replace, so "back" from Home doesn't come back here
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    setBusy(false);
    if (result.reason === 'alreadyInSuite') setAfter({ kind: 'already', suiteName: result.suite?.name ?? null });
    else if (result.reason === 'offline' || result.reason === 'unknown') setJoinProblem(joinCopy.joinProblems[result.reason]);
    else setAfter({ kind: 'problem', reason: result.reason });
  };

  const findYourSuite = () => {
    clearPendingInvite();
    if (code) saveUsedInvite(code);
    router.replace('/onboarding/suite');
  };

  const tryAgain = () => {
    setAfter(null);
    setPeeked(null);
    setRetry((n) => n + 1);
  };

  // ─── Drawing ───
  const title =
    shown.kind === 'already'
      ? joinCopy.alreadyTitle
      : shown.kind === 'elsewhere'
        ? joinCopy.elsewhereTitle
        : shown.kind === 'problem'
          ? joinCopy.problemTitle
          : joinCopy.title;

  if (shown.kind === 'blank') return <View style={styles.screen} />;
  if (shown.kind === 'invite') return <InviteOnIphone code={shown.code} onStay={() => setOfferIphone(false)} />;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + space.xxl * 2, paddingBottom: insets.bottom + space.lg },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Keyed by the words, so the title only slides in again when it changes. */}
      <Animated.View key={title} entering={enter(0)} style={styles.titleBlock}>
        <Text style={type.title}>{title}</Text>
      </Animated.View>

      {/* Keyed by what's shown, so each new card fades and slides in. */}
      <Animated.View key={shown.kind} entering={enter(60)} style={styles.body}>
        {shown.kind === 'looking' ? (
          <Animated.View entering={FadeIn.duration(motion.normal).delay(200)} style={styles.looking}>
            <ActivityIndicator size="small" color={colors.textMuted} />
            <Text style={styles.lookingText}>{joinCopy.looking}</Text>
          </Animated.View>
        ) : shown.kind === 'card' ? (
          <JoinCard
            suiteName={shown.suite.name}
            members={shown.suite.members}
            busy={busy}
            problem={joinProblem}
            onJoin={join}
            onNotNow={findYourSuite}
          />
        ) : shown.kind === 'already' ? (
          <JoinNote
            icon={Check}
            tone="home"
            title={joinCopy.alreadyIn(shown.suiteName)}
            line={joinCopy.alreadyLine}
          />
        ) : shown.kind === 'elsewhere' ? (
          <JoinNote
            icon={House}
            tone="out"
            title={joinCopy.elsewhereLine(shown.suiteName)}
            line={joinCopy.elsewhereHint}
            button={{ label: joinCopy.goHome, onPress: () => router.replace('/') }}
          />
        ) : (
          <JoinNote
            icon={Unlink}
            tone="hang"
            title={joinCopy.problems[shown.reason][0]}
            line={joinCopy.problems[shown.reason][1]}
            button={{ label: joinCopy.typeInstead, onPress: findYourSuite }}
            link={
              shown.reason === 'offline' || shown.reason === 'unknown'
                ? { label: joinCopy.tryAgain, onPress: tryAgain }
                : undefined
            }
          />
        )}
      </Animated.View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: SCREEN_PADDING,
  },
  titleBlock: {
    marginBottom: space.xl,
  },
  body: {
    gap: space.lg,
  },
  looking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
  },
  lookingText: {
    ...type.body,
    color: colors.textMuted,
  },
});
