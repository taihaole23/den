// When den. plans take up someone's time, for their Tomorrow list and week
// (src/lib/calendar/schedule.ts) and for the "when's good?" calendar (pick.ts). Pure, tested by
// scripts/test-calendar-schedule.mts.
//
//   planSlots(userId, plans, busy)
//     plans: the ones I'm in, so their name can be shown
//     busy:  suitemates' plans I'm not invited to. No name: all I may know is "Busy".
//
// Only plans that person said yes to. Not answered yet, or can't make it: they're not taken.

import type { BusySlot, Plan } from './types.ts';

export type PlanSlot = { id: string; title: string | null; start: Date; end: Date }; // null = just "Busy"

export function planSlots(userId: string, plans: Plan[], busy: BusySlot[]): PlanSlot[] {
  const known = plans
    .filter((p) => p.people.some((x) => x.userId === userId && x.answer === 'in'))
    .map(({ id, title, start, end }) => ({ id, title, start, end }));
  // The database gives these no id on purpose, so they get a made-up one.
  const hidden = busy
    .filter((b) => b.userId === userId)
    .map(({ start, end }, i) => ({ id: `busy-${i}`, title: null, start, end }));
  return [...known, ...hidden];
}
