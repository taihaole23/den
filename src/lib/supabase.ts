// The one shared connection to our Supabase backend ("den-dev" while building, "den" for real people).
// Every screen/state file that needs real data imports `supabase` from here,
// so there's only ever one client and one signed-in session.

import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import './calendar/googleReturn'; // first: on the website it takes Google Calendar's answer out of the address
import { devFetch } from './devNetwork';
import { sessionStorage } from './sessionStorage';

// Read from .env.local (never committed). EXPO_PUBLIC_ means "bake into the app",
// which is fine for these two: the URL and the *publishable* key are meant to be
// public. The database's security rules (RLS) are what actually protect data.
const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

if (!url || !key) {
  throw new Error(
    'Missing Supabase settings. Check .env.local has EXPO_PUBLIC_SUPABASE_URL and ' +
      'EXPO_PUBLIC_SUPABASE_KEY, then restart Expo (npx expo start -c).',
  );
}

export const supabase = createClient(url, key, {
  auth: {
    // Where the sign-in session is saved so you stay signed in after closing the app.
    // On a phone it's encrypted (sessionStorage.ts); on web it's the browser's localStorage.
    storage: sessionStorage,
    autoRefreshToken: true, // quietly swap the short-lived login token for a fresh one
    persistSession: true, // remember the session between app launches
    // Web only: after "Continue with Google" the page comes back from Google with a one-time
    // `?code=` in the address, and supabase-js swaps it for a session as it starts up
    // (src/lib/googleSignIn.web.ts). Phones have no address bar and sign in to Google another
    // way (an ID token), so for them both settings stay exactly as before.
    detectSessionInUrl: Platform.OS === 'web',
    // PKCE: the address only ever carries a one-time code (valid 5 minutes, usable once, and only
    // by THIS browser, which holds the matching secret). The older "implicit" flow put the actual
    // login tokens in the address, where history and extensions can see them.
    flowType: Platform.OS === 'web' ? 'pkce' : 'implicit',
  },
  // Every request goes through this. Normally it's plain fetch; in development, the
  // "Pretend I'm offline" switch in Settings can make it fail (src/lib/devNetwork.ts).
  global: { fetch: devFetch },
});

// On a phone, Supabase can't tell when the app is in the background, so we tell it:
// keep the login fresh while den. is open, pause while it isn't. (Browsers handle
// this by themselves, so skip it on web.) This runs once, when the file is first imported.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}
