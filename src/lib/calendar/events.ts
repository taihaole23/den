// Calendar rows in the database (calendar_events, 0027_calendar.sql), for screens to use.
//
//   loadEvents(userId)         → that person's rows, in time order. null = couldn't load.
//                                My own call also returns the ones I removed (so the
//                                Calendar screen can show them); for roommates the database
//                                hides removed rows itself.
//   editEvent(id, patch)       → my rename and/or Busy / Free / Team pick. true = saved.
//   removeEvent(id)            → hides one of my events (removed = true). true = saved.
//   restoreEvent(id)           → shows it again (removed = false). true = saved.
//   useRoommateEvents(userId)  → the rows for a roommate page: null while loading, then the
//                                rows. Loads again each time the page comes back into view.
//   eventsChanged() / onEventsChanged(fn) → an import saved something: screens showing rows load again.
//
// No "which suite" filter anywhere: the database only shows me my suitemates' rows, never
// anyone else's. Edits only ever write the override columns and `removed`; imports never
// touch those, so an import can't undo an edit (see merge.ts).

import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { supabase } from '../supabase';
import type { CalendarEventRow, EventKind } from './types';

const COLUMNS =
  'id, user_id, calendar_key, source_key, starts_at, ends_at, title, kind, title_override, kind_override, removed';

// An import runs quietly in the background, so the screen you're looking at has to be told.
const listeners = new Set<() => void>();
export function onEventsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export const eventsChanged = () => listeners.forEach((listener) => listener());

export async function loadEvents(userId: string): Promise<CalendarEventRow[] | null> {
  const { data, error } = await supabase
    .from('calendar_events')
    .select(COLUMNS)
    .eq('user_id', userId)
    .order('starts_at');
  if (error || !data) return null;
  return data as CalendarEventRow[];
}

export async function editEvent(
  id: string,
  patch: { title_override?: string | null; kind_override?: EventKind | null }
): Promise<boolean> {
  // .select() hands the changed row back, so "0 rows" (not mine / gone) counts as a failure.
  const { data, error } = await supabase.from('calendar_events').update(patch).eq('id', id).select('id');
  return !error && (data?.length ?? 0) > 0;
}

export async function removeEvent(id: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('calendar_events')
    .update({ removed: true })
    .eq('id', id)
    .select('id');
  return !error && (data?.length ?? 0) > 0;
}

export async function restoreEvent(id: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('calendar_events')
    .update({ removed: false })
    .eq('id', id)
    .select('id');
  return !error && (data?.length ?? 0) > 0;
}

export function useRoommateEvents(userId: string): CalendarEventRow[] | null {
  const [rows, setRows] = useState<CalendarEventRow[] | null>(null);
  const [rowsFor, setRowsFor] = useState(userId);

  // A different person (same screen, new id)? Forget the last person's rows straight away.
  if (rowsFor !== userId) {
    setRowsFor(userId);
    setRows(null);
  }

  useFocusEffect(
    useCallback(() => {
      let current = true; // ignore answers that arrive after the page moved on
      const load = () =>
        void loadEvents(userId).then((loaded) => {
          // A failed reload keeps what's already on screen (offline for a moment, say).
          if (current && loaded) setRows(loaded);
        });
      load();
      const stop = onEventsChanged(load);
      return () => {
        current = false;
        stop();
      };
    }, [userId])
  );

  return rows;
}
