// Shared app state for my suite: its name and invite code (real, from Supabase).
//
// Works just like MyStatus.tsx: <SuiteProvider> sits at the top of the app,
// and any screen calls useSuite() to read it.
//   - Home shows the name under "who's home."
//   - The invite screens show the name, code and QR.
//   - "name your suite." calls createSuite(); "find your suite." calls joinSuite().
//     When either works, the app knows straight away (no reload), so it lets you in.
//
// `savedSuite` is the suite I'm in, or null if I'm not in one. It loads the same way as
// my profile: the on-device copy first, then the database, each time the signed-in person
// changes. `suiteChecked` says whether that's happened yet; the app waits for it before
// deciding where to go (src/state/startRoute.ts).

import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import type { Suite } from '../data/mock';
import { createSuite as createOnServer, fetchMySuite, joinSuite as joinOnServer, readCachedSuite } from '../lib/suite';
import type { MySuite, SuiteActionResult } from '../lib/suite';
import { useSession } from './Session';

// What screens draw if there's no suite. They're only shown once you're in one,
// so this should never really appear.
const NO_SUITE: Suite = { name: 'your suite', code: '' };

type SuiteState = {
  suite: Suite; // what the screens draw: my suite's name + code
  savedSuite: MySuite | null; // the real one (null = not in a suite, or not checked yet)
  suiteChecked: boolean; // have we looked yet, for whoever is signed in now?
  createSuite: (name: string) => Promise<SuiteActionResult>;
  joinSuite: (code: string) => Promise<SuiteActionResult>;
};

const SuiteContext = createContext<SuiteState | null>(null);

export function SuiteProvider({ children }: { children: ReactNode }) {
  const { userId } = useSession();
  // What we found, tagged with whose it is. If someone else is signed in now, it doesn't
  // count: so a new sign-in is "not checked yet" straight away, and never sees the last
  // person's suite. (Same idea in MyStatus.tsx.)
  const [found, setFound] = useState<{ userId: string; suite: MySuite | null } | null>(null);

  // Create or join on the server; if it worked (or you turn out to be in one already),
  // remember that suite so the whole app updates at once.
  const remember = (result: SuiteActionResult) => {
    const suite = result.ok || result.reason === 'alreadyInSuite' ? result.suite : null;
    if (suite && userId) setFound({ userId, suite });
    return result;
  };
  const createSuite = async (name: string) => remember(await createOnServer(name));
  const joinSuite = async (code: string) => remember(await joinOnServer(code));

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
  const suite: Suite = savedSuite ? { name: savedSuite.name, code: savedSuite.code } : NO_SUITE;

  return (
    <SuiteContext value={{ suite, savedSuite, suiteChecked, createSuite, joinSuite }}>{children}</SuiteContext>
  );
}

export function useSuite() {
  const value = useContext(SuiteContext);
  if (!value) throw new Error('useSuite must be used inside <SuiteProvider>');
  return value;
}
