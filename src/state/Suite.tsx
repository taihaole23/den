// Shared app state for the suite itself: its name and invite code.
//
// Works just like MyStatus.tsx: <SuiteProvider> sits at the top of the app,
// and any screen calls useSuite() to read it.
//   - Home shows the name under "who's home."
//   - The invite screens show the name, code and QR.
//   - "name your suite." (onboarding) calls startSuite() to set the name.
//
// Real so far: `savedSuite`, the suite I'm actually in (from src/lib/suite.ts), or null
// if I'm not in one. Loaded the same way as my profile: the on-device copy first, then
// the database, each time the signed-in person changes. `suiteChecked` says whether
// that's happened yet; the app waits for it before deciding where to go.
//
// Still pretend: `suite` (what the screens draw) and startSuite(). Step 6b swaps them
// for the real suite and create_suite / join_suite.

import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { suite as initialSuite } from '../data/mock';
import type { Suite } from '../data/mock';
import { fetchMySuite, readCachedSuite } from '../lib/suite';
import type { MySuite } from '../lib/suite';
import { useSession } from './Session';

type SuiteState = {
  suite: Suite;
  savedSuite: MySuite | null; // the real one (null = not in a suite, or not checked yet)
  suiteChecked: boolean; // have we looked yet, for whoever is signed in now?
  startSuite: (name: string) => void;
};

const SuiteContext = createContext<SuiteState | null>(null);

export function SuiteProvider({ children }: { children: ReactNode }) {
  const { userId } = useSession();
  const [suite, setSuite] = useState<Suite>(initialSuite);
  // What we found, tagged with whose it is. If someone else is signed in now, it doesn't
  // count: so a new sign-in is "not checked yet" straight away, and never sees the last
  // person's suite. (Same idea in MyStatus.tsx.)
  const [found, setFound] = useState<{ userId: string; suite: MySuite | null } | null>(null);

  const startSuite = (name: string) => {
    setSuite((prev) => ({ ...prev, name: name.trim() }));
  };

  // Each time the signed-in person changes: the device copy first (fast), then the database.
  useEffect(() => {
    if (!userId) return; // signed out: nothing to look for
    let current = true; // false once this person is no longer the signed-in one

    readCachedSuite(userId).then((cached) => {
      if (!current) return;
      if (cached) setFound({ userId, suite: cached });
      fetchMySuite().then((result) => {
        if (!current) return;
        if (result.ok) setFound({ userId, suite: result.suite }); // null = not in one (any more)
        // Failed (offline)? Keep whatever the copy said, or "none" if there wasn't one.
        else setFound((prev) => (prev?.userId === userId ? prev : { userId, suite: null }));
      });
    });

    return () => {
      current = false;
    };
  }, [userId]);

  const mine = found !== null && found.userId === userId;
  const savedSuite = mine ? found.suite : null;
  const suiteChecked = !userId || mine;

  return <SuiteContext value={{ suite, savedSuite, suiteChecked, startSuite }}>{children}</SuiteContext>;
}

export function useSuite() {
  const value = useContext(SuiteContext);
  if (!value) throw new Error('useSuite must be used inside <SuiteProvider>');
  return value;
}
