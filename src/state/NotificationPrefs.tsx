// My notification settings, shared by Settings and the two notification pages.
//
//   const { prefs, muted, ready, changePrefs, setMuted, refresh } = useNotificationPrefs();
//
// Loads when someone signs in (the device copy first, so it shows instantly, then the database).
// When den. opens it also refreshes my phone's time zone in the database, if I have a settings
// row and the zone has changed (quiet hours are worked out in it).
//
// Saving is optimistic, like a status change: the switch flips at once, the save runs in the
// background, and if it fails the switch goes back (only if nothing newer has changed it since).
// The caller gets the outcome, to buzz and show a toast:
//   'saved' | 'superseded' (a newer change took over, say nothing) | 'signedOut' | 'offline' | 'unknown'
//
// Saves run one at a time, in order: so on → off → on, tapped fast, can't arrive at the server
// out of order and leave the wrong value saved.
//
// changePrefs(patch, delayMs): with a delay, changes are gathered and saved together once things
// go quiet for that long (the quiet-hours time picker: several taps = one save). flushPrefs()
// saves anything still waiting right away (a page closing).

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import {
  DEFAULT_PREFS,
  fetchMyNotificationPrefs,
  muteRoommate,
  phoneTimeZone,
  readCachedNotificationPrefs,
  saveMyNotificationPrefs,
  unmuteRoommate,
  writeCachedNotificationPrefs,
} from '../lib/notificationPrefs';
import type { MyNotificationPrefs, NotificationPrefs, PrefsPatch, PrefsProblem } from '../lib/notificationPrefs';
import { useSession } from './Session';

export type PrefsOutcome = 'saved' | 'superseded' | PrefsProblem;

type State = {
  prefs: NotificationPrefs; // what's showing, including saves on their way
  muted: ReadonlySet<string>;
  ready: boolean; // false = nothing loaded yet (no device copy, database not answered)
  changePrefs: (patch: PrefsPatch, delayMs?: number) => Promise<PrefsOutcome>;
  flushPrefs: () => void;
  setMuted: (personId: string, mute: boolean) => Promise<PrefsOutcome>;
  refresh: () => Promise<boolean>; // false = couldn't load (offline…)
};

const Context = createContext<State | null>(null);

