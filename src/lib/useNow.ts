// The current time, refreshed once a minute.
//
// Anything that compares with the clock (has Jordan's "until 11:00 pm" passed yet?)
// reads `now` from here. Each minute it changes, React re-draws that screen, so
// statuses run out on their own, without anyone pulling to refresh.

import { useEffect, useState } from 'react';

const TICK_MS = 60_000;

export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  return now;
}
