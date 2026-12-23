// Shared app state for plans (real, from Supabase: src/lib/plans/api.ts).
//
//   const { plans, answer } = usePlans();
//
// Only plans I'm in, and only ones that haven't ended: `now` ticks every minute, so a finished
// plan drops off by itself. `busy` is when suitemates are taken by plans I'm not invited to.
//
// Loading: each time the person or suite changes, the device copy first (instant), then the
// database. Everything is tagged with who and which suite, so a copy from another account or an
// old suite is never shown.
//
// Live updates (src/state/LiveUpdates.tsx): the database only says "some plan here changed", so
// refreshPlans() fetches them again.
//
// Answering is "optimistic": my answer is laid OVER the plans from the database (`mine`), so it
// shows straight away and a fetch landing in the middle can't knock it off. When the save works
// it becomes part of the plan; when it fails it's simply lifted off again.
// Making, changing and cancelling a plan wait for the server instead: other people get asked.

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { useToast } from '../components/Toast';
import {
  answerPlan,
  cancelPlan,
  createPlan,
  fetchPlans,
  readCachedPlans,
  updatePlan,
  writeCachedPlans,
} from '../lib/plans/api';
import type { PlansFound, PlanSaveResult } from '../lib/plans/api';
import { upcoming } from '../lib/plans/time';
import type { BusySlot, Plan, PlanDraft, PlanProblem } from '../lib/plans/types';
import { useNow } from '../lib/useNow';
import { useSession } from './Session';
import { useSuite } from './Suite';

type PlansState = {
  plans: Plan[] | null; // null = nothing to show yet (no device copy, no answer from the database)
  busy: BusySlot[];
  now: Date; // the minute the list above is true for
  // Has the database answered yet? Until it has, a plan that isn't here may just not have loaded.
  checked: 'no' | 'ok' | 'failed';
  refreshPlans: () => Promise<boolean>; // true = the database answered, so what's showing is current
  // Each gives back what went wrong, or null if it worked.
  answer: (id: string, answer: 'in' | 'no') => Promise<PlanProblem | null>;
  create: (draft: PlanDraft) => Promise<PlanProblem | null>;
  update: (id: string, draft: PlanDraft) => Promise<PlanProblem | null>;
  cancel: (id: string) => Promise<PlanProblem | null>;
  // One toast for plans. It's drawn above every screen (PlansToast in _layout.tsx), so it's still
  // there after the sheet it came from has closed.
  toast: ReturnType<typeof useToast>;
};

type Who = { userId: string | null; suiteId: string | null };
type Found = PlansFound & { userId: string; suiteId: string };
type Checked = { userId: string; suiteId: string; ok: boolean };

const NO_PLANS: PlansFound = { plans: [], busy: [] };
const NOBODY_BUSY: BusySlot[] = [];

const withAnswer = (plan: Plan, me: string, answer: 'in' | 'no'): Plan => ({
  ...plan,
  people: plan.people.map((p) => (p.userId === me ? { ...p, answer } : p)),
});

const PlansContext = createContext<PlansState | null>(null);

