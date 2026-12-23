// Making a plan. One sheet, two steps:
//   1. what's the plan?  name + who's coming           (WhatStep)
//   2. when's good?      a day, a column per person    (WhenStep)
//
//   /plan/new               from the + menu
//   /plan/new?person=<id>   "Invite to a plan" on a roommate's page: they're picked already
//   /plan/new?edit=<id>     "Change it" on my own plan: everything filled in
//
// What you typed and picked lives here, not in the steps, so going back keeps everything.
// Nothing shows on Home until the server has saved it: other people are being asked. If that
// fails, the sheet stays open and says why.
//
// The sheet grows and shrinks between the steps: they sit in a box whose height glides, and
// swap with a quick fade.

import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { BackHandler, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { SheetDialog } from '../../components/calendar/SheetDialog';
import type { Column, PlanTime } from '../../components/plans/DayCalendar';
import { usePeopleCalendars } from '../../components/plans/usePeopleCalendars';
import { WhatStep } from '../../components/plans/WhatStep';
import type { Roommate } from '../../components/plans/WhatStep';
import { WhenStep } from '../../components/plans/WhenStep';
import { Sheet, SheetScrollView } from '../../components/Sheet';
import type { SheetHandle } from '../../components/Sheet';
import * as Haptics from '../../lib/haptics';
import { addLabel, addedToast, askLabel, newPlanCopy as copy, planCopy, planProblemLine, whenHint } from '../../lib/planCopy';
import { DEFAULT_LENGTH, busySlots, defaultStart, endOf, hasRoom, hourOf, moveTime } from '../../lib/plans/pick';
import type { Plan, PlanProblem } from '../../lib/plans/types';
import { useMyStatus } from '../../state/MyStatus';
import { usePlans } from '../../state/Plans';
import { useSession } from '../../state/Session';
import { useSuite } from '../../state/Suite';
import { motion, space } from '../../theme';

const GRABBER = 15; // the sheet's own bar, above the steps
const LATE_MS = 4 * 60_000; // a start this long ago is over (the database allows 5 minutes)
const fadeIn = FadeIn.duration(motion.normal);
const fadeOut = FadeOut.duration(motion.fast);

export default function NewPlanScreen() {
  const { person, edit } = useLocalSearchParams<{ person?: string; edit?: string }>();
  const router = useRouter();
  const sheet = useRef<SheetHandle>(null);
  const { userId } = useSession();
  const { members, membersFailed } = useSuite();
  const { plans, checked, toast } = usePlans();

  // The plan being changed, as it was when it loaded: what I'm typing shouldn't move under me.
  const live = (edit && plans?.find((p) => p.id === edit && p.hostId === userId)) || null;
  const [editing, setEditing] = useState<Plan | null>(live);
  if (live && !editing) setEditing(live);

  // Leave once the sheet has slid away. Nothing to go back to (a browser refresh)? Home.
  const goHome = useRef(false);
  const leave = () => {
    if (goHome.current) router.dismissTo('/');
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  // Can't start: the plan isn't mine (or isn't there), or there's no list of roommates.
  const noPlan = !!edit && !editing && checked !== 'no';
  const stuck: PlanProblem | null = noPlan ? (checked === 'failed' ? 'offline' : 'gone') : members === null && membersFailed ? 'offline' : null;
  const showToast = toast.show;
  useEffect(() => {
    if (!stuck) return;
    showToast(planProblemLine(stuck));
    sheet.current?.close();
  }, [stuck, showToast]);

  return (
    <SheetDialog label={copy.whatTitle} sheet={sheet}>
      <Sheet ref={sheet} onClosed={leave}>
        {userId && members && (!edit || editing) ? (
          <PlanForm
            me={userId}
            roommates={members.filter((m) => m.id !== userId)}
            person={person}
            editing={editing}
            sheet={sheet}
            onDone={() => {
              goHome.current = true;
              sheet.current?.close();
            }}
          />
        ) : (
          <View style={styles.loading} />
        )}
      </Sheet>
    </SheetDialog>
  );
}

type FormProps = {
  me: string;
  roommates: Roommate[];
  person?: string;
  editing: Plan | null;
  sheet: RefObject<SheetHandle | null>;
  onDone: () => void; // saved: close, and land on Home
};

function PlanForm({ me, roommates, person, editing, sheet, onDone }: FormProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { me: myFace } = useMyStatus();
  const { plans, busy, now, create, update, toast } = usePlans();

  const [step, setStep] = useState<'what' | 'when'>('what');
  const [title, setTitle] = useState(editing?.title ?? '');
  const [chosen, setChosen] = useState<string[]>(() =>
    editing ? editing.people.map((p) => p.userId).filter((id) => id !== me) : person ? [person] : [],
  );
  const [picked, setPicked] = useState<PlanTime>(() =>
    editing
      ? { start: editing.start, length: Math.round((+editing.end - +editing.start) / 60_000) }
      : moveTime(defaultStart(now), hourOf(defaultStart(now)), DEFAULT_LENGTH, now),
  );

  // Only people who are (still) in the suite, in the order of the roommate list.
  const guests = roommates.filter((r) => chosen.includes(r.id));

  // Left open for a while, and the time I picked has gone? It moves along with the clock. (The time
  // a plan already has may stay: I might only be changing its name while it's on.)
  let time = picked;
  const untouched = editing !== null && +picked.start === +editing.start;
  if (!untouched && +picked.start < +now - LATE_MS) {
    const next = hasRoom(picked.start, now) ? picked.start : defaultStart(now);
    time = moveTime(next, hourOf(next), picked.length, now);
  }
  const end = endOf(time.start, time.length);
  const moved = editing !== null && (+time.start !== +editing.start || +end !== +editing.end);

  // ─── Everyone's day ───
  const { rowsOf, retry } = usePeopleCalendars([me, ...guests.map((g) => g.id)]);
  const columns: Column[] = [{ ...myFace, id: me }, ...guests].map((face) => {
    const rows = rowsOf(face.id);
    const list = rows && rows !== 'failed' ? rows : [];
    return {
      userId: face.id,
      name: face.name,
      me: face.id === me,
      face,
      loading: rows === undefined,
      calendar: rows === 'failed' ? 'failed' : list.some((r) => !r.removed) ? 'shared' : 'none',
      slots: busySlots(face.id, list, plans ?? [], busy, time.start, editing?.id),
    };
  });

  // ─── Saving ───
  const [saving, setSaving] = useState<'ask' | 'add' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const inFlight = useRef(false); // a second tap can land before the button has greyed out
  const gone = useRef(false); // I swiped the sheet away while it was saving
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  const save = async (what: 'ask' | 'add', run: () => Promise<PlanProblem | null>, done: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(what);
    setProblem(null);
    const reason = await run();
    const { Success, Error } = Haptics.NotificationFeedbackType;
    Haptics.notificationAsync(reason ? Error : Success).catch(() => {});
    if (!reason) {
      toast.show(done);
      if (!gone.current) onDone();
      return; // still "saving", so nothing can be tapped while it slides away
    }
    inFlight.current = false;
    setSaving(null);
    // The plan I was changing isn't there any more: nothing left to do here.
    const over = what === 'ask' && (reason === 'gone' || reason === 'over');
    if (over || gone.current) toast.show(planProblemLine(reason));
    else setProblem(planProblemLine(reason));
    if (over) sheet.current?.close();
  };

  const send = () => {
    const draft = { title: title.trim(), start: time.start, end, people: guests.map((g) => g.id) };
    void save('ask', () => (editing ? update(editing.id, draft) : create(draft)), editing ? copy.changed : copy.asked);
  };

  // "or add Jordan to Movie night": my soonest plan they aren't in.
  const newcomer = editing ? undefined : roommates.find((r) => r.id === person);
  const theirs = newcomer && plans?.find((p) => p.hostId === me && !p.people.some((x) => x.userId === newcomer.id));
  const add =
    newcomer && theirs
      ? {
          label: addLabel(newcomer.name, theirs, now),
          onPress: () => {
            const people = [...theirs.people.map((p) => p.userId).filter((id) => id !== me), newcomer.id];
            const draft = { title: theirs.title, start: theirs.start, end: theirs.end, people };
            void save('add', () => update(theirs.id, draft), addedToast(newcomer.name, theirs));
          },
        }
      : null;

  // ─── Between the steps ───
  const [cameBack, setCameBack] = useState(false); // step 1 fades in then, not when the sheet first opens
  const go = (to: 'what' | 'when') => {
    if (to === 'when') setCameBack(true);
    setProblem(null);
    if (to === 'when') retry(); // anyone whose calendar didn't load gets another go
    setStep(to);
  };

  // Android's back button: from step 2 to step 1, from step 1 away.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step === 'when') setStep('what');
      else sheet.current?.close();
      return true;
    });
    return () => sub.remove();
  }, [step, sheet]);

  // Step 2 is as tall as a sheet can be. Step 1 is as tall as what's in it.
  const { height: windowHeight } = useWindowDimensions();
  const tall = windowHeight - insets.top - space.md - GRABBER;
  const [whatHeight, setWhatHeight] = useState(0);
  const wanted = step === 'when' ? tall : Math.min(whatHeight, tall);
  const height = useSharedValue(0);
  const measured = useRef(false);
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    if (wanted === 0) return;
    const glide = measured.current && !reduceMotion;
    measured.current = true;
    height.set(glide ? withTiming(wanted, { duration: motion.slow, easing: Easing.out(Easing.cubic) }) : wanted);
  }, [wanted, height, reduceMotion]);
  const boxStyle = useAnimatedStyle(() => ({ height: height.value }));

  // The phone keyboard covers the bottom of the screen without moving anything, so this pushes
  // the sheet's inside up above it (like EventSheet).
  const keyboard = useAnimatedKeyboard();
  const keyboardSpace = useAnimatedStyle(() => ({ height: keyboard.height.value }));

  const bottom = insets.bottom + space.xl;
  return (
    <>
      <Animated.View style={[styles.box, boxStyle]}>
        {step === 'what' ? (
          <Animated.View key="what" entering={cameBack ? fadeIn : undefined} exiting={fadeOut} style={StyleSheet.absoluteFill}>
            <SheetScrollView
              style={styles.fill}
              contentContainerStyle={[styles.what, { paddingBottom: bottom }]}
              onContentSizeChange={(_w, h) => setWhatHeight(h)}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <WhatStep
                title={title}
                onTitle={(next) => {
                  setTitle(next);
                  setProblem(null);
                }}
                roommates={roommates}
                picked={guests.map((g) => g.id)}
                onToggle={(id) => {
                  setChosen((all) => (all.includes(id) ? all.filter((x) => x !== id) : [...all, id]));
                  setProblem(null);
                }}
                onNext={() => go('when')}
                onInvite={() => sheet.current?.close(() => router.push('/invite'))}
                add={add}
                busy={saving === 'add'}
                problem={problem}
              />
            </SheetScrollView>
          </Animated.View>
        ) : (
          <Animated.View key="when" entering={fadeIn} exiting={fadeOut} style={[styles.when, { height: tall, paddingBottom: bottom }]}>
            <WhenStep
              columns={columns}
              title={title.trim() || planCopy.section}
              hint={whenHint(title.trim(), moved)}
              start={time.start}
              length={time.length}
              now={now}
              onChange={(next) => {
                setPicked(next);
                setProblem(null);
              }}
              onBack={() => go('what')}
              button={saving ? (editing ? copy.saving : copy.asking) : editing ? copy.save : askLabel(guests.map((g) => g.name))}
              busy={saving !== null}
              problem={problem}
              onSend={send}
            />
          </Animated.View>
        )}
      </Animated.View>
      <Animated.View style={keyboardSpace} />
    </>
  );
}

const styles = StyleSheet.create({
  loading: {
    height: 420,
  },
  fill: {
    flex: 1,
  },
  box: {
    flexShrink: 1,
    overflow: 'hidden',
  },
  what: {
    paddingTop: space.md + 2,
    paddingHorizontal: 20,
  },
  when: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: space.md + 2,
    paddingHorizontal: 20,
  },
});
