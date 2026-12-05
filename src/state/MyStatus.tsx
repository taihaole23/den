// Shared app state for ME (the person holding the phone): my profile and my status.
//
// Two hooks, so screens only re-draw when what they use changes:
//   useMyProfile()  → my name + colour (+ saving them). Changes rarely.
//   useMyStatus()   → my status, plus everything above. Changes every time my status does.
// The List tab, invite sheets and onboarding only need my name and colour, so they use
// useMyProfile() and don't re-draw (expensively, the List's every row) on each status change.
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
//
// My status is real too: it lives in the `statuses` table (src/lib/status.ts).
//   - It loads the same way as my profile: the device copy first, then the database.
//   - updateMyStatus() is "optimistic": the new status goes on screen straight away
//     (as `pending`), and the save happens in the background.
//       save worked  → pending is swapped for the row the server sent back, so the
//                      "since 8:40 pm" time is the server's, not this phone's
//       save failed  → pending is dropped, so my card and the centre button animate back
//                      to what I had, with an error buzz and a toast (shown by the tabs,
//                      src/app/(tabs)/_layout.tsx, since the status sheet has closed by then)
//   - extendMyStatus() is the "keep going for…" on the ran-out card: same status, new end time,
//     saved the same way.
//   - Change it twice quickly and the saves race. Each save gets a number, and only the
//     newest one decides what's on screen.
//   - Live updates (src/state/LiveUpdates.tsx): applyLiveStatus() takes my row when it changes
//     somewhere else (say, on my laptop), and refreshMyStatus() catches up after reconnecting.
//     The echo of my own save is no newer than what I already have, so it changes nothing.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import * as Haptics from 'expo-haptics';

import { useToast } from '../components/Toast';
import { me as initialMe } from '../data/mock';
import type { Person } from '../data/mock';
import { statusFromRow } from '../lib/members';
import type { SavedStatus } from '../lib/members';
import type { LiveStatusRow } from '../lib/realtime';
import { fetchMyProfile, readCachedProfile, saveMyProfile } from '../lib/profile';
import type { Profile, SaveResult } from '../lib/profile';
import { endsAtFor, fetchMyStatus, readCachedStatus, saveMyStatus, writeCachedStatus } from '../lib/status';
import { describeStatus, saveFailedLine } from '../lib/statusCopy';
import type { DurationKey, StatusView } from '../lib/statusCopy';
import { useNow } from '../lib/useNow';
import type { StatusKey } from '../theme';
import { useSession } from './Session';

type StatusUpdate = {
  status: StatusKey;
  duration: DurationKey;
  until?: Date; // only for Custom: the end time picked in the sheet
  letSuiteKnow: boolean;
};

type MyStatusState = {
  me: Person; // my name + colour (+ status key and line, for screens that just want those)
  myStatus: SavedStatus | null; // what's on screen: pending if a save is on its way, else the saved one
  myView: StatusView; // what it means right now: current / expired / none (see describeStatus)
  myCheckIn: boolean; // an "until I change" status over a day old: my card asks "still home?" (only I see this)
  savedProfile: Profile | null; // what's in the database (null = none, or not checked yet)
  profileChecked: boolean; // have we looked yet, for whoever is signed in now?
  duration: DurationKey; // remembered so the picker opens on what I chose last time
  letSuiteKnow: boolean;
  updateMyStatus: (update: StatusUpdate) => void;
  extendMyStatus: (until: Date | null) => void; // same status, new end time ("keep going…"); null = until I change
  updateProfile: (update: Profile) => Promise<SaveResult>; // name + colour, from onboarding
  statusToast: ReturnType<typeof useToast>['current']; // "couldn't reach den…", drawn by the tabs
  hideStatusToast: () => void;
  applyLiveStatus: (row: LiveStatusRow) => void; // my row changed somewhere else (live updates)
  refreshMyStatus: () => Promise<void>; // ask the database again (after reconnecting)
};

// Whose it is, so a different person signing in never sees it (same idea as `found` below).
type StatusFound = { userId: string; status: SavedStatus | null };
type Pending = { userId: string; saveId: number; status: SavedStatus };

// An "until I change" status never runs out, but after this long my own card checks in.
const CHECK_IN_AFTER_HOURS = 24;

const isNewer = (a: SavedStatus, b: SavedStatus) => new Date(a.updatedAt) > new Date(b.updatedAt);

// What the database just said, unless what we already have for this person is newer.
const keepNewest = (prev: StatusFound | null, userId: string, next: SavedStatus | null): StatusFound =>
  prev?.userId === userId && prev.status && (!next || !isNewer(next, prev.status)) ? prev : { userId, status: next };

const MyStatusContext = createContext<MyStatusState | null>(null);

// Just who I am: no status. (`id` is the stand-in the fake list data uses for "me".)
export type MyProfileView = Pick<Person, 'id' | 'name' | 'color'>;
type MyProfileState = Pick<MyStatusState, 'savedProfile' | 'profileChecked' | 'updateProfile'> & {
  me: MyProfileView;
};
const MyProfileContext = createContext<MyProfileState | null>(null);

