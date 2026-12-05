// The current time, refreshed at the start of every minute.
//
// Anything that compares with the clock (has Jordan's "until 11:00 pm" passed yet?)
// reads `now` from here. Each minute it changes, React re-draws that screen, so
// statuses run out on their own, without anyone pulling to refresh.
//
// The tick lands right as the clock's minute changes (11:00:00, not 11:00:45), so a
// status ending at 11:00 runs out at 11:00. It also re-checks the moment you come back
// to the app (phones and browsers pause timers for apps and tabs you're not looking at).

import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

const msToNextMinute = () => 60_000 - (Date.now() % 60_000) + 50; // +50 ms: safely past the turn

export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(new Date());
      timer = setTimeout(tick, msToNextMinute());
    };
    timer = setTimeout(tick, msToNextMinute());

    // Back in the app (or the browser tab)? Catch up straight away.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(new Date());
    });

    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, []);

  return now;
}
