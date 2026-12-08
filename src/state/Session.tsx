// Who's signed in on this device (or nobody).
//
// How it works:
//   - <SessionProvider> sits at the very top of the app (src/app/_layout.tsx) and
//     listens to Supabase's onAuthStateChange, which tells us about every sign-in,
//     sign-out and expired session, including the saved one when the app opens
//     ("INITIAL_SESSION").
//   - Any screen calls useSession() to read `userId` / `email`, or signOut().
//   - Until Supabase has read the saved session (a few milliseconds), nothing is drawn,
//     so no screen ever has to guess "signed in or not?".
//
// Clean-up: whenever the session ends (signing out, or Supabase finding it expired or
// revoked), we wipe everything den. saved on this device (deviceCache.ts). Listening here,
// not in the button, means it happens however the session ended.

import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { clearDeviceCache } from '../lib/deviceCache';
import { forgetPhotoLinks } from '../lib/photoLinks';
import { supabase } from '../lib/supabase';

type SessionState = {
  userId: string | null; // null = signed out
  email: string | null;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionState | null>(null);

// Signs out on THIS device only. (Supabase's default, 'global', would also sign
// you out on every other phone or browser you use.) The local session is removed
// first, so this works even offline.
async function signOut() {
  await supabase.auth.signOut({ scope: 'local' });
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  // Kept as plain strings (not the whole session), so a routine token refresh,
  // which hands us a new session object, doesn't re-draw the app.
  const [userId, setUserId] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    // Kept quick and not async, as the supabase-js docs ask.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Shown in the browser console / Expo terminal while developing, so you can see
      // what Supabase thinks happened (e.g. "INITIAL_SESSION · signed out").
      if (__DEV__) console.log(`[den] auth: ${event} · ${session ? 'signed in' : 'signed out'}`);
      setUserId(session?.user.id ?? null);
      setEmail(session?.user.email ?? null);
      setReady(true);

      const ended = event === 'SIGNED_OUT' || (event === 'INITIAL_SESSION' && !session);
      if (ended) {
        clearDeviceCache(); // not awaited: it doesn't need to hold anything up
        forgetPhotoLinks(); // photo links made for the last person's suite
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (!ready) return null;

  return <SessionContext value={{ userId, email, signOut }}>{children}</SessionContext>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside <SessionProvider>');
  return value;
}
