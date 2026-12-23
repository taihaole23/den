// A plan, opened from its ticket: everyone's answer, and what I can do about it.
//
//   dinner.
//   tonight at 7:00 pm · Eric's plan
//   ┌──────────────────────────────┐
//   │ (E✓) Eric                 in │
//   │ (J)  You       no answer yet │
//   └──────────────────────────────┘
//   ( Can't make it )  ( I'm in )      ← the host gets "Cancel plan" (tap twice) and "Change it"
//
// A sheet over whatever's below, like the detailed week. If the plan goes away while it's open
// (cancelled, I was taken off it, or it ended), the sheet closes and says so.

import { useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { SheetDialog } from '../../components/calendar/SheetDialog';
import { AnswerButtons, QUIET_BUTTON } from '../../components/plans/AnswerButtons';
import { PlanFace } from '../../components/plans/PlanFace';
import { useAnswerPlan } from '../../components/plans/useAnswerPlan';
import { usePlanPeople } from '../../components/plans/usePlanPeople';
import { PressableScale } from '../../components/PressableScale';
import { Sheet, SheetScrollView } from '../../components/Sheet';
import type { SheetHandle } from '../../components/Sheet';
import { SwapText } from '../../components/SwapText';
import * as Haptics from '../../lib/haptics';
import { answerWords, planCopy, planProblemLine, sheetLine } from '../../lib/planCopy';
import type { PlanProblem } from '../../lib/plans/types';
import { usePlans } from '../../state/Plans';
import { useSession } from '../../state/Session';
import { colors, fonts, radius, shadow, space, statusColors, type } from '../../theme';

const CONFIRM_MS = 3000; // how long "Tap again…" waits before calming down

export default function PlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const sheet = useRef<SheetHandle>(null);
  const { userId } = useSession();
  const { plans, now, checked, cancel, toast } = usePlans();
  const { hostName, guestsOf } = usePlanPeople();
  const answerPlan = useAnswerPlan();

  const live = plans?.find((p) => p.id === id) ?? null;
  // Keep drawing the last version while the sheet slides away, so it doesn't go blank.
  const [last, setLast] = useState(live);
  if (live && live !== last) setLast(live);
  const plan = live ?? last;

  // Leave once the sheet has slid away. Nothing to go back to (a browser refresh)? Home.
  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  // Android back button: slide the sheet away instead of vanishing.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      sheet.current?.close();
      return true;
    });
    return () => sub.remove();
  }, []);

  // Not there, and the database has answered (or can't): close and say why.
  const saidBye = useRef(false); // true once the sheet is closing for another reason
  const missing = live === null && checked !== 'no';
  const showToast = toast.show;
  useEffect(() => {
    if (!missing || saidBye.current) return;
    saidBye.current = true;
    showToast(planProblemLine(checked === 'failed' ? 'offline' : 'gone'));
    sheet.current?.close();
  }, [missing, checked, showToast]);

  const cancelIt = async (): Promise<PlanProblem | null> => {
    saidBye.current = true; // its disappearing is my doing: no "That plan's gone."
    const problem = await cancel(id);
    const { Success, Error } = Haptics.NotificationFeedbackType;
    Haptics.notificationAsync(problem ? Error : Success).catch(() => {});
    toast.show(problem ? planProblemLine(problem) : planCopy.cancelled);
    if (problem && problem !== 'gone') saidBye.current = false;
    else sheet.current?.close();
    return problem;
  };

  return (
    <SheetDialog label={plan?.title ?? planCopy.section} sheet={sheet}>
      <Sheet ref={sheet} onClosed={leave}>
        {plan && userId ? (
          <>
            <View style={styles.heading}>
              <Text style={type.title} accessibilityRole="header">
                {plan.title.toLowerCase()}.
              </Text>
              <Text style={styles.when}>{sheetLine(plan, userId, hostName(plan), now)}</Text>
            </View>

            <SheetScrollView style={styles.scroll} contentContainerStyle={styles.scrollInside} showsVerticalScrollIndicator={false}>
              <View style={styles.card}>
                {guestsOf(plan).map((g) => (
                  <View key={g.id} style={styles.row} accessible>
                    <PlanFace person={g} answer={g.answer} size={42} />
                    <Text style={styles.name} numberOfLines={1}>
                      {g.id === userId ? planCopy.you : g.name}
                    </Text>
                    <Text style={[styles.answer, g.answer === 'in' && styles.answerIn]}>{answerWords(g.answer)}</Text>
                  </View>
                ))}
              </View>
            </SheetScrollView>

            <View style={[styles.actions, { paddingBottom: insets.bottom + space.xl }]}>
              {plan.hostId === userId ? (
                <View style={styles.hostRow}>
                  <View style={styles.half}>
                    <CancelButton onConfirm={cancelIt} />
                  </View>
                  <View style={styles.half}>
                    <PressableScale
                      onPress={() => {
                        saidBye.current = true;
                        sheet.current?.close(() => router.push({ pathname: '/plan/new', params: { edit: plan.id } }));
                      }}
                      style={[styles.cancel, styles.change]}
                      accessibilityRole="button"
                      accessibilityLabel={planCopy.change}
                    >
                      <Text style={type.button}>{planCopy.change}</Text>
                    </PressableScale>
                  </View>
                </View>
              ) : (
                <AnswerButtons
                  answer={plan.people.find((p) => p.userId === userId)?.answer ?? null}
                  title={plan.title}
                  onAnswer={(next) => {
                    if (saidBye.current) return; // already closing (a double tap)
                    saidBye.current = true;
                    void answerPlan(plan, next);
                    sheet.current?.close();
                  }}
                />
              )}
            </View>
          </>
        ) : (
          <View style={styles.waiting} />
        )}
      </Sheet>
    </SheetDialog>
  );
}

