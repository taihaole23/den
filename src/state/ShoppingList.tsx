// Shared app state for the suite's shopping list (real, from Supabase: src/lib/list.ts).
//
// Works just like MyStatus.tsx: <ShoppingListProvider> sits at the top of the app, and any
// screen calls useShoppingList() to read or change the list. So Home, plans, etc. can add to
// the list later without opening the List tab.
//
// The list is ONE array. Need items and Got-it items live in it side by side, each with
// `done` saying which section it belongs in. Keeping one array (and one row per item on
// screen) is what lets an item glide from Need down to Got it instead of vanishing and
// reappearing. Every change re-sorts it (sortList), so it always matches what the database
// would send.
//
// Loading: each time the suite changes, the device copy first (instant), then the database.
// The List tab also asks again each time you open it (refreshList), until live updates
// arrive in Step 10.
//
// Every change is "optimistic", like my status:
//   1. the screen changes straight away (so the animations play right on the tap)
//   2. the save happens in the background
//   3. if it fails, just THAT change is undone on screen, with an error buzz and a toast
// Saves for the same item wait their turn (check → uncheck → check go to the database in
// that order). Delete doesn't really delete: it hides, so Undo can bring the very same item
// back (see list.ts).

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import * as Haptics from 'expo-haptics';

import { useToast } from '../components/Toast';
import {
  addListItem,
  fetchList,
  newItemId,
  readCachedList,
  setItemDone,
  setItemHidden,
  sortList,
  writeCachedList,
} from '../lib/list';
import type { ListItem, ListProblem } from '../lib/list';
import { listSaveFailedLine } from '../lib/listCopy';
import type { ListAction } from '../lib/listCopy';
import { useSession } from './Session';
import { useSuite } from './Suite';

type ShoppingListState = {
  items: ListItem[]; // [] until loaded: check `loaded`
  loaded: boolean; // has anything (device copy or database) arrived yet?
  loadFailed: boolean; // the last try to fetch didn't work (offline etc.)
  refreshList: () => Promise<boolean>; // true if it worked
  addItem: (name: string) => void;
  toggleItem: (id: string) => void;
  deleteItem: (id: string) => ListItem | null; // what was removed, for Undo
  restoreItem: (item: ListItem) => void; // Undo: puts that exact item back
  // One toast for the list: "Milk's off the list. Undo" and "couldn't reach den…" share it.
  toast: ReturnType<typeof useToast>;
  // "Open the List tab with the keyboard up" (used by Home's + menu).
  requestInputFocus: () => void;
  consumeInputFocus: () => boolean; // true once if a request was waiting, then clears it
};

// The list, tagged with whose it is and which suite (same idea as Suite.tsx's `membersFound`).
type ListFound = { userId: string; suiteId: string; items: ListItem[] | null; failed: boolean };
type Who = { userId: string | null; suiteId: string | null };

const ShoppingListContext = createContext<ShoppingListState | null>(null);

