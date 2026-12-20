// Who's signed in on this device (or nobody).
//
// How it works:
//   - <SessionProvider> sits at the very top of the app (src/app/_layout.tsx) and
//     listens to Supabase's onAuthStateChange, which tells us about every sign-in,
//     sign-out and expired session, including the saved one when the app opens
//     ("INITIAL_SESSION").
//   - Any screen calls useSession() to read `userId` / `email`, or signOut() /
//     signOutEverywhere().
//   - Until Supabase has read the saved session (a few milliseconds), nothing is drawn,
//     so no screen ever has to guess "signed in or not?".
//
// Clean-up: whenever the session ends (signing out, or Supabase finding it expired or
// revoked), we wipe everything den. saved on this device (deviceCache.ts), and let go of the
// Google account on a phone, so the next Google sign-in asks "which account?" again.
// Listening here, not in the button, means it happens however the session ended.

import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';

import { signOutOfGoogle } from '../lib/auth';
import { clearDeviceCache } from '../lib/deviceCache';
import { clearPendingInvite } from '../lib/pendingInvite';
import { forgetPhotoLinks } from '../lib/photoLinks';
import { forgetAllMyPushTokens, forgetThisPhonesPushToken, savePushToken } from '../lib/push';
import { supabase } from '../lib/supabase';

type SessionState = {
  userId: string | null; // null = signed out
  email: string | null;
  signOut: () => Promise<string | void>;
  signOutEverywhere: () => Promise<string | void>;
};

const SessionContext = createContext<SessionState | null>(null);

// Signs out on THIS device only. (Supabase's default, 'global', would also sign
// you out on every other phone or browser you use.)
//
// First, the database forgets this phone's push token, so a signed-out phone doesn't keep
// showing "Jordan's asleep". That needs the server: offline, you stay signed in and the row
// says so (a known limit, see "Push notifications" in docs/TECH-NOTES.md). A phone that never
// saved a token (web, notifications off) skips that step, so it still works offline.
// If the session was already dead, or something unexpected broke, we sign out anyway: it's
// only this phone, which you're holding, and being stuck signed in would be worse.
// A string = it failed, and that's what to show (ConfirmRow's onConfirm).
async function signOut(): Promise<string | void> {
  const forgot = await forgetThisPhonesPushToken();
  if (forgot === 'offline') return "Can't reach den. right now. Still signed in.";
  await supabase.auth.signOut({ scope: 'local' });
}

// Signs out on EVERY device: phones, browsers, this one too (Supabase's 'global' scope).
// The server cancels all my refresh tokens, then supabase-js removes this device's session,
// which fires SIGNED_OUT, so the clean-up below runs exactly like a normal sign-out.
//
// Unlike 'local', this needs the server. Offline, supabase-js returns an error and keeps
// you signed in here. That's on purpose: we don't fall back to a local sign-out, because the
// other phones would stay signed in and you couldn't try again from this one.
// Other phones don't drop out instantly: see "Sign out everywhere" in docs/TECH-NOTES.md.
//
// First, the database forgets ALL my push tokens. It has to happen now, from this phone:
// the other phones can't do it themselves once they're signed out. If that fails, we stop
// (this is the lost-phone button, so it must not half-work). A dead session ('signedOut')
// goes on: the sign-out below then fails or succeeds on its own terms.
// A string = it failed, and that's what to show (ConfirmRow's onConfirm).
async function signOutEverywhere(): Promise<string | void> {
  const forgot = await forgetAllMyPushTokens();
  if (forgot === 'offline') return "Can't reach den. right now. Still signed in everywhere.";
  if (forgot === 'unknown') return "That didn't work. Still signed in everywhere.";

  const { error } = await supabase.auth.signOut({ scope: 'global' });
  if (!error) return;
  if (isAuthRetryableFetchError(error)) return "Can't reach den. right now. Still signed in everywhere.";
  if (__DEV__) console.warn('[den] sign out everywhere failed:', error.message);
  return "That didn't work. Still signed in everywhere.";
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
        signOutOfGoogle(); // phone only, never throws (src/lib/googleSignIn.ts)
      }
      // A remembered invite link goes on a real sign-out only. Not when den. merely opens
      // signed out: that's exactly when someone has just tapped a link (src/lib/pendingInvite.ts).
      if (event === 'SIGNED_OUT') clearPendingInvite();
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Whenever someone is signed in (each time den. opens, and right after signing in), tell the
  // database "pings for this person come to this phone". Quiet: does nothing on web or if
  // notifications aren't allowed, and simply tries again next time if it fails.
  useEffect(() => {
    if (userId) savePushToken();
  }, [userId]);

  if (!ready) return null;

  return <SessionContext value={{ userId, email, signOut, signOutEverywhere }}>{children}</SessionContext>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside <SessionProvider>');
  return value;
}
