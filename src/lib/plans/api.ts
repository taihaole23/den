// Plans, in the database (supabase/migrations/0029_plans.sql).
//
//   fetchPlans()             → the plans I'm in, and when suitemates are busy with other ones
//   createPlan(draft)        → makes it and asks everyone
//   updatePlan(id, draft)    → host only; a new time asks everyone again
//   answerPlan(plan, answer) → 'in' or 'no'
//   cancelPlan(id)           → host only
//   readCachedPlans / writeCachedPlans → the copy kept on this device, so tickets draw instantly
//
// The app can only read the plan tables. Every change goes through a database function, which
// checks who's asking. No "which suite" or "am I invited" filter here either: the database's
// security rules only ever show me plans I'm in.
//
// Like list.ts, everything returns a plain result, never a raw error.

import type { PostgrestError } from '@supabase/supabase-js';

import { readCache, writeCache } from '../deviceCache';
import { phoneTimeZone } from '../notificationPrefs';
import { supabase } from '../supabase';
import type { Answer, BusySlot, Plan, PlanDraft, PlanProblem } from './types';

type Failed = { ok: false; reason: PlanProblem };
export type PlansFound = { plans: Plan[]; busy: BusySlot[] };
export type PlansFetchResult = ({ ok: true } & PlansFound) | Failed;
export type PlanSaveResult = { ok: true } | Failed;
export type PlanCreateResult = { ok: true; id: string } | Failed;

// ─── Talking to the database ─────────────────────────────────────────────────

async function signedIn(): Promise<boolean> {
  const { data } = await supabase.auth.getSession(); // read from the device, no network
  return !!data.session;
}

// The database's `raise exception 'plan_moved'` arrives as code P0001 with the word as the message.
// "Not invited" and "not your plan" are also its answer for a plan that doesn't exist any more.
const PROBLEMS: Record<string, PlanProblem> = {
  plan_moved: 'moved',
  plan_over: 'over',
  not_invited: 'gone',
  not_your_plan: 'gone',
  too_many_plans: 'tooMany',
};

// supabase-js reports "couldn't reach the server at all" as status 0.
function failed(error: PostgrestError, status: number, what: string): Failed {
  if (status === 0) return { ok: false, reason: 'offline' };
  const known = error.code === 'P0001' ? PROBLEMS[error.message] : undefined;
  if (known) return { ok: false, reason: known };
  if (__DEV__) console.warn(`[den] ${what} failed:`, error.code, error.message);
  return { ok: false, reason: 'unknown' };
}

const signedOut: Failed = { ok: false, reason: 'signedOut' };

type PlanRow = {
  id: string;
  host_id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  plan_people: { user_id: string; answer: Answer }[];
};
type BusyRow = { user_id: string; starts_at: string; ends_at: string };

export async function fetchPlans(): Promise<PlansFetchResult> {
  if (!(await signedIn())) return signedOut;

  const [mine, others] = await Promise.all([
    supabase
      .from('plans')
      .select('id, host_id, title, starts_at, ends_at, plan_people(user_id, answer)')
      .gt('ends_at', new Date().toISOString()), // finished ones stay saved for a week, but nothing shows them
    supabase.rpc('suite_plan_busy'),
  ]);
  if (mine.error) return failed(mine.error, mine.status, 'fetchPlans');
  // Not "nobody's busy": that would show people as free when we just don't know.
  if (others.error) return failed(others.error, others.status, 'suite_plan_busy');

  return {
    ok: true,
    plans: (mine.data as PlanRow[]).map((row) => ({
      id: row.id,
      hostId: row.host_id,
      title: row.title,
      start: new Date(row.starts_at),
      end: new Date(row.ends_at),
      people: row.plan_people.map((p) => ({ userId: p.user_id, answer: p.answer })),
    })),
    busy: ((others.data ?? []) as BusyRow[]).map((row) => ({
      userId: row.user_id,
      start: new Date(row.starts_at),
      end: new Date(row.ends_at),
    })),
  };
}

const draftArgs = (draft: PlanDraft) => ({
  new_title: draft.title,
  new_starts: draft.start.toISOString(),
  new_ends: draft.end.toISOString(),
  zone: phoneTimeZone(),
  people: draft.people,
});

export async function createPlan(draft: PlanDraft): Promise<PlanCreateResult> {
  if (!(await signedIn())) return signedOut;
  const { data, error, status } = await supabase.rpc('create_plan', draftArgs(draft));
  return error ? failed(error, status, 'createPlan') : { ok: true, id: data as string };
}

async function save(what: string, args: Record<string, unknown>): Promise<PlanSaveResult> {
  if (!(await signedIn())) return signedOut;
  const { error, status } = await supabase.rpc(what, args);
  return error ? failed(error, status, what) : { ok: true };
}

export const updatePlan = (id: string, draft: PlanDraft) => save('update_plan', { plan: id, ...draftArgs(draft) });

// `plan` is the one on my screen: the database compares its time with the real one, so I can't
// say "I'm in" to a time I never saw.
export const answerPlan = (plan: Plan, answer: 'in' | 'no') =>
  save('answer_plan', {
    plan: plan.id,
    new_answer: answer,
    seen_starts: plan.start.toISOString(),
    seen_ends: plan.end.toISOString(),
  });

export const cancelPlan = (id: string) => save('cancel_plan', { plan: id });

// ─── The device copy ─────────────────────────────────────────────────────────
// Remembers which suite it was for, so a copy from an old suite is ignored. Saved as text, so
// the times have to be turned back into Dates when it's read.
type Texted<T> = Omit<T, 'start' | 'end'> & { start: string; end: string };
type CachedPlans = { suiteId: string; plans: Texted<Plan>[]; busy: Texted<BusySlot>[] };
const CACHE_KEY = 'den.plans';

const toText = <T extends { start: Date; end: Date }>(x: T): Texted<T> => ({
  ...x,
  start: x.start.toISOString(),
  end: x.end.toISOString(),
});
const withDates = <T extends { start: string; end: string }>(x: T) => ({
  ...x,
  start: new Date(x.start),
  end: new Date(x.end),
});

export async function readCachedPlans(userId: string, suiteId: string): Promise<PlansFound | null> {
  const cached = await readCache<CachedPlans>(CACHE_KEY, userId);
  if (cached?.suiteId !== suiteId) return null;
  return { plans: cached.plans.map(withDates), busy: cached.busy.map(withDates) };
}

export const writeCachedPlans = (userId: string, suiteId: string, { plans, busy }: PlansFound) =>
  writeCache<CachedPlans>(CACHE_KEY, userId, { suiteId, plans: plans.map(toText), busy: busy.map(toText) });