type Loaded = { userId: string; value: MyNotificationPrefs };
type Pending = {
  patch: PrefsPatch;
  before: PrefsPatch; // the values before the first change in this batch, to put back on failure
  timer: ReturnType<typeof setTimeout>;
  resolve: (outcome: PrefsOutcome) => void;
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function NotificationPrefsProvider({ children }: { children: ReactNode }) {
  const { userId } = useSession();
  // Tagged with whose it is, so a new sign-in never sees the last person's switches.
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const current = loaded?.userId === userId ? loaded.value : null;

  // The same thing, but up to date the instant it changes (state only catches up on the next
  // render), so two taps in a row each see the other's change.
  const latest = useRef<Loaded | null>(null);
  const commit = useCallback((next: Loaded) => {
    latest.current = next;
    setLoaded(next);
  }, []);

  // Saves in flight or waiting: a fetch that lands meanwhile mustn't undo them on screen.
  const busy = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef<Pending | null>(null);

  // Change what's showing (and the device copy) for this person only.
  const update = useCallback(
    (forUser: string, change: (v: MyNotificationPrefs) => MyNotificationPrefs) => {
      const prev = latest.current;
      const base = prev?.userId === forUser ? prev.value : { prefs: DEFAULT_PREFS, hasRow: false, muted: [] };
      const next = { userId: forUser, value: change(base) };
      commit(next);
      writeCachedNotificationPrefs(forUser, next.value);
    },
    [commit]
  );

  // Someone else signed in (or nobody): a time change still waiting is dropped, never saved
  // to the wrong account.
  useEffect(() => {
    return () => {
      const batch = pending.current;
      if (!batch) return;
      clearTimeout(batch.timer);
      pending.current = null;
      busy.current -= 1;
      batch.resolve('signedOut');
    };
  }, [userId]);

  // Run one save after the ones before it.
  const enqueue = useCallback(<T,>(job: () => Promise<T>): Promise<T> => {
    busy.current += 1;
    const run = queue.current.then(job, job);
    queue.current = run.catch(() => {});
    return run.finally(() => {
      busy.current -= 1;
    });
  }, []);

  const savePatch = useCallback(
    async (forUser: string, patch: PrefsPatch, before: PrefsPatch): Promise<PrefsOutcome> => {
      const result = await enqueue(() => saveMyNotificationPrefs(patch));
      if (result.ok) {
        update(forUser, (v) => ({ ...v, hasRow: true }));
        return 'saved';
      }
      // Put back each switch this save changed, unless something newer has changed it since.
      update(forUser, (v) => {
        const prefs = { ...v.prefs };
        for (const key of Object.keys(patch) as (keyof NotificationPrefs)[]) {
          if (same(prefs[key], patch[key])) (prefs as Record<string, unknown>)[key] = before[key];
        }
        return { ...v, prefs };
      });
      return result.reason;
    },
    [enqueue, update]
  );

  const runPending = useCallback(() => {
    const batch = pending.current;
    if (!batch || !userId) return;
    clearTimeout(batch.timer);
    pending.current = null;
    busy.current -= 1; // it was counted while waiting; savePatch counts it again while saving
    savePatch(userId, batch.patch, batch.before).then(batch.resolve);
  }, [savePatch, userId]);

  const changePrefs = useCallback(
    (patch: PrefsPatch, delayMs = 0): Promise<PrefsOutcome> => {
      if (!userId) return Promise.resolve('signedOut');
      const shown = latest.current?.userId === userId ? latest.current.value.prefs : DEFAULT_PREFS;
      const before: PrefsPatch = {};
      for (const key of Object.keys(patch) as (keyof NotificationPrefs)[]) {
        (before as Record<string, unknown>)[key] = shown[key];
      }
      update(userId, (v) => ({ ...v, prefs: { ...v.prefs, ...patch } }));

      if (delayMs <= 0) return savePatch(userId, patch, before);

      // Gather with anything already waiting. The earlier call hears 'superseded'.
      const waiting = pending.current;
      if (waiting) {
        clearTimeout(waiting.timer);
        waiting.resolve('superseded');
      } else {
        busy.current += 1;
      }
      return new Promise<PrefsOutcome>((resolve) => {
        pending.current = {
          patch: { ...waiting?.patch, ...patch },
          before: { ...before, ...waiting?.before }, // the oldest "before" wins
          timer: setTimeout(runPending, delayMs),
          resolve,
        };
      });
    },
    [userId, update, savePatch, runPending]
  );

  const flushPrefs = useCallback(() => runPending(), [runPending]);

  const setMuted = useCallback(
    async (personId: string, mute: boolean): Promise<PrefsOutcome> => {
      if (!userId) return 'signedOut';
      const forUser = userId;
      const toggle = (v: MyNotificationPrefs, on: boolean) => ({
        ...v,
        muted: on ? [...new Set([...v.muted, personId])] : v.muted.filter((id) => id !== personId),
      });
      update(forUser, (v) => toggle(v, mute));
      const result = await enqueue(() => (mute ? muteRoommate(personId) : unmuteRoommate(personId)));
      if (result.ok) return 'saved';
      // Back the way it was, unless it's been flipped again since.
      update(forUser, (v) => (v.muted.includes(personId) === mute ? toggle(v, !mute) : v));
      return result.reason;
    },
    [userId, update, enqueue]
  );

  const refresh = useCallback(async () => {
    if (!userId) return false;
    const forUser = userId;
    const result = await fetchMyNotificationPrefs();
    if (!result.ok) return false;
    if (busy.current > 0) return true; // a save is on its way: what's showing is newer
    if (latest.current && latest.current.userId !== forUser) return true; // signed in as someone else since
    commit({ userId: forUser, value: result.value });
    return true;
  }, [userId, commit]);

  // Signed in → the device copy, then the database, then (if needed) a fresh time zone.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const cached = await readCachedNotificationPrefs(userId);
      if (cancelled) return;
      if (cached && latest.current?.userId !== userId) commit({ userId, value: cached });
      const result = await fetchMyNotificationPrefs();
      if (cancelled || busy.current > 0 || !result.ok) return;
      commit({ userId, value: result.value });

      // "Refreshed when the app opens": only if I have a row (no row = quiet hours off anyway,
      // and every save sends the zone along). Quiet if it fails: it tries again next time.
      const zone = phoneTimeZone();
      if (result.value.hasRow && zone && zone !== result.value.prefs.timeZone) {
        saveMyNotificationPrefs({ timeZone: zone }).then((saved) => {
          if (saved.ok && !cancelled) update(userId, (v) => ({ ...v, prefs: { ...v.prefs, timeZone: zone } }));
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, update, commit]);

  const value = useMemo<State>(
    () => ({
      prefs: current?.prefs ?? DEFAULT_PREFS,
      muted: new Set(current?.muted ?? []),
      ready: current !== null,
      changePrefs,
      flushPrefs,
      setMuted,
      refresh,
    }),
    [current, changePrefs, flushPrefs, setMuted, refresh]
  );

  return <Context value={value}>{children}</Context>;
}

export function useNotificationPrefs() {
  const value = useContext(Context);
  if (!value) throw new Error('useNotificationPrefs must be used inside <NotificationPrefsProvider>');
  return value;
}
