// Shared app state for ME (the person holding the phone): my profile and my status.
//
// Two hooks, so screens only re-draw when what they use changes:
//   useMyProfile()  → my name, colour and avatar emoji (+ saving them). Changes rarely.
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
//     (Onboarding uses it: Continue has to know it worked before moving on.)
//   - editProfile() is the Settings → Profile page's save, and works like a status change:
//     optimistic. The new name / colour shows everywhere straight away (`pendingProfile`),
//     the save runs in the background, and if it fails the old one comes back. Saves run one
//     at a time, in order, so the database always ends up with the last thing you picked.
//   - applyLiveProfile() takes my profile when it changes somewhere else (another device),
//     or the echo of my own save. Each version has the server's `updatedAt`, so a late,
//     older echo never replaces a newer version.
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
//   - "Let the suite know" is saved with each change (statuses.let_suite_know). The database
//     decides whether that change pings the suite (supabase/migrations/0018_ping_queue.sql):
//     only a NEW status with the toggle on does; "keep going" never does, so it doesn't send it.
//   - Change it twice quickly and the saves race. Each save gets a number, and only the
//     newest one decides what's on screen.
//   - Live updates (src/state/LiveUpdates.tsx): applyLiveStatus() takes my row when it changes
//     somewhere else (say, on my laptop), and refreshMyStatus() catches up after reconnecting.
//     The echo of my own save is no newer than what I already have, so it changes nothing.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import * as Haptics from '../lib/haptics';

import { useToast } from '../components/Toast';
import { me as initialMe } from '../data/mock';
import type { Person } from '../data/mock';
import { statusFromRow } from '../lib/members';
import type { SavedStatus } from '../lib/members';
import type { LiveStatusRow } from '../lib/realtime';
import {
  fetchMyProfile,
  isNewerProfile,
  profileFromRow,
  readCachedProfile,
  saveMyProfile,
  writeCachedProfile,
} from '../lib/profile';
import type { Profile, ProfileProblem, ProfileRow, ProfileUpdate, SavedProfile, SaveResult } from '../lib/profile';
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

// What editProfile() hands back. `latest` = no newer edit was made while this one saved (only
// the latest one should show "saved" or a problem). Failed → `kept` is what's showing again.
export type EditResult =
  | { ok: true; latest: boolean }
  | { ok: false; reason: ProfileProblem; latest: boolean; kept: Profile | null };

type MyStatusState = {
  me: Person; // my name + colour (+ status key and line, for screens that just want those)
  myStatus: SavedStatus | null; // what's on screen: pending if a save is on its way, else the saved one
  myView: StatusView; // what it means right now: current / expired / none (see describeStatus)
  myCheckIn: boolean; // an "until I change" status over a day old: my card asks "still home?" (only I see this)
  savedProfile: SavedProfile | null; // what's in the database (null = none, or not checked yet)
  profileChecked: boolean; // have we looked yet, for whoever is signed in now?
  duration: DurationKey; // remembered so the picker opens on what I chose last time
  letSuiteKnow: boolean;
  updateMyStatus: (update: StatusUpdate) => void;
  extendMyStatus: (until: Date | null) => void; // same status, new end time ("keep going…"); null = until I change
  updateProfile: (update: ProfileUpdate) => Promise<SaveResult>; // name + colour, from onboarding
  editProfile: (update: Profile) => Promise<EditResult>; // name + colour + emoji, from Settings (optimistic)
  applyLiveProfile: (row: ProfileRow) => void; // my profile changed somewhere else (live updates)
  statusToast: ReturnType<typeof useToast>['current']; // "couldn't reach den…", drawn by the tabs
  hideStatusToast: () => void;
  applyLiveStatus: (row: LiveStatusRow) => void; // my row changed somewhere else (live updates)
  refreshMyStatus: () => Promise<void>; // ask the database again (after reconnecting)
};

// Whose it is, so a different person signing in never sees it (same idea as `found` below).
type StatusFound = { userId: string; status: SavedStatus | null };
type Pending = { userId: string; saveId: number; status: SavedStatus };
type ProfileFound = { userId: string; profile: SavedProfile | null };
type PendingProfile = { userId: string; saveId: number; profile: Profile };

// `next`, unless what we already have for this person is newer (a late live echo, say).
const keepNewestProfile = (prev: ProfileFound | null, userId: string, next: SavedProfile): ProfileFound =>
  prev?.userId === userId && prev.profile && !isNewerProfile(next, prev.profile) ? prev : { userId, profile: next };

// An "until I change" status never runs out, but after this long my own card checks in.
const CHECK_IN_AFTER_HOURS = 24;

const isNewer = (a: SavedStatus, b: SavedStatus) => new Date(a.updatedAt) > new Date(b.updatedAt);

// What the database just said, unless what we already have for this person is newer.
const keepNewest = (prev: StatusFound | null, userId: string, next: SavedStatus | null): StatusFound =>
  prev?.userId === userId && prev.status && (!next || !isNewer(next, prev.status)) ? prev : { userId, status: next };

const MyStatusContext = createContext<MyStatusState | null>(null);

