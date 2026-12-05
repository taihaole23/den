// Shared app state for MY status (the person holding the phone).
//
// How it works (React Context):
//   - <MyStatusProvider> sits at the very top of the app (in src/app/_layout.tsx)
//     and keeps my status in useState.
//   - Any screen calls useMyStatus() to read it, or updateMyStatus() to change it.
//   - When it changes, React re-draws everything that reads it: the home card,
//     the centre button in the island, and so on.
//
// My profile (name + colour) is real now: it lives in Supabase (src/lib/profile.ts).
//   - When the app opens, the copy saved on this device is shown first (instantly),
//     and nothing is drawn until that's done, so you never see a placeholder name.
//     Then loadProfile() quietly checks the database for anything newer.
//   - loadProfile() also runs right after signing in.
//   - updateProfile() saves it, and only changes what Home shows if the save worked.
// My status is still pretend (Step 8 makes it real). Screens won't need to change.

import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { me as initialMe } from '../data/mock';
import type { Person } from '../data/mock';
import { fetchMyProfile, readCachedProfile, saveMyProfile } from '../lib/profile';
import type { FetchResult, Profile, SaveResult } from '../lib/profile';
import { noteFor } from '../lib/statusCopy';
import type { DurationKey } from '../lib/statusCopy';
import type { StatusKey } from '../theme';

type StatusUpdate = {
  status: StatusKey;
  duration: DurationKey;
  letSuiteKnow: boolean;
};

type MyStatusState = {
  me: Person;
  savedProfile: Profile | null; // what's in the database (null = not loaded, or none yet)
  duration: DurationKey; // remembered so the picker opens on what I chose last time
  letSuiteKnow: boolean;
  updateMyStatus: (update: StatusUpdate) => void;
  loadProfile: () => Promise<FetchResult>;
  updateProfile: (update: Profile) => Promise<SaveResult>; // name + colour, from onboarding
};

const MyStatusContext = createContext<MyStatusState | null>(null);

export function MyStatusProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Person>(initialMe);
  const [savedProfile, setSavedProfile] = useState<Profile | null>(null);
  const [duration, setDuration] = useState<DurationKey>('1h');
  const [letSuiteKnow, setLetSuiteKnow] = useState(true);
  const [ready, setReady] = useState(false); // has the on-device copy been read yet?

  const updateMyStatus = ({ status, duration, letSuiteKnow }: StatusUpdate) => {
    setMe((prev) => ({ ...prev, status, note: noteFor(duration) }));
    setDuration(duration);
    setLetSuiteKnow(letSuiteKnow); // does nothing yet: no backend to ping roommates with
  };

  // Put a profile on screen (Home card, island, etc.) and remember it's the saved one.
  const showProfile = (profile: Profile) => {
    setSavedProfile(profile);
    setMe((prev) => ({ ...prev, name: profile.name, color: profile.color }));
  };

  const loadProfile = async () => {
    const result = await fetchMyProfile();
    if (result.ok && result.profile) showProfile(result.profile);
    return result;
  };

  const updateProfile = async ({ name, color }: Profile) => {
    const result = await saveMyProfile({ name, color });
    if (result.ok) showProfile({ name: name.trim(), color }); // failed? keep showing the old one
    return result;
  };

  // When the app opens: show the on-device copy (fast), then check the database (slower).
  // If I'm signed out, both simply find nothing and the placeholder stays.
  useEffect(() => {
    readCachedProfile().then((cached) => {
      if (cached) showProfile(cached);
      setReady(true);
      loadProfile();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on open
  }, []);

  // Like waiting for the font: draw nothing for the few milliseconds it takes to read
  // the copy, so the screen never flashes the placeholder name first.
  if (!ready) return null;

  return (
    <MyStatusContext
      value={{ me, savedProfile, duration, letSuiteKnow, updateMyStatus, loadProfile, updateProfile }}
    >
      {children}
    </MyStatusContext>
  );
}

export function useMyStatus() {
  const value = useContext(MyStatusContext);
  if (!value) throw new Error('useMyStatus must be used inside <MyStatusProvider>');
  return value;
}
