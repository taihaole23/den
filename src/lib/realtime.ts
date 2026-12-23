// Live updates: hear about roommates' changes the moment they happen (Supabase Realtime).
//
//   listenToSuite(suiteId, handlers) → starts listening; hands back a function that stops it
//
// How it works:
//   - The app keeps one open line to Supabase (a WebSocket). On it we open a "channel" that says
//     "tell me about new or changed rows in `statuses` and in my suite's `shopping_items`".
//   - Each change arrives as the row's new contents (onStatus / onItem).
//   - We also listen for "removed from this suite" notes (`suite_removals`, from
//     0008_removed_notice.sql). The note is about me → I've been removed. About someone
//     else → they drop off Home straight away. (I can still read a note about me after I'm
//     out of the suite: the read rule allows "my own note, or my suite's".)
//   - We listen for my suite's own row (`suites`) changing. The database stamps it whenever
//     someone joins or leaves (0009_live_joins_and_leaves.sql), and it also changes when the
//     owner makes a new invite code or the suite is renamed → onSuiteChanged().
//     (Why not listen to suite_members? Leaving DELETES a row there, and we never listen for
//     deletes: see below.)
//   - We listen for profile changes (`profiles`, from 0012_live_profiles.sql) → onProfile():
//     a roommate (or I, on another device) changed their name or colour. UPDATE only: a
//     profile is made before its owner joins a suite, and joining is announced by `suites`.
//   - We listen for spots on the Map (`locations`, from 0010_locations.sql) → onLocation().
//     Pausing is an UPDATE (the spot is emptied), so it arrives here too.
//   - We listen for my suite's row in `plan_changes` (0029_plans.sql) → onPlansChanged(): some
//     plan was made, moved, answered or cancelled. It never says which: the app fetches the
//     ones I'm in. INSERT too: the suite's very first plan makes the row.
//   - If the channel is refused (CHANNEL_ERROR), onTrouble() runs. One reason that can happen:
//     I was just removed, so the join rule (0006) no longer lets me in. The app then checks.
//   - The database's security rules still decide what we hear: Realtime checks every change
//     against the same "who may read this row" rules as a normal fetch, as the signed-in person.
//     So there's no suite filter on statuses at all, and the one on shopping_items only saves
//     the server some work. (See supabase/migrations/0004_realtime.sql.)
//   - We only listen for INSERT and UPDATE, never DELETE: deleted rows can't be checked against
//     the rules. (den. never really deletes anyway: swipe-delete is an UPDATE of deleted_at.)
//
// Missed changes: Realtime doesn't replay what happened while we weren't connected. So every
// time the channel (re)connects, onConnected() runs, and the app quietly fetches once to catch up.
//
// Reconnecting:
//   - Lost connection (wifi drops, server restarts): supabase-js reconnects by itself, waiting a
//     little longer between tries (up to ~10 s), and re-joins the channel → onConnected() again.
//   - Back from the background (or back to the browser tab): the phone may have quietly killed
//     the line while we were away, so we start a fresh channel straight away instead of waiting.
//   - Browser says it's online again: same, a fresh channel straight away.
//   - Dev "Pretend I'm offline" switch (src/lib/devNetwork.ts): on → hang up, off → start again.

import type { RealtimeChannel } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { isFakeOffline, watchFakeOffline } from './devNetwork';
import type { LocationRow } from './locations';
import type { ProfileRow } from './profile';
import { supabase } from './supabase';

// Rows exactly as the database sends them (snake_case, times as text).
export type LiveStatusRow = {
  user_id: string;
  status: string;
  ends_at: string | null;
  note: string | null;
  updated_at: string;
};
export type LiveItemRow = {
  id: string;
  suite_id: string;
  name: string;
  added_by: string | null;
  done: boolean;
  done_at: string | null;
  created_at: string;
  deleted_at: string | null;
};

export type LiveRemovalRow = {
  user_id: string;
  suite_id: string;
  suite_name: string;
  removed_at: string;
};

export type LiveHandlers = {
  onStatus: (row: LiveStatusRow) => void;
  onItem: (row: LiveItemRow, event: 'INSERT' | 'UPDATE') => void;
  onRemoved: (row: LiveRemovalRow) => void; // the owner just removed someone (maybe me)
  onSuiteChanged: () => void; // someone joined or left, or the code / name changed
  onLocation: (row: LocationRow) => void; // someone's spot on the Map moved (or they paused)
  onProfile: (row: ProfileRow) => void; // someone (maybe me) changed their name, colour or emoji
  onPlansChanged: () => void; // some plan in the suite changed (we're not told which)
  onConnected: () => void; // just (re)connected: fetch once, in case we missed something
  onTrouble: () => void; // the channel was refused: worth checking I'm still in the suite
};