// Just who I am: no status. (`id` is the stand-in the fake list data uses for "me".)
export type MyProfileView = Pick<Person, 'id' | 'name' | 'color' | 'emoji' | 'photo'>;
type MyProfileState = Pick<MyStatusState, 'savedProfile' | 'profileChecked' | 'updateProfile' | 'editProfile'> & {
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
  const [found, setFound] = useState<ProfileFound | null>(null);
  const mine = found !== null && found.userId === userId;
  const savedProfile = mine ? found.profile : null;
  const profileChecked = !userId || mine;

  // An edit from the Profile page that's still saving: shown everywhere until it's done.
  const [pendingProfile, setPendingProfile] = useState<PendingProfile | null>(null);
  const lastProfileSaveId = useRef(0);
  const profileQueue = useRef<Promise<unknown>>(Promise.resolve()); // saves wait their turn here
  const shownProfile: Profile | null = pendingProfile?.userId === userId ? pendingProfile.profile : savedProfile;
  // The latest `found`, for code that runs after an await (between re-draws).
  const foundRef = useRef(found);
  useEffect(() => {
    foundRef.current = found;
  });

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
    ...(shownProfile
      ? { name: shownProfile.name, color: shownProfile.color, emoji: shownProfile.emoji, photo: shownProfile.photo }
      : {}),
    status: myStatus?.key ?? 'home', // ('home' is only a stand-in: check myView.kind for "none")
    note: myView.line,
  };

  const updateMyStatus = ({ status, duration, until, letSuiteKnow }: StatusUpdate) => {
    setDuration(duration);
    setLetSuiteKnow(letSuiteKnow); // so the sheet opens on what I picked last time (this session)
    saveStatus(status, until ? until.toISOString() : endsAtFor(duration), letSuiteKnow);
  };

  // "keep going for 1 hour": the same status, ending at `until` (null = until I change, which
  // also restarts the day-old check-in's clock). Same instant save + rollback.
  const extendMyStatus = (until: Date | null) => {
    if (!myStatus) return;
    setDuration(until ? 'custom' : 'open'); // so the sheet opens on what I picked here
    saveStatus(myStatus.key, until ? until.toISOString() : null);
  };

  const saveStatus = async (key: StatusKey, endsAt: string | null, letSuiteKnow?: boolean) => {
    if (!userId) return;
    const forUser = userId;
    const kept = describeStatus(saved, new Date()); // what goes back on screen if this fails
    lastSaveId.current += 1;
    const saveId = lastSaveId.current;

    // 1. On screen right away. (This phone's time stands in until the server's comes back.)
    setPending({ userId: forUser, saveId, status: { key, endsAt, note: null, updatedAt: new Date().toISOString() } });

    // 2. Save in the background.
    const result = await saveMyStatus(key, endsAt, letSuiteKnow);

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
    async ({ name, color, emoji, photo }: ProfileUpdate) => {
      const result = await saveMyProfile({ name, color, emoji, photo });
      if (result.ok && userId) {
        const forUser = userId;
        setFound((prev) => keepNewestProfile(prev, forUser, result.profile)); // failed? keep the old one
      }
      return result;
    },
    [userId]
  );

  // The Profile page's save: on screen at once, saved in the background, rolled back if it fails.
  const editProfile = useCallback(
    async ({ name, color, emoji, photo }: Profile): Promise<EditResult> => {
      if (!userId) return { ok: false, reason: 'signedOut', latest: true, kept: null };
      const forUser = userId;
      const next = { name: name.trim(), color, emoji, photo };
      lastProfileSaveId.current += 1;
      const saveId = lastProfileSaveId.current;

      // 1. On screen right away: the big avatar, my row, Home, the island…
      setPendingProfile({ userId: forUser, saveId, profile: next });

      // 2. Save, after any save that's already on its way (so they reach the server in order).
      const run = profileQueue.current
        .then(() => saveMyProfile(next))
        .catch((): SaveResult => ({ ok: false, reason: 'unknown' }));
      profileQueue.current = run;
      const result = await run;

      // 3. Worked → remember the server's copy. Only the newest edit decides what shows:
      //    worked → the saved copy shows; failed → back to the last saved one.
      if (result.ok) setFound((prev) => keepNewestProfile(prev, forUser, result.profile));
      const latest = lastProfileSaveId.current === saveId;
      if (latest) setPendingProfile(null);
      if (result.ok) return { ok: true, latest };
      const now = foundRef.current;
      return { ok: false, reason: result.reason, latest, kept: now?.userId === forUser ? now.profile : null };
    },
    [userId]
  );

  // My profile, as it arrived live (changed on another device, or the echo of my own save).
  const applyLiveProfile = (row: ProfileRow) => {
    if (!userId || row.id !== userId) return;
    const forUser = userId;
    setFound((prev) => keepNewestProfile(prev, forUser, profileFromRow(row)));
  };

  // Keep the device copy in step with live changes (fetches and saves save their own copy too).
  useEffect(() => {
    if (found?.profile) writeCachedProfile(found.userId, found.profile);
  }, [found]);

  // The profile-only box. useMemo keeps it the very same object until the profile
  // really changes, so screens reading it aren't re-drawn by status changes.
  const profileValue = useMemo<MyProfileState>(
    () => ({
      me: {
        id: initialMe.id,
        name: shownProfile?.name ?? initialMe.name,
        color: shownProfile?.color ?? initialMe.color,
        emoji: shownProfile?.emoji ?? null,
        photo: shownProfile?.photo ?? null,
      },
      savedProfile,
      profileChecked,
      updateProfile,
      editProfile,
    }),
    [shownProfile, savedProfile, profileChecked, updateProfile, editProfile]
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
        // (Unless an edit saved while this was on its way is newer.)
        if (result.ok) setFound((prev) => (result.profile ? keepNewestProfile(prev, userId, result.profile) : { userId, profile: null }));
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
          editProfile,
          applyLiveProfile,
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