export function ShoppingListProvider({ children }: { children: ReactNode }) {
  const { userId } = useSession();
  const suiteId = useSuite().savedSuite?.id ?? null;
  const [found, setFound] = useState<ListFound | null>(null);
  const mine = found !== null && found.userId === userId && found.suiteId === suiteId;
  const items = mine ? found.items : null;
  const toast = useToast();

  // The latest values, for code that runs later (after a save, or the row's check-off pause).
  const itemsRef = useRef(items);
  const whoRef = useRef<Who>({ userId, suiteId });
  useEffect(() => {
    itemsRef.current = items;
    whoRef.current = { userId, suiteId };
  });

  // Save the device copy whenever the list changes.
  useEffect(() => {
    if (found?.items) writeCachedList(found.userId, found.suiteId, found.items);
  }, [found]);

  // Change the items on screen, as long as it's still the same person and suite.
  const change = useCallback((who: Who, update: (items: ListItem[]) => ListItem[]) => {
    const { userId: u, suiteId: s } = who;
    if (!u || !s) return;
    setFound((prev) =>
      prev?.userId === u && prev.suiteId === s
        ? { ...prev, items: sortList(update(prev.items ?? [])) }
        : { userId: u, suiteId: s, items: sortList(update([])), failed: false }
    );
  }, []);

  // ─── Saving, one item at a time ───
  const queues = useRef(new Map<string, Promise<void>>()); // each item's saves, in order
  const saving = useRef(0); // saves still on their way
  const edits = useRef(0); // counts every change made on this phone
  const fetchMissed = useRef(false); // a fetch was thrown away because of a change: ask again after
  const dropped = useRef(new Set<string>()); // new items whose first save failed: skip their later saves

  // Ask the database for the list. A change made while it was asking wins: then the
  // answer is thrown away (it's out of date) and we ask again once the saves are done.
  const load = useCallback(async (): Promise<boolean> => {
    const { userId: u, suiteId: s } = whoRef.current;
    if (!u || !s) return false;
    if (saving.current > 0) {
      fetchMissed.current = true;
      return false;
    }
    const editsBefore = edits.current;
    const result = await fetchList();

    const now = whoRef.current;
    if (now.userId !== u || now.suiteId !== s) return false; // someone else / another suite by now
    if (edits.current !== editsBefore || saving.current > 0) {
      fetchMissed.current = true;
      return result.ok;
    }
    if (result.ok) {
      setFound({ userId: u, suiteId: s, items: result.items, failed: false });
    } else {
      // Failed? Whatever's on screen stays, just marked as failed.
      setFound((prev) =>
        prev?.userId === u && prev.suiteId === s
          ? { ...prev, failed: true }
          : { userId: u, suiteId: s, items: null, failed: true }
      );
    }
    return result.ok;
  }, []);

  // Run `job` (a save) after this item's earlier saves.
  const save = useCallback(
    (id: string, job: () => Promise<void>) => {
      edits.current += 1;
      saving.current += 1;
      const before = queues.current.get(id) ?? Promise.resolve();
      const run = before
        .then(() => (dropped.current.has(id) ? undefined : job()))
        .finally(() => {
          saving.current -= 1;
          if (queues.current.get(id) === run) queues.current.delete(id);
          if (saving.current === 0 && fetchMissed.current) {
            fetchMissed.current = false;
            load();
          }
        });
      queues.current.set(id, run);
    },
    [load]
  );

  const failed = (action: ListAction, name: string, reason: ListProblem) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    toast.show(listSaveFailedLine(action, name, reason));
  };

  const without = (id: string) => (list: ListItem[]) => list.filter((i) => i.id !== id);
  const withItem = (item: ListItem) => (list: ListItem[]) => (list.some((i) => i.id === item.id) ? list : [...list, item]);

  // New items go to the very top of Need (they're the newest).
  const addItem = (name: string) => {
    const trimmed = name.trim();
    const who = whoRef.current;
    if (!trimmed || !who.userId || !who.suiteId) return;
    const suite = who.suiteId;
    const item: ListItem = {
      id: newItemId(),
      name: trimmed,
      addedBy: who.userId,
      done: false,
      doneAt: null,
      createdAt: new Date().toISOString(), // the phone's clock, until the server's comes back
    };
    change(who, withItem(item));
    save(item.id, async () => {
      const result = await addListItem({ id: item.id, suiteId: suite, name: trimmed });
      if (result.ok) {
        change(who, (list) => list.map((i) => (i.id === item.id ? { ...i, createdAt: result.createdAt } : i)));
      } else {
        dropped.current.add(item.id);
        change(who, without(item.id));
        failed('add', trimmed, result.reason);
      }
    });
  };

  // Checking moves it to the top of Got it; un-checking puts it back in its spot in Need.
  const toggleItem = (id: string) => {
    const who = whoRef.current;
    const item = itemsRef.current?.find((i) => i.id === id);
    if (!item) return;
    const done = !item.done;
    const doneAt = done ? new Date().toISOString() : null;
    change(who, (list) => list.map((i) => (i.id === id ? { ...i, done, doneAt } : i)));
    save(id, async () => {
      const result = await setItemDone(id, done, doneAt);
      if (result.ok) return;
      // Gone from the database? Take it off the screen too. Otherwise put it back as it was.
      if (result.reason === 'gone') change(who, without(id));
      else change(who, (list) => list.map((i) => (i.id === id ? { ...i, done: item.done, doneAt: item.doneAt } : i)));
      failed(done ? 'check' : 'uncheck', item.name, result.reason);
    });
  };

  // Returns the item exactly as it was, so Undo can put it back.
  const deleteItem = (id: string): ListItem | null => {
    const who = whoRef.current;
    const item = itemsRef.current?.find((i) => i.id === id);
    if (!item) return null;
    change(who, without(id));
    save(id, async () => {
      const result = await setItemHidden(id, true);
      if (result.ok || result.reason === 'gone') return; // gone = off the list either way
      change(who, withItem(item));
      failed('delete', item.name, result.reason);
    });
    return item;
  };

  // Undo: the very same item (id, name, who added it, when) slides back into its old spot.
  const restoreItem = (item: ListItem) => {
    if (dropped.current.has(item.id)) return; // it never made it to the database
    const who = whoRef.current;
    change(who, withItem(item));
    save(item.id, async () => {
      const result = await setItemHidden(item.id, false);
      if (result.ok) return;
      change(who, without(item.id));
      failed('undo', item.name, result.reason);
    });
  };

  // Each time the person or suite changes: the device copy first, then the database.
  useEffect(() => {
    if (!userId || !suiteId) return;
    let current = true;

    readCachedList(userId, suiteId).then((cached) => {
      if (!current) return;
      if (cached) setFound({ userId, suiteId, items: cached, failed: false });
      load();
    });

    return () => {
      current = false;
    };
  }, [userId, suiteId, load]);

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
      value={{
        items: items ?? [],
        loaded: items !== null,
        loadFailed: mine && found.failed,
        refreshList: load,
        addItem,
        toggleItem,
        deleteItem,
        restoreItem,
        toast,
        requestInputFocus,
        consumeInputFocus,
      }}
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
