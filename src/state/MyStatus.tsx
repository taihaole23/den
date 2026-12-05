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
//   - Whenever someone signs in (or the app opens signed in), the copy saved on this
//     device is shown first (instantly), then the database is checked for anything newer.
//   - `profileChecked` says whether that's happened yet for the person signed in now.
//     The app waits for it before deciding where to go (src/state/startRoute.ts), so
//     you never see a placeholder name.
//   - Signing out (or a different person signing in) starts over from blank.
//   - updateProfile() saves it, and only changes what Home shows if the save worked.
// My status is still pretend (Step 8 makes it real). Screens won't need to change.

import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { me as initialMe } from '../data/mock';
import type { Person } from '../data/mock';
import { fetchMyProfile, readCachedProfile, saveMyProfile } from '../lib/profile';
import type { Profile, SaveResult } from '../lib/profile';
import { noteFor } from '../lib/statusCopy';
import type { DurationKey } from '../lib/statusCopy';
import type { StatusKey } from '../theme';
import { useSession } from './Session';

type StatusUpdate = {
  status: StatusKey;
  duration: DurationKey;
  letSuiteKnow: boolean;
};

type MyStatusState = {
  me: Person;
  savedProfile: Profile | null; // what's in the database (null = none, or not checked yet)
  profileChecked: boolean; // have we looked yet, for whoever is signed in now?
  duration: DurationKey; // remembered so the picker opens on what I chose last time
  letSuiteKnow: boolean;
  updateMyStatus: (update: StatusUpdate) => void;
  updateProfile: (update: Profile) => Promise<SaveResult>; // name + colour, from onboarding
};

const MyStatusContext = createContext<MyStatusState | null>(null);

export function MyStatusProvider({ children }: { children: ReactNode }) {
  const [myStatus, setMyStatus] = useState<Person>(initialMe); // status + note (name/colour come from the profile)
  const [duration, setDuration] = useState<DurationKey>('1h');
  const [letSuiteKnow, setLetSuiteKnow] = useState(true);
  const { userId } = useSession();
  // What we found, tagged with whose it is. If someone else is signed in now, it doesn't
  // count: so a new sign-in is "not checked yet" straight away, and never sees the last
  // person's name. (Same idea in Suite.tsx.)
  const [found, setFound] = useState<{ userId: string; profile: Profile | null } | null>(null);
  const mine = found !== null && found.userId === userId;
  const savedProfile = mine ? found.profile : null;
  const profileChecked = !userId || mine;

  // What the app draws for me: my status, with my real name and colour once we have them.
  const me: Person = savedProfile ? { ...myStatus, name: savedProfile.name, color: savedProfile.color } : myStatus;

  const updateMyStatus = ({ status, duration, letSuiteKnow }: StatusUpdate) => {
    setMyStatus((prev) => ({ ...prev, status, note: noteFor(duration) }));
    setDuration(duration);
    setLetSuiteKnow(letSuiteKnow); // does nothing yet: no backend to ping roommates with
  };

  const updateProfile = async ({ name, color }: Profile) => {
    const result = await saveMyProfile({ name, color });
    if (result.ok && userId) setFound({ userId, profile: { name: name.trim(), color } }); // failed? keep the old one
    return result;
  };

  // Each time the signed-in person changes (app opens, sign in, sign out):
  // show the on-device copy (fast), then check the database (slower).
  useEffect(() => {
    if (!userId) return; // signed out: nothing to look for
    let current = true; // false once this person is no longer the signed-in one

    readCachedProfile(userId).then((cached) => {
      if (!current) return;
      if (cached) setFound({ userId, profile: cached }); // good enough to go on
      fetchMyProfile().then((result) => {
        if (!current) return;
        if (result.ok) setFound({ userId, profile: result.profile });
        // Failed (offline)? Keep whatever the copy said. With no copy either, the app
        // asks for a profile, and saving it will say if it's still offline.
        else setFound((prev) => (prev?.userId === userId ? prev : { userId, profile: null }));
      });
    });

    return () => {
      current = false;
    };
  }, [userId]);

  return (
    <MyStatusContext
      value={{ me, savedProfile, profileChecked, duration, letSuiteKnow, updateMyStatus, updateProfile }}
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