// Tap twice, because everyone's plan goes with it. The second tap has 3 seconds.
function CancelButton({ onConfirm }: { onConfirm: () => Promise<PlanProblem | null> }) {
  const [phase, setPhase] = useState<'calm' | 'confirming' | 'busy'>('calm');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const press = async () => {
    if (phase === 'busy') return;
    clearTimeout(timer.current);
    if (phase === 'calm') {
      setPhase('confirming');
      timer.current = setTimeout(() => setPhase('calm'), CONFIRM_MS);
      return;
    }
    setPhase('busy');
    if (await onConfirm()) setPhase('calm'); // it didn't work: ready for another go
  };

  const label = { calm: planCopy.cancel, confirming: planCopy.cancelConfirm, busy: planCopy.cancelling }[phase];
  const warn = phase !== 'calm';
  return (
    <PressableScale onPress={press} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy: phase === 'busy' }}>
      <Animated.View
        style={[
          styles.cancel,
          { backgroundColor: warn ? statusColors.hang.tagBg : QUIET_BUTTON, transitionProperty: 'backgroundColor', transitionDuration: 200 },
        ]}
      >
        <SwapText style={[styles.cancelText, warn && styles.cancelWarn]}>{label}</SwapText>
      </Animated.View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  heading: {
    gap: space.xs,
    marginTop: space.md,
    paddingHorizontal: 20,
  },
  when: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    lineHeight: 21,
    color: colors.textMuted,
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  // Room for the card's shadow, which the scroll area would cut off.
  scrollInside: {
    paddingHorizontal: 20,
    paddingVertical: space.lg,
  },
  card: {
    paddingVertical: space.xs + 2,
    paddingHorizontal: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 62,
  },
  name: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.text,
  },
  answer: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
  },
  answerIn: {
    color: statusColors.home.tagText,
  },
  actions: {
    paddingHorizontal: 20,
  },
  cancel: {
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  hostRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  half: {
    flex: 1,
  },
  change: {
    backgroundColor: colors.primary,
  },
  cancelText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  cancelWarn: {
    color: statusColors.hang.tagText,
  },
  waiting: {
    height: 260, // opened straight from a link, before anything has loaded
  },
});
