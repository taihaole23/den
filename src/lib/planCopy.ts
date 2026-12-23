// The words plans use: tickets on Home, the plan sheet, and the little toasts.

import { ampm, clock, dayWord, inLine, stubState } from './plans/time';
import type { Answer, Plan, PlanProblem } from './plans/types';

export const planCopy = {
  section: 'Plans',
  yes: "I'm in",
  no: "Can't make it",
  someone: 'Someone', // a guest whose profile hasn't loaded
  you: 'You',
  cancel: 'Cancel plan',
  cancelConfirm: 'Tap again to cancel it',
  cancelling: 'Cancelling…',
  cancelled: 'Plan cancelled.',
  gone: "That plan's gone.",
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
