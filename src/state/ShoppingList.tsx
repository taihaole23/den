// Shared app state for the suite's shopping list.
//
// Works just like MyStatus.tsx: <ShoppingListProvider> sits at the top of the
// app, and any screen calls useShoppingList() to read or change the list.
// So Home, plans, etc. can add to the list later without opening the List tab.
//
// The list is ONE array. Need items and Got-it items live in it side by side,
// each with `done` saying which section it belongs in. Keeping one array (and
// one row per item on screen) is what lets an item glide from Need down to
// Got it instead of vanishing and reappearing.
//
// Later, with a backend, these functions are where we'll also tell the server.

import { createContext, useCallback, useContext, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { listItems as initialItems } from '../data/mock';
import type { ListItem } from '../data/mock';

// What deleteItem hands back, so the same item can be put back with Undo.
export type DeletedItem = { item: ListItem; index: number };

type ShoppingListState = {
  items: ListItem[];
  addItem: (name: string, addedBy?: string) => void;
  toggleItem: (id: string) => void;
  deleteItem: (id: string) => DeletedItem | null;
  restoreItem: (deleted: DeletedItem) => void;
  // "Open the List tab with the keyboard up" (used by Home's + menu).
  requestInputFocus: () => void;
  consumeInputFocus: () => boolean; // true once if a request was waiting, then clears it
};

const ShoppingListContext = createContext<ShoppingListState | null>(null);

let nextId = 0;
const makeId = () => `item-${Date.now()}-${nextId++}`;

export function ShoppingListProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ListItem[]>(initialItems);

  // New items go to the very top of Need.
  const addItem = useCallback((name: string, addedBy = 'me') => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setItems((prev) => [{ id: makeId(), name: trimmed, addedBy, done: false }, ...prev]);
  }, []);

  // Checking an item moves it to the top of Got it (the shortest trip down).
  // Unchecking moves it back to the top of Need.
  const toggleItem = useCallback((id: string) => {
    setItems((prev) => {
      const item = prev.find((i) => i.id === id);
      if (!item) return prev;
      const flipped = { ...item, done: !item.done };
      const rest = prev.filter((i) => i.id !== id);
      if (!flipped.done) return [flipped, ...rest];
      const firstDone = rest.findIndex((i) => i.done);
      const at = firstDone === -1 ? rest.length : firstDone;
      return [...rest.slice(0, at), flipped, ...rest.slice(at)];
    });
  }, []);

  // Returns what was removed (and where), so Undo can put it back.
  const deleteItem = (id: string): DeletedItem | null => {
    const index = items.findIndex((i) => i.id === id);
    if (index === -1) return null;
    setItems((prev) => prev.filter((i) => i.id !== id));
    return { item: items[index], index };
  };

  // Puts it back where it was (or as close as possible, if the list changed since).
  const restoreItem = useCallback(({ item, index }: DeletedItem) => {
    setItems((prev) => {
      if (prev.some((i) => i.id === item.id)) return prev; // already back
      const at = Math.min(index, prev.length);
      return [...prev.slice(0, at), item, ...prev.slice(at)];
    });
  }, []);

  // A ref, not state: nothing needs to re-draw when it changes.
  const focusRequested = useRef(false);
  const requestInputFocus = useCallback(() => {
    focusRequested.current = true;
  }, []);
  const consumeInputFocus = useCallback(() => {
    const was = focusRequested.current;
    focusRequested.current = false;
    return was;
  }, []);

  return (
    <ShoppingListContext
      value={{ items, addItem, toggleItem, deleteItem, restoreItem, requestInputFocus, consumeInputFocus }}
    >
      {children}
    </ShoppingListContext>
  );
}

export function useShoppingList() {
  const value = useContext(ShoppingListContext);
  if (!value) throw new Error('useShoppingList must be used inside <ShoppingListProvider>');
  return value;
}
