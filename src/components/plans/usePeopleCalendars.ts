// The calendars behind the "when's good?" screen: each person's rows, loaded as they're picked, so
// they're usually there by the time you get to step 2.
//
//   const { rowsOf, retry } = usePeopleCalendars([me, ...picked]);
//   rowsOf(id)  → undefined = still loading · 'failed' · their rows
//   retry()     → asks again for the ones that failed
//
// One request per person, all at once. A single request for everyone would stop at 1000 rows
// (Supabase's limit), and whoever got cut off would look free.

import { useCallback, useEffect, useRef, useState } from 'react';

import { loadEvents } from '../../lib/calendar/events';
import type { CalendarEventRow } from '../../lib/calendar/types';

type Loaded = CalendarEventRow[] | 'failed';

export function usePeopleCalendars(ids: string[]) {
  const [loaded, setLoaded] = useState<Record<string, Loaded>>({});
  const asked = useRef(new Set<string>()); // loading or loaded (a failure is taken out again)
  const key = ids.join(',');

  const load = useCallback(() => {
    for (const id of key.split(',')) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      loadEvents(id)
        .catch(() => null)
        .then((rows) => {
          if (!rows) asked.current.delete(id);
          setLoaded((all) => ({ ...all, [id]: rows ?? 'failed' }));
        });
    }
  }, [key]);
  useEffect(load, [load]);

  return { rowsOf: (id: string): Loaded | undefined => loaded[id], retry: load };
}
