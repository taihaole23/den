// A countdown in whole seconds: [secondsLeft, restart(seconds)].
// Used for "Resend code in 0:42" (sign-in and changing your email).
//
// It works from "ends at" times instead of subtracting 1 every second,
// so it stays right even if the phone paused the app for a while.

import { useEffect, useState } from 'react';

export function useCountdown(startSeconds: number) {
  const [endsAt, setEndsAt] = useState(() => Date.now() + startSeconds * 1000);
  const [now, setNow] = useState(() => Date.now());
  const secondsLeft = Math.max(0, Math.ceil((endsAt - now) / 1000));

  useEffect(() => {
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= endsAt) clearInterval(id); // reached 0: stop ticking
    }, 250);
    return () => clearInterval(id);
  }, [endsAt]);

  const restart = (seconds: number) => {
    const t = Date.now();
    setNow(t);
    setEndsAt(t + seconds * 1000);
  };

  return [secondsLeft, restart] as const;
}

// 42 → "0:42", 75 → "1:15"
export const formatCountdown = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
