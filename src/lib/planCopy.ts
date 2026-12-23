// The words plans use: tickets on Home, the plan sheet, making a plan, and the little toasts.

import { endOf } from './plans/pick';
import { ampm, clock, dayWord, inLine, stubState } from './plans/time';
import type { Answer, Plan, PlanProblem } from './plans/types';

export const planCopy = {
  section: 'Plans',
  yes: "I'm in",
  no: "Can't make it",
  someone: 'Someone', // a guest whose profile hasn't loaded
  you: 'You',
  cancel: 'Cancel plan',
  cancelConfirm: 'Tap again',
  cancelling: 'Cancelling…',
  cancelled: 'Plan cancelled. Everyone gets told',
  gone: "That plan's gone.",
  change: 'Change it',
};

// Making or changing a plan (src/app/plan/new.tsx).
export const planIdeas = ['Dinner', 'Movie night', 'Game night', 'Study session', 'Grocery run'];

export const newPlanCopy = {
  whatTitle: "what's the plan?",
  name: 'Plan name',
  namePlaceholder: 'Name it',
  who: "who's coming?",
  alone: 'Just you so far.',
  aloneLine: 'Plans are better with roommates. Bring one in first.',
  invite: 'Invite a roommate',
  whenTitle: "when's good?",
  back: 'Back',
  checking: 'Checking calendars…',
  asking: 'Asking…',
  save: 'Save changes',
  saving: 'Saving…',
  asked: 'Asked. Now we wait',
  changed: 'Plan updated.',
};

export const nextLabel = (named: boolean, someone: boolean) =>
  !named ? 'Name it first' : !someone ? 'Pick someone' : 'Pick a time';

// "Ask Jordan" · "Ask Jordan and Sam" · "Ask 3 roommates"
export const askLabel = (names: string[]) => `Ask ${names.length > 2 ? `${names.length} roommates` : names.join(' and ')}`;

// Moving a plan clears everyone's answer, so the host hears about it before saving.
export const whenHint = (title: string, moved: boolean) =>
  moved ? "New time, so everyone's asked again" : `Tap an open spot for ${title}`;

// "or add Jordan to Movie night, Fri 8:00"
export const addLabel = (name: string, plan: Plan, now: Date) =>
  `or add ${name} to ${plan.title}, ${dayWord(plan.start, now)} ${clock(plan.start)}`;
export const addedToast = (name: string, plan: Plan) => `${name}'s been asked to ${plan.title}`;

export const moreClashes = (n: number) => `And ${n} more.`;

// "7:00 – 9:00 pm"
export const spanLine = (start: Date, length: number) => {
  const end = endOf(start, length);
  return `${clock(start)} – ${clock(end)} ${ampm(end)}`;
};

// The black block, for screen readers.
export const blockCopy = {
  label: (title: string) => `${title}, plan time`,
  hint: 'Drag to move it, or pull its bottom edge for length',
  actions: [
    { name: 'earlier', label: 'Earlier' },
    { name: 'later', label: 'Later' },
    { name: 'longer', label: 'Longer' },
    { name: 'shorter', label: 'Shorter' },
  ],
};

export const answerWords = (answer: Answer) =>
  answer === 'in' ? 'in' : answer === 'no' ? "can't make it" : 'no answer yet';

// Under the plan's name on its ticket.
export function ticketLine(plan: Plan, me: string, host: string): string {
  if (plan.hostId === me) return inLine(plan, me);
  const state = stubState(plan, me);
  if (state === 'ask') return `${host}'s asking`;
  return `${host}'s plan · you're ${state === 'in' ? 'in' : 'out'}`;
}

// "tonight at 7:00 pm"
export const whenLine = (plan: Plan, now: Date) => `${dayWord(plan.start, now)} at ${clock(plan.start)} ${ampm(plan.start)}`;

// "tonight at 7:00 pm · Eric's plan"
export const sheetLine = (plan: Plan, me: string, host: string, now: Date) =>
  `${whenLine(plan, now)} · ${plan.hostId === me ? 'your plan' : `${host}'s plan`}`;

export const answeredToast = (answer: 'in' | 'no', host: string) =>
  answer === 'in' ? `You're in. ${host} will know` : `No worries. ${host} will know`;

export function planProblemLine(reason: PlanProblem): string {
  switch (reason) {
    case 'offline':
      return "Couldn't reach den. Try again.";
    case 'signedOut':
      return "You're signed out. Sign in and try again.";
    case 'moved':
      return 'The time just changed. Take another look.';
    case 'over':
      return "That one's already over.";
    case 'gone':
      return planCopy.gone;
    case 'tooMany':
      return "That's a lot of plans. Finish one first.";
    case 'unknown':
      return "That didn't save. Try again.";
  }
}
