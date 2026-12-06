// The words the shared list says when a save doesn't go through.
// Short and calm: the screen has already put things back the way they were.
// Worded so plural names read right too: "Trash bags's off" / "Trash bags stays" would be
// wrong, so the item's name never comes right before "is" or "'s".

import type { ListProblem } from './list';

export type ListAction = 'add' | 'check' | 'uncheck' | 'delete' | 'undo';

export function listSaveFailedLine(action: ListAction, name: string, reason: ListProblem): string {
  if (reason === 'gone') return `someone already took ${name} off the list.`;
  if (reason === 'full') return "the list's full! clear out some Got it items first.";
  const start = reason === 'offline' ? "couldn't reach den." : "that didn't save.";
  switch (action) {
    case 'add':
      return `${start} ${name} didn't make the list.`;
    case 'check':
      return `${start} ${name} didn't get ticked off.`;
    case 'uncheck':
      return `${start} couldn't un-tick ${name}.`;
    case 'delete':
      return `${start} couldn't take ${name} off.`;
    case 'undo':
      return `${start} couldn't bring ${name} back.`;
  }
}

export const listCopy = {
  deleted: (name: string) => `took ${name} off the list.`,
  undo: 'Undo',
  someone: 'Someone', // "added by" for someone who's left the suite
  offlineTitle: "can't reach den. right now.",
  offlineLine: 'Your list shows up once you’re back online.',
};