export function PlansProvider({ children }: { children: ReactNode }) {
  const { userId } = useSession();
  const suiteId = useSuite().savedSuite?.id ?? null;
  const now = useNow();
  const toast = useToast();

  const [found, setFound] = useState<Found | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  // My answers still being saved, by plan. `n` tells a newer answer from an older one.
  const [mine, setMine] = useState<Record<string, { answer: 'in' | 'no'; n: number }>>({});

  const isMine = (x: { userId: string; suiteId: string } | null) => x?.userId === userId && x?.suiteId === suiteId;
  const saved = isMine(found) ? found : null;
  const plans =
    saved && userId
      ? upcoming(saved.plans, now).map((p) => (mine[p.id] ? withAnswer(p, userId, mine[p.id].answer) : p))
      : null;

  // The latest values, for code that runs later (after a save or a fetch).
  const whoRef = useRef<Who>({ userId, suiteId });
  const plansRef = useRef(plans);
  useEffect(() => {
    whoRef.current = { userId, suiteId };
    plansRef.current = plans;
  });

  // Save the device copy whenever something changes.
  useEffect(() => {
    if (found) writeCachedPlans(found.userId, found.suiteId, found);
  }, [found]);

  // ─── Loading ───
  const asked = useRef(0); // fetches started
  const shown = useRef(0); // the newest fetch whose answer is on screen
  const edits = useRef(0); // changes I've made that worked

  // Several fetches can be going at once (two live updates in a row). Older answers never replace
  // newer ones, and an answer from before my own change is thrown away and asked for again.
  const refreshPlans = useCallback(async (): Promise<boolean> => {
    const { userId: u, suiteId: s } = whoRef.current;
    if (!u || !s) return false;
    for (;;) {
      asked.current += 1;
      const n = asked.current;
      const editsBefore = edits.current;
      const result = await fetchPlans();

      const who = whoRef.current;
      if (who.userId !== u || who.suiteId !== s) return false; // someone else, or another suite, by now
      if (n < shown.current) return true; // a newer answer is already on screen
      if (edits.current !== editsBefore) continue;

      if (result.ok) {
        shown.current = n;
        setFound({ userId: u, suiteId: s, plans: result.plans, busy: result.busy });
        setChecked({ userId: u, suiteId: s, ok: true });
      } else {
        // Failed? Whatever's on screen stays. The next reconnect asks again.
        setChecked((prev) => (prev?.userId === u && prev.suiteId === s && prev.ok ? prev : { userId: u, suiteId: s, ok: false }));
      }
      return result.ok;
    }
  }, []);

  useEffect(() => {
    if (!userId || !suiteId) return;
    let current = true;
    readCachedPlans(userId, suiteId).then((cached) => {
      if (!current) return;
      // Only if nothing newer got here first (live updates may have fetched already).
      if (cached) setFound((prev) => (prev?.userId === userId && prev.suiteId === suiteId ? prev : { userId, suiteId, ...cached }));
      refreshPlans();
    });
    return () => {
      current = false;
    };
  }, [userId, suiteId, refreshPlans]);

  // Change the saved plans, as long as it's still the same person and suite.
  const change = (who: Who, update: (plans: Plan[]) => Plan[]) => {
    const { userId: u, suiteId: s } = who;
    if (!u || !s) return;
    setFound((prev) => {
      const base = prev?.userId === u && prev.suiteId === s ? prev : { userId: u, suiteId: s, ...NO_PLANS };
      return { ...base, plans: update(base.plans) };
    });
  };

  // ─── Answering ───
  const answers = useRef(0);
  const queues = useRef(new Map<string, Promise<unknown>>()); // each plan's answers, sent in order

  const answer = async (id: string, next: 'in' | 'no'): Promise<PlanProblem | null> => {
    const who = whoRef.current;
    const me = who.userId;
    const plan = plansRef.current?.find((p) => p.id === id); // as it is on my screen right now
    if (!plan || !me) return 'gone';

    answers.current += 1;
    const n = answers.current;
    setMine((all) => ({ ...all, [id]: { answer: next, n } }));

    const before = queues.current.get(id) ?? Promise.resolve();
    const run = before.then(() => answerPlan(plan, next));
    queues.current.set(id, run);
    const result = await run;
    if (queues.current.get(id) === run) queues.current.delete(id);

    if (result.ok) {
      edits.current += 1;
      change(who, (list) => list.map((p) => (p.id === id ? withAnswer(p, me, next) : p)));
    }
    // Lift my answer off (unless I've changed my mind since, and that one's still being saved).
    setMine((all) => {
      if (all[id]?.n !== n) return all;
      const { [id]: _done, ...rest } = all;
      return rest;
    });
    if (result.ok) return null;
    // Moved, over, gone: what's on my screen is out of date.
    if (result.reason === 'moved' || result.reason === 'over' || result.reason === 'gone') refreshPlans();
    return result.reason;
  };

  // ─── Host: make, change, cancel ───
  const settle = (result: PlanSaveResult): PlanProblem | null => {
    if (result.ok) edits.current += 1;
    if (result.ok || result.reason === 'gone' || result.reason === 'over') refreshPlans();
    return result.ok ? null : result.reason;
  };
  const create = async (draft: PlanDraft) => settle(await createPlan(draft));
  const update = async (id: string, draft: PlanDraft) => settle(await updatePlan(id, draft));
  const cancel = async (id: string) => {
    const who = whoRef.current;
    const result = await cancelPlan(id);
    if (result.ok) change(who, (list) => list.filter((p) => p.id !== id));
    return settle(result);
  };

  return (
    <PlansContext
      value={{
        plans,
        busy: saved?.busy ?? NOBODY_BUSY,
        now,
        checked: !checked || !isMine(checked) ? 'no' : checked.ok ? 'ok' : 'failed',
        refreshPlans,
        answer,
        create,
        update,
        cancel,
        toast,
      }}
    >
      {children}
    </PlansContext>
  );
}

export function usePlans() {
  const value = useContext(PlansContext);
  if (!value) throw new Error('usePlans must be used inside <PlansProvider>');
  return value;
}
