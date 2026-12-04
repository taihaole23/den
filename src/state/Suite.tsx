// Shared app state for the suite itself: its name and invite code.
//
// Works just like MyStatus.tsx: <SuiteProvider> sits at the top of the app,
// and any screen calls useSuite() to read it.
//   - Home shows the name under "who's home."
//   - The invite screens show the name, code and QR.
//   - "name your suite." (onboarding) calls startSuite() to set the name.
//
// Later, with a backend, startSuite() is where we'll create the suite on the
// server and get back a real, unique code. For now the code stays the fake one.

import { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';

import { suite as initialSuite } from '../data/mock';
import type { Suite } from '../data/mock';

type SuiteState = {
  suite: Suite;
  startSuite: (name: string) => void;
};

const SuiteContext = createContext<SuiteState | null>(null);

export function SuiteProvider({ children }: { children: ReactNode }) {
  const [suite, setSuite] = useState<Suite>(initialSuite);

  const startSuite = (name: string) => {
    setSuite((prev) => ({ ...prev, name: name.trim() }));
  };

  return <SuiteContext value={{ suite, startSuite }}>{children}</SuiteContext>;
}

export function useSuite() {
  const value = useContext(SuiteContext);
  if (!value) throw new Error('useSuite must be used inside <SuiteProvider>');
  return value;
}