// Each channel gets its own name. (Asking for a name that's still in use, say one that's
// still closing, hands back that old channel instead of a fresh one.)
let channelCount = 0;

export function listenToSuite(suiteId: string, handlers: LiveHandlers): () => void {
  let channel: RealtimeChannel | null = null;
  let stopped = false;

  const start = () => {
    if (stopped || channel || isFakeOffline()) return;
    channelCount += 1;
    const items = { schema: 'public', table: 'shopping_items', filter: `suite_id=eq.${suiteId}` } as const;
    const statuses = { schema: 'public', table: 'statuses' } as const;
    // Notes about this suite: someone removed, me included. Someone removed a second time has
    // their old note overwritten, which arrives as an UPDATE.
    const removals = { schema: 'public', table: 'suite_removals', filter: `suite_id=eq.${suiteId}` } as const;
    // My suite's own row. Only UPDATE: it's created before I'm in it, and deleted after I'm out.
    const suiteRow = { schema: 'public', table: 'suites', filter: `id=eq.${suiteId}` } as const;
    // Spots on the Map. No filter, like statuses: the read rule only lets me hear my suite's.
    const locations = { schema: 'public', table: 'locations' } as const;
    // Names and colours. No filter either: the read rule only lets me hear me and my suitemates.
    const profiles = { schema: 'public', table: 'profiles' } as const;
    const plans = { schema: 'public', table: 'plan_changes', filter: `suite_id=eq.${suiteId}` } as const;

    channel = supabase
      // private: Realtime's "Allow public access to channels" is switched off (security review,
      // finding 7), so public channels are refused. supabase-js sends our login along by itself.
      // The name must be "suite:<my suite id>:<anything>": the join rule in
      // 0006_realtime_private_channel.sql only lets you into your own suite's channels.
      .channel(`suite:${suiteId}:${channelCount}`, { config: { private: true } })
      .on<LiveStatusRow>('postgres_changes', { event: 'INSERT', ...statuses }, (p) => handlers.onStatus(p.new))
      .on<LiveStatusRow>('postgres_changes', { event: 'UPDATE', ...statuses }, (p) => handlers.onStatus(p.new))
      .on<LiveItemRow>('postgres_changes', { event: 'INSERT', ...items }, (p) => handlers.onItem(p.new, 'INSERT'))
      .on<LiveItemRow>('postgres_changes', { event: 'UPDATE', ...items }, (p) => handlers.onItem(p.new, 'UPDATE'))
      .on<LiveRemovalRow>('postgres_changes', { event: 'INSERT', ...removals }, (p) => handlers.onRemoved(p.new))
      .on<LiveRemovalRow>('postgres_changes', { event: 'UPDATE', ...removals }, (p) => handlers.onRemoved(p.new))
      .on('postgres_changes', { event: 'UPDATE', ...suiteRow }, () => handlers.onSuiteChanged())
      .on<LocationRow>('postgres_changes', { event: 'INSERT', ...locations }, (p) => handlers.onLocation(p.new))
      .on<LocationRow>('postgres_changes', { event: 'UPDATE', ...locations }, (p) => handlers.onLocation(p.new))
      .on<ProfileRow>('postgres_changes', { event: 'UPDATE', ...profiles }, (p) => handlers.onProfile(p.new))
      .on('postgres_changes', { event: 'INSERT', ...plans }, () => handlers.onPlansChanged())
      .on('postgres_changes', { event: 'UPDATE', ...plans }, () => handlers.onPlansChanged())
      .subscribe((state, error) => {
        // Shown in the console while developing, like the "[den] auth:" lines.
        if (__DEV__) console.log(`[den] live: ${state}`, error ?? '');
        if (state === 'SUBSCRIBED') handlers.onConnected();
        if (state === 'CHANNEL_ERROR') handlers.onTrouble();
      });
  };

  const stop = () => {
    if (!channel) return;
    supabase.removeChannel(channel); // not awaited: we're done with it either way
    channel = null;
  };

  const restart = () => {
    stop();
    start();
  };

  // Back from the background → a fresh channel. ('inactive' is just a pull-down or a call
  // banner on iPhone: the app never really left, so that doesn't count.)
  let away = false;
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'background') away = true;
    if (state === 'active' && away) {
      away = false;
      restart();
    }
  });

  // Browser back online → a fresh channel. (Phones: supabase-js's own retries cover it.)
  const onOnline = () => restart();
  const web = Platform.OS === 'web' && typeof window !== 'undefined';
  if (web) window.addEventListener('online', onOnline);

  const stopWatchingSwitch = watchFakeOffline(() => (isFakeOffline() ? stop() : start()));

  start();

  return () => {
    stopped = true;
    stop();
    appState.remove();
    if (web) window.removeEventListener('online', onOnline);
    stopWatchingSwitch();
  };
}