export function MyStatusProvider({ children }: { children: ReactNode }) {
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

  // ─── My status ───
  const [statusFound, setStatusFound] = useState<StatusFound | null>(null); // last thing the database told us
  const [pending, setPending] = useState<Pending | null>(null); // shown while a save is on its way
  const lastSaveId = useRef(0);
  const toast = useToast();
  const now = useNow(); // ticks once a minute, so my status can run out on its own

  const saved = statusFound?.userId === userId ? statusFound.status : null;
  const myStatus = pending?.userId === userId ? pending.status : saved;
  const myView = describeStatus(myStatus, now);
  const myCheckIn =
    myView.kind === 'current' &&
    myView.openSince !== undefined &&
    now.getTime() - myView.openSince.getTime() >= CHECK_IN_AFTER_HOURS * 3_600_000;

  // What the app draws for me: my real name and colour once we have them, plus my status.
  const me: Person = {
    ...initialMe,
    ...(savedProfile ?? {}),
    status: myStatus?.key ?? 'home', // ('home' is only a stand-in: check myView.kind for "none")
    note: myView.line,
  };

  const updateMyStatus = ({ status, duration, until, letSuiteKnow }: StatusUpdate) => {
    setDuration(duration);
    setLetSuiteKnow(letSuiteKnow); // does nothing yet: pings come later
    saveStatus(status, until ? until.toISOString() : endsAtFor(duration));
  };

  // "keep going for 1 hour": the same status, ending at `until` (null = until I change, which
  // also restarts the day-old check-in's clock). Same instant save + rollback.
  const extendMyStatus = (until: Date | null) => {
    if (!myStatus) return;
    setDuration(until ? 'custom' : 'open'); // so the sheet opens on what I picked here
    saveStatus(myStatus.key, until ? until.toISOString() : null);
  };

  const saveStatus = async (key: StatusKey, endsAt: string | null) => {
    if (!userId) return;
    const forUser = userId;
    const kept = describeStatus(saved, new Date()); // what goes back on screen if this fails
    lastSaveId.current += 1;
    const saveId = lastSaveId.current;

    // 1. On screen right away. (This phone's time stands in until the server's comes back.)
    setPending({ userId: forUser, saveId, status: { key, endsAt, note: null, updatedAt: new Date().toISOString() } });

    // 2. Save in the background.
    const result = await saveMyStatus(key, endsAt);

    // 3. Worked? Remember the server's copy, unless an even newer one has already arrived.
    if (result.ok) {
      setStatusFound((prev) =>
        prev?.userId === forUser && prev.status && isNewer(prev.status, result.status)
          ? prev
          : { userId: forUser, status: result.status }
      );
    }

    // A newer change was made while this one was saving? That one decides what shows.
    if (lastSaveId.current !== saveId) return;
    setPending(null); // worked → the server's copy shows. Failed → back to what I had.

    if (!result.ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      toast.show(saveFailedLine(kept, result.reason));
    }
  };

  // My row, as it arrived live. (A status is never removed, so `next` is always a real one.)
  const applyLiveStatus = (row: LiveStatusRow) => {
    if (!userId || row.user_id !== userId) return;
    const forUser = userId;
    setStatusFound((prev) => keepNewest(prev, forUser, statusFromRow(row)));
  };

  const refreshMyStatus = async () => {
    if (!userId) return;
    const forUser = userId;
    const result = await fetchMyStatus();
    if (result.ok) setStatusFound((prev) => keepNewest(prev, forUser, result.status));
  };

  // Keep the device copy in step with live changes (fetches and saves save their own copy too).
  useEffect(() => {
    if (statusFound) writeCachedStatus(statusFound.userId, statusFound.status);
  }, [statusFound]);

  const updateProfile = useCallback(
    async ({ name, color }: Profile) => {
      const result = await saveMyProfile({ name, color });
      if (result.ok && userId) setFound({ userId, profile: { name: name.trim(), color } }); // failed? keep the old one
      return result;
    },
    [userId]
  );

  // The profile-only box. useMemo keeps it the very same object until the profile
  // really changes, so screens reading it aren't re-drawn by status changes.
  const profileValue = useMemo<MyProfileState>(
    () => ({
      me: { id: initialMe.id, name: savedProfile?.name ?? initialMe.name, color: savedProfile?.color ?? initialMe.color },
      savedProfile,
      profileChecked,
      updateProfile,
    }),
    [savedProfile, profileChecked, updateProfile]
  );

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

  // Same again for my status: device copy first, then the database.
  useEffect(() => {
    if (!userId) return;
    let current = true;

    readCachedStatus(userId).then((cached) => {
      if (!current) return;
      if (cached) setStatusFound({ userId, status: cached });
      fetchMyStatus().then((result) => {
        if (!current) return;
        if (result.ok) {
          // Unless a save I just made is newer than what this fetch saw.
          setStatusFound((prev) =>
            prev?.userId === userId && prev.status && result.status && isNewer(prev.status, result.status)
              ? prev
              : { userId, status: result.status }
          );
        }
        // Failed (offline)? Keep the device copy, if there was one.
      });
    });

    return () => {
      current = false;
    };
  }, [userId]);

  return (
    <MyProfileContext value={profileValue}>
      <MyStatusContext
        value={{
          me,
          myStatus,
          myView,
          myCheckIn,
          savedProfile,
          profileChecked,
          duration,
          letSuiteKnow,
          updateMyStatus,
          extendMyStatus,
          updateProfile,
          statusToast: toast.current,
          hideStatusToast: toast.hide,
          applyLiveStatus,
          refreshMyStatus,
        }}
      >
        {children}
      </MyStatusContext>
    </MyProfileContext>
  );
}

export function useMyProfile() {
  const value = useContext(MyProfileContext);
  if (!value) throw new Error('useMyProfile must be used inside <MyStatusProvider>');
  return value;
}

export function useMyStatus() {
  const value = useContext(MyStatusContext);
  if (!value) throw new Error('useMyStatus must be used inside <MyStatusProvider>');
  return value;
}
