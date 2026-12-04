// Shared app state for MY status (the person holding the phone).
//
// How it works (React Context):
//   - <MyStatusProvider> sits at the very top of the app (in src/app/_layout.tsx)
//     and keeps my status in useState.
//   - Any screen calls useMyStatus() to read it, or updateMyStatus() to change it.
//   - When it changes, React re-draws everything that reads it: the home card,
//     the centre button in the island, and so on.
//
// Later, when we add a backend, updateMyStatus() is where we'll also send the
// new status to the server. Screens won't need to change.

import { createContext, useContext, useState } from 'react';
import type { ReactNode } from 'react';

import { me as initialMe } from '../data/mock';
import type { Person } from '../data/mock';
import { noteFor } from '../lib/statusCopy';
import type { DurationKey } from '../lib/statusCopy';
import type { StatusKey } from '../theme';

type StatusUpdate = {
  status: StatusKey;
  duration: DurationKey;
  letSuiteKnow: boolean;
};

type ProfileUpdate = Pick<Person, 'name' | 'color'>;

type MyStatusState = {
  me: Person;
  duration: DurationKey; // remembered so the picker opens on what I chose last time
  letSuiteKnow: boolean;
  updateMyStatus: (update: StatusUpdate) => void;
  updateProfile: (update: ProfileUpdate) => void; // name + colour, from onboarding
};

const MyStatusContext = createContext<MyStatusState | null>(null);

export function MyStatusProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Person>(initialMe);
  const [duration, setDuration] = useState<DurationKey>('1h');
  const [letSuiteKnow, setLetSuiteKnow] = useState(true);

  const updateMyStatus = ({ status, duration, letSuiteKnow }: StatusUpdate) => {
    setMe((prev) => ({ ...prev, status, note: noteFor(duration) }));
    setDuration(duration);
    setLetSuiteKnow(letSuiteKnow); // does nothing yet: no backend to ping roommates with
  };

  const updateProfile = ({ name, color }: ProfileUpdate) => {
    setMe((prev) => ({ ...prev, name: name.trim(), color }));
  };

  return (
    <MyStatusContext value={{ me, duration, letSuiteKnow, updateMyStatus, updateProfile }}>
      {children}
    </MyStatusContext>
  );
}

export function useMyStatus() {
  const value = useContext(MyStatusContext);
  if (!value) throw new Error('useMyStatus must be used inside <MyStatusProvider>');
  return value;
}
