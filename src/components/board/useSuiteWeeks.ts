// Everyone's calendar rows for the board's Calendar tab, so switching person is instant.
//
//   const { rowsOf, reload } = useSuiteWeeks(ids);
//   rowsOf(id)  → undefined = still loading · 'failed' · their rows
//   reload()    → asks again for everyone
//
// Loads each time the tab comes into view. Rows already on screen stay until the new ones
// arrive, and a failed reload keeps them (offline for a moment, say).
//
// One request per person: a single one for everyone would stop at 1000 rows (Supabase's limit),
// and whoever got cut off would look free.

import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { loadEvents, onEventsChanged } from '../../lib/calendar/events';
import type { CalendarEventRow } from '../../lib/calendar/types';

type Loaded = CalendarEventRow[] | 'failed';

export function useSuiteWeeks(ids: string[]) {
  const [loaded, setLoaded] = useState<Record<string, Loaded>>({});
  const round = useRef(0); // answers from an older round never replace newer ones
  const key = ids.join(',');

  const reload = useCallback(() => {
    round.current += 1;
    const mine = round.current;
    for (const id of key.split(',').filter(Boolean)) {
      loadEvents(id)
        .catch(() => null)
        .then((rows) => {
          if (round.current !== mine) return;
          setLoaded((all) => {
            const before = all[id];
            const keep = before && before !== 'failed' ? before : 'failed';
            return { ...all, [id]: rows ?? keep };
          });
        });
    }
  }, [key]);

  useFocusEffect(
    useCallback(() => {
      reload();
      return onEventsChanged(reload); // an import just saved something
    }, [reload])
  );

  return { rowsOf: (id: string): Loaded | undefined => loaded[id], reload };
}
