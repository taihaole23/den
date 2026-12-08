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
//
// Live updates (src/state/LiveUpdates.tsx): roommates' changes arrive through applyLiveItem().
//   - new item           → added, and marked `fresh` for a moment, so its row glows softly
//   - checked off        → marked `checkingFromAfar`: the row ticks in place, and CHECK_HOLD
//                          later it glides down to Got it, just like when I check it myself
//   - un-checked, edited → just updated (the row eases back on its own)
//   - hidden (swiped)    → taken off
//   - an item with my own saves still on their way: my screen is newer, so the live news is
//     skipped (and if it disagrees, the list is fetched again once my saves are done)
// After (re)connecting, refreshList() catches up on anything missed meanwhile.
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
import * as Haptics from '../lib/haptics';

import { CHECK_HOLD } from '../components/list/ListItemRow';
import { useToast } from '../components/Toast';
import {
  addListItem,
  fetchList,
  fromRow,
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
import type { LiveItemRow } from '../lib/realtime';
import { useSession } from './Session';
import { useSuite } from './Suite';

type ShoppingListState = {
  items: ListItem[]; // [] until loaded: check `loaded`
  loaded: boolean; // has anything (device copy or database) arrived yet?
  loadFailed: boolean; // the last try to fetch didn't work (offline etc.)
  refreshList: () => Promise<boolean>; // true if it worked
  addItem: (name: string) => void;
  toggleItem: (id: string, done: boolean) => void; // done = checking it off; no-op if it already is
  deleteItem: (id: string) => ListItem | null; // what was removed, for Undo
  restoreItem: (item: ListItem) => void; // Undo: puts that exact item back
  // One toast for the list: "Milk's off the list. Undo" and "couldn't reach den…" share it.
  toast: ReturnType<typeof useToast>;
  // "Open the List tab with the keyboard up" (used by Home's + menu).
  requestInputFocus: () => void;
  consumeInputFocus: () => boolean; // true once if a request was waiting, then clears it
  // ─── Live updates ───
  applyLiveItem: (row: LiveItemRow, event: 'INSERT' | 'UPDATE') => void;
  fresh: ReadonlySet<string>; // ids that just arrived from someone else (their row glows)
  checkingFromAfar: ReadonlySet<string>; // ids someone else just checked off (ticking, about to move)
};

const FRESH_MS = 1600; // how long a new arrival counts as "fresh"
const MAX_TRIES = 3; // fetches in a row, if the list keeps changing while we ask

// A copy of `set` with `id` in it (on) or not (off). The same set back if nothing changed.
const flagged = (set: ReadonlySet<string>, id: string, on: boolean): ReadonlySet<string> => {
  if (set.has(id) === on) return set;
  const next = new Set(set);
  if (on) next.add(id);
  else next.delete(id);
  return next;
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

  // Ask the database for the list. A change made while it was asking (by me, or arriving
  // live) wins: then the answer is thrown away (it may be out of date) and we ask again,
  // straight away, or once my saves are done if some are still going.
  const load = useCallback(async (): Promise<boolean> => {
    const { userId: u, suiteId: s } = whoRef.current;
    if (!u || !s) return false;
    for (let tries = 1; ; tries++) {
      if (saving.current > 0) {
        fetchMissed.current = true;
        return false;
      }
      const editsBefore = edits.current;
      const result = await fetchList();

      const now = whoRef.current;
      if (now.userId !== u || now.suiteId !== s) return false; // someone else / another suite by now
      if (edits.current !== editsBefore) {
        if (tries < MAX_TRIES) continue; // ask again (the top of the loop waits for saves)
        return result.ok; // changes keep pouring in: they're arriving live anyway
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
    }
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
  // `done` says which one was meant, so if a roommate checked it off a moment earlier,
  // my "check" doesn't turn into an "uncheck".
  const toggleItem = (id: string, done: boolean) => {
    const who = whoRef.current;
    const item = itemsRef.current?.find((i) => i.id === id);
    if (!item || item.done === done) return;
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

  // ─── Live updates ───
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set());
  const [checkingFromAfar, setCheckingFromAfar] = useState<ReadonlySet<string>>(() => new Set());
  const holds = useRef(new Map<string, ReturnType<typeof setTimeout>>()); // checked-from-afar, waiting to move
  const freshTimers = useRef(new Set<ReturnType<typeof setTimeout>>());

  // Stop any timers if the app closes this (e.g. signing out).
  useEffect(() => {
    const holdMap = holds.current;
    const freshSet = freshTimers.current;
    return () => {
      holdMap.forEach(clearTimeout);
      freshSet.forEach(clearTimeout);
    };
  }, []);

  const markFresh = (id: string) => {
    setFresh((set) => flagged(set, id, true));
    const timer = setTimeout(() => {
      freshTimers.current.delete(timer);
      setFresh((set) => flagged(set, id, false));
    }, FRESH_MS);
    freshTimers.current.add(timer);
  };

  const cancelHold = (id: string) => {
    const timer = holds.current.get(id);
    if (timer === undefined) return;
    clearTimeout(timer);
    holds.current.delete(id);
    setCheckingFromAfar((set) => flagged(set, id, false));
  };

  // `row` is the item exactly as the database now has it.
  const applyLiveItem = (row: LiveItemRow, event: 'INSERT' | 'UPDATE') => {
    const who = whoRef.current;
    if (!who.userId || row.suite_id !== who.suiteId) return;
    const incoming = fromRow(row);
    const hidden = row.deleted_at !== null;
    const existing = itemsRef.current?.find((i) => i.id === row.id);

    // My own saves for this item are still going: what's on my screen is newer.
    // (This is usually just the echo of my own change.) If it disagrees, fetch after.
    if (queues.current.has(row.id)) {
      const agrees = hidden ? !existing : existing?.done === incoming.done;
      if (!agrees) fetchMissed.current = true;
      return;
    }

    cancelHold(row.id); // newer news about an item that was about to move
    edits.current += 1; // a fetch already on its way might be older than this: it'll ask again

    if (hidden) {
      if (existing) change(who, without(row.id));
      return;
    }

    const replace = (list: ListItem[]) => list.map((i) => (i.id === incoming.id ? incoming : i));

    if (!existing) {
      change(who, withItem(incoming));
      // Glow, unless it's one I just added on another phone of mine.
      if (!(event === 'INSERT' && incoming.addedBy === who.userId)) markFresh(incoming.id);
      return;
    }

    if (!existing.done && incoming.done) {
      // Checked off somewhere else: tick it here first, then move it down.
      setCheckingFromAfar((set) => flagged(set, incoming.id, true));
      const timer = setTimeout(() => {
        holds.current.delete(incoming.id);
        setCheckingFromAfar((set) => flagged(set, incoming.id, false));
        // I tapped it meanwhile? Then my change is the newest; check the database after.
        if (queues.current.has(incoming.id)) {
          fetchMissed.current = true;
          return;
        }
        change(who, replace);
      }, CHECK_HOLD);
      holds.current.set(incoming.id, timer);
      return;
    }

    change(who, replace);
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
        applyLiveItem,
        fresh,
        checkingFromAfar,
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
