// Shared app state for my suite: its name, invite code, and the people in it (real, from Supabase).
//
// Works just like MyStatus.tsx: <SuiteProvider> sits at the top of the app,
// and any screen calls useSuite() to read it.
//   - Home shows the name under "who's home.", and everyone in `members`.
//   - The invite screens show the name, code, QR and who's in already.
//   - "name your suite." calls createSuite(); "find your suite." calls joinSuite().
//     When either works, the app knows straight away (no reload), so it lets you in.
//   - Pull-to-refresh on Home calls refreshMembers().
//   - Settings → "Leave suite" calls leaveSuite(). Once the database says yes, the suite is
//     forgotten here too, and the tabs (src/app/(tabs)/_layout.tsx) send you to Find your suite.
//   - Owner only: the roommate screen calls removeMember(), the Invite sheet calls resetCode(),
//     the Map's home picker calls setHome(), Settings calls renameSuite(). Everyone gets the new
//     home spot or name live: it's a change to the suite's row, which LiveUpdates.tsx already
//     listens for (→ recheckSuite).
//     Someone just removed is also kept in `farewells` for a moment, so Home can still draw
//     their row while it turns to dust; Home calls endFarewell() when the dust has settled.
//   - Everyone else sees the dust too: when a live update says someone left or was removed,
//     applyMembersChanged() fetches the members, and anyone missing from the fresh list
//     becomes a farewell.
//
// Being removed by the owner: the suite is forgotten the same way as leaving, and
// `removedFrom` holds the suite's name, so Find your suite can say "You were removed from …".
// Three ways we find out:
//   - live: the "you were removed" note arrives (LiveUpdates.tsx → applyRemoval)
//     (A note about someone ELSE in my suite → fetch the members, so they drop off Home.)
//   - the live channel reconnects or is refused (LiveUpdates.tsx → recheckSuite)
//   - the app opens, and the suite the device remembered is gone (the start-up effect below)
// In the last two, the note is read to tell "removed" apart from "left on another device".
//
// `savedSuite` is the suite I'm in, or null if I'm not in one. It loads the same way as
// my profile: the on-device copy first, then the database, each time the signed-in person
// changes. `suiteChecked` says whether that's happened yet; the app waits for it before
// deciding where to go (src/state/startRoute.ts).
//
// `members` loads the same way, each time the suite changes: the device copy first (so Home
// draws instantly), then the database. It's null only until the very first load has something
// to show, which is when Home shows its shimmer rows.
//
// Live updates (src/state/LiveUpdates.tsx) call applyLiveStatus() when a roommate's status
// changes: just that person's status is swapped, so their pill morphs in place. Someone we
// don't know yet (they've just joined) → the members are fetched again.
// A roommate changes their name, colour or emoji → applyLiveProfile() swaps it in (Home, the list's
// "added by", the Map…). Someone we don't know → ignored (joining brings their profile anyway).
// Someone joins or leaves → LiveUpdates.tsx hears my suite's row change and calls
// refreshMembers() (and recheckSuite(), for the code).

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import type { Suite } from '../data/mock';
import { fetchSuiteMembers, isNewerStatus, readCachedMembers, statusFromRow, writeCachedMembers } from '../lib/members';
import type { Member } from '../lib/members';
import {
  createSuite as createOnServer,
  fetchMyRemoval,
  fetchMySuite,
  forgetSuiteOnDevice,
  joinSuite as joinOnServer,
  leaveSuite as leaveOnServer,
  readCachedSuite,
  removeMember as removeOnServer,
  renameSuite as renameOnServer,
  removalFromRow,
  resetSuiteCode,
  setSuiteHome,
  writeCachedSuite,
} from '../lib/suite';
import type {
  HomeResult,
  LeaveResult,
  MySuite,
  NewCodeResult,
  RemoveResult,
  RenameResult,
  SuiteActionResult,
} from '../lib/suite';
import type { LngLat } from '../data/mockMap';
import type { LiveRemovalRow, LiveStatusRow } from '../lib/realtime';
import type { ProfileRow } from '../lib/profile';
import type { AvatarColorKey } from '../theme';
import { useSession } from './Session';

// Someone who just left or was removed, still drawn on Home until their row has turned to dust.
// `index` = where they were in `members`, so the row goes back in the same spot.
export type Farewell = { member: Member; index: number };

// What screens draw if there's no suite. They're only shown once you're in one,
// so this should never really appear.
const NO_SUITE: Suite = { name: 'your suite', code: '' };

type SuiteState = {
  suite: Suite; // what the screens draw: my suite's name + code
  savedSuite: MySuite | null; // the real one (null = not in a suite, or not checked yet)
  suiteChecked: boolean; // have we looked yet, for whoever is signed in now?
  members: Member[] | null; // everyone in my suite, me included (null = nothing to show yet)
  membersFailed: boolean; // the last try to fetch them didn't work (offline etc.)
  refreshMembers: () => Promise<boolean>; // true if it worked
  createSuite: (name: string) => Promise<SuiteActionResult>;
  joinSuite: (code: string) => Promise<SuiteActionResult>;
  leaveSuite: () => Promise<LeaveResult>;
  removeMember: (personId: string) => Promise<RemoveResult>; // owner only
  resetCode: () => Promise<NewCodeResult>; // owner only
  setHome: (at: LngLat | null) => Promise<HomeResult>; // owner only: the Map's home spot
  renameSuite: (name: string) => Promise<RenameResult>; // owner only: Settings → Suite name
  farewells: Farewell[]; // just removed by me, row not gone from Home yet
  endFarewell: (personId: string) => void; // their row has turned to dust
  removedFrom: string | null; // the suite's name, if the owner just removed me (else null)
  applyLiveStatus: (row: LiveStatusRow) => void; // someone's status changed (live updates)
  applyRemoval: (row: LiveRemovalRow) => void; // the owner removed someone, maybe me (live updates)
  applyLiveProfile: (row: ProfileRow) => void; // someone changed their name, colour or emoji (live updates)
  applyMembersChanged: () => void; // someone joined or left (live updates): fetch, with dust for leavers
  recheckSuite: () => Promise<void>; // am I still in it, and is the code still the same?
};

// Members, tagged with whose and which suite they're for (same idea as `found` below).
type MembersFound = { userId: string; suiteId: string; members: Member[] | null; failed: boolean };

const SuiteContext = createContext<SuiteState | null>(null);

export function SuiteProvider({ children }: { children: ReactNode }) {
  const { userId } = useSession();
  // What we found, tagged with whose it is. If someone else is signed in now, it doesn't
  // count: so a new sign-in is "not checked yet" straight away, and never sees the last
  // person's suite. (Same idea in MyStatus.tsx.)
  const [found, setFound] = useState<{ userId: string; suite: MySuite | null } | null>(null);
  const [membersFound, setMembersFound] = useState<MembersFound | null>(null);
  // "You were removed from …", tagged with whose it is like everything else.
  const [removed, setRemoved] = useState<{ userId: string; suiteName: string } | null>(null);
  // Tagged with the suite, so a farewell never shows up in a different one.
  const [farewellsFound, setFarewellsFound] = useState<(Farewell & { suiteId: string })[]>([]);

  const mine = found !== null && found.userId === userId;
  const savedSuite = mine ? found.suite : null;
  const suiteChecked = !userId || mine;
  const suite: Suite = savedSuite ? { name: savedSuite.name, code: savedSuite.code } : NO_SUITE;
  const suiteId = savedSuite?.id ?? null;

  // Only counts if it's for the person signed in now, and the suite they're in now.
  const membersMine = membersFound !== null && membersFound.userId === userId && membersFound.suiteId === suiteId;
  const members = membersMine ? membersFound.members : null;
  const membersFailed = membersMine && membersFound.failed;
  const removedFrom = removed !== null && removed.userId === userId ? removed.suiteName : null;
  const farewells = farewellsFound.filter((f) => f.suiteId === suiteId);

  // Create or join on the server; if it worked (or you turn out to be in one already),
  // remember that suite so the whole app updates at once.
  const remember = (result: SuiteActionResult) => {
    const suite = result.ok || result.reason === 'alreadyInSuite' ? result.suite : null;
    if (suite && userId) {
      setFound({ userId, suite });
      setRemoved(null); // in a suite again: the notice has done its job
    }
    return result;
  };
  const createSuite = async (name: string) => remember(await createOnServer(name));
  const joinSuite = async (code: string) => remember(await joinOnServer(code));

  // Only forgets the suite if the database said yes. Failed? Nothing changes.
  const leaveSuite = async () => {
    const result = await leaveOnServer();
    if (result.ok && userId) {
      setFound({ userId, suite: null }); // "checked, and in no suite" → the tabs redirect
      setMembersFound(null);
    }
    return result;
  };

  // ─── Being removed ───
  // Out of the suite: forget it here and on the device. The tabs then send me to Find your
  // suite, which shows the notice if `suiteName` is given.
  const forgetSuite = async (forUser: string, suiteName: string | null) => {
    await forgetSuiteOnDevice(forUser);
    if (suiteName) setRemoved({ userId: forUser, suiteName });
    setFound((prev) => (prev?.userId === forUser ? { userId: forUser, suite: null } : prev));
    setMembersFound(null);
  };

  // The suite I remembered is gone. Removed, or did I leave from another device? The note
  // decides: it has to be for that suite, and newer than when I joined it (so an old removal,
  // followed by rejoining and then leaving, doesn't count). Gives back the suite's name or null.
  const removedName = async (forUser: string, lastSuite: MySuite): Promise<string | null> => {
    const removal = await fetchMyRemoval();
    if (removal?.suiteId !== lastSuite.id) return null;
    const meThere = (await readCachedMembers(forUser, lastSuite.id))?.find((m) => m.id === forUser);
    if (meThere && Date.parse(removal.removedAt) < Date.parse(meThere.joinedAt)) return null;
    return removal.suiteName;
  };

  // A note arrived live: it's fresh, so no need to double-check the date.
  //   About me      → I'm out: forget the suite, show the notice.
  //   About someone → they're out: fetch everyone again (they drop off Home, and the
  //                   suite's new code comes along with recheckSuite).
  const applyRemoval = (row: LiveRemovalRow) => {
    if (!userId || !suiteId) return;
    const removal = removalFromRow(row);
    if (removal.suiteId !== suiteId) return; // about another suite (can't really happen: filtered)
    if (row.user_id === userId) {
      forgetSuite(userId, removal.suiteName);
      return;
    }
    applyMembersChanged();
    recheckSuite();
  };

  // Ask the database what suite I'm in now. Still the same one → keep it, with the newest code
  // (the owner may have made a new one). None → I'm out: removed, or left elsewhere.
  // Offline or another problem → change nothing.
  const recheckSuite = async () => {
    if (!userId || !savedSuite) return;
    const forUser = userId;
    const lastSuite = savedSuite;
    const result = await fetchMySuite();
    if (!result.ok) return;
    if (result.suite) {
      const fresh = result.suite;
      setFound((prev) => (prev?.userId === forUser ? { userId: forUser, suite: fresh } : prev));
      return;
    }
    await forgetSuite(forUser, await removedName(forUser, lastSuite));
  };

  // ─── Owner buttons ───
  // Remove: once the database says yes, they disappear from my list straight away (into
  // `farewells`, for Home's dust), then everyone (and the suite's brand-new code) is fetched again.
  const removeMember = async (personId: string) => {
    const result = await removeOnServer(personId);
    if (result.ok || result.reason === 'notInSuite') {
      if (userId && suiteId) {
        const forUser = userId;
        const forSuite = suiteId;
        const index = membersRef.current?.findIndex((m) => m.id === personId) ?? -1;
        const member = membersRef.current?.[index];
        if (member) {
          setFarewellsFound((prev) => [
            ...prev.filter((f) => f.member.id !== personId),
            { member, index, suiteId: forSuite },
          ]);
        }
        setMembersFound((prev) =>
          prev?.userId === forUser && prev.suiteId === forSuite && prev.members
            ? { ...prev, members: prev.members.filter((m) => m.id !== personId) }
            : prev
        );
      }
      refreshMembers();
      recheckSuite();
    }
    return result;
  };

  const endFarewell = (personId: string) =>
    setFarewellsFound((prev) => prev.filter((f) => f.member.id !== personId));

  // New code: swap it in everywhere at once (Invite sheet, QR, the device copy).
  const resetCode = async () => {
    const result = await resetSuiteCode();
    if (result.ok && userId && savedSuite) {
      const fresh = { ...savedSuite, code: result.code };
      setFound({ userId, suite: fresh });
      writeCachedSuite(userId, fresh);
    }
    return result;
  };

  // Same idea as resetCode: once the database says yes, the new spot shows everywhere here.
  const setHome = async (at: LngLat | null) => {
    const result = await setSuiteHome(at);
    if (result.ok && userId && savedSuite) {
      const fresh = { ...savedSuite, home: result.home };
      setFound({ userId, suite: fresh });
      writeCachedSuite(userId, fresh);
    }
    return result;
  };

  // Same again: once the database says yes, the new name shows everywhere here (Home, Invite…).
  const renameSuite = async (name: string) => {
    const result = await renameOnServer(name);
    if (result.ok && userId && savedSuite) {
      const fresh = { ...savedSuite, name: result.name };
      setFound({ userId, suite: fresh });
      writeCachedSuite(userId, fresh);
    }
    return result;
  };

  // Ask the database again. If it fails, whatever's on screen stays (just marked as failed).
  // withDust: anyone on screen who's missing from the fresh list (they left or were removed)
  // turns to dust on Home instead of just vanishing.
  const loadMembers = async (forUser: string, forSuite: string, withDust = false) => {
    const result = await fetchSuiteMembers(forSuite);
    if (result.ok) {
      const before = membersRef.current;
      if (withDust && before) {
        const gone = before
          .map((member, index) => ({ member, index }))
          .filter(({ member }) => member.id !== forUser && !result.members.some((m) => m.id === member.id));
        if (gone.length > 0) {
          const goneIds = new Set(gone.map((f) => f.member.id));
          setFarewellsFound((prev) => [
            ...prev.filter((f) => !goneIds.has(f.member.id)),
            ...gone.map((f) => ({ ...f, suiteId: forSuite })),
          ]);
        }
      }
      setMembersFound({ userId: forUser, suiteId: forSuite, members: result.members, failed: false });
    } else {
      setMembersFound((prev) =>
        prev?.userId === forUser && prev.suiteId === forSuite
          ? { ...prev, failed: true }
          : { userId: forUser, suiteId: forSuite, members: null, failed: true }
      );
    }
    return result.ok;
  };

  const refreshMembers = async () => (userId && suiteId ? loadMembers(userId, suiteId) : false);
  const applyMembersChanged = () => {
    if (userId && suiteId) loadMembers(userId, suiteId, true);
  };

  // The latest members, for live updates (they arrive between re-draws).
  const membersRef = useRef(members);
  useEffect(() => {
    membersRef.current = members;
  });

  // A status arrived live. Only that person changes, and only if it's newer than what we
  // have (messages can arrive late, or be the echo of a fetch we already did).
  const applyLiveStatus = (row: LiveStatusRow) => {
    if (!userId || !suiteId) return;
    const forUser = userId;
    const forSuite = suiteId;
    const known = membersRef.current?.some((m) => m.id === row.user_id);
    if (!known) {
      // Someone new (they joined since we last looked): fetch everyone, profile and all.
      if (membersRef.current) loadMembers(forUser, forSuite);
      return;
    }
    const status = statusFromRow(row);
    setMembersFound((prev) => {
      if (prev?.userId !== forUser || prev.suiteId !== forSuite || !prev.members) return prev;
      const person = prev.members.find((m) => m.id === row.user_id);
      if (!person || (person.status && !isNewerStatus(status, person.status))) return prev;
      return { ...prev, members: prev.members.map((m) => (m === person ? { ...m, status } : m)) };
    });
  };

  // Someone's new name, colour, emoji or photo arrived live: swap it in, if they're in my list.
  const applyLiveProfile = (row: ProfileRow) => {
    if (!userId || !suiteId) return;
    const forUser = userId;
    const forSuite = suiteId;
    setMembersFound((prev) => {
      if (prev?.userId !== forUser || prev.suiteId !== forSuite || !prev.members) return prev;
      const person = prev.members.find((m) => m.id === row.id);
      const emoji = row.avatar_emoji ?? null;
      const photo = row.avatar_path ?? null;
      if (
        !person ||
        (person.name === row.name &&
          person.color === row.color &&
          (person.emoji ?? null) === emoji &&
          (person.photo ?? null) === photo)
      ) {
        return prev;
      }
      const color = row.color as AvatarColorKey;
      return {
        ...prev,
        members: prev.members.map((m) => (m === person ? { ...m, name: row.name, color, emoji, photo } : m)),
      };
    });
  };

  // Keep the device copy in step with live changes (a fetch saves its own copy too).
  useEffect(() => {
    if (membersFound?.members) writeCachedMembers(membersFound.userId, membersFound.suiteId, membersFound.members);
  }, [membersFound]);

  // Each time the signed-in person changes: the device copy first (fast), then the database.
  useEffect(() => {
    if (!userId) return; // signed out: nothing to look for
    let current = true; // false once this person is no longer the signed-in one

    readCachedSuite(userId).then((cached) => {
      if (!current) return;
      if (cached) setFound({ userId, suite: cached });
      fetchMySuite().then(async (result) => {
        if (!current) return;
        if (result.ok && !result.suite && cached) {
          // The suite this device remembered is gone. Find out if I was removed BEFORE
          // switching screens, so Find your suite opens with the notice already there.
          const name = await removedName(userId, cached);
          if (!current) return;
          return forgetSuite(userId, name);
        }
        if (result.ok) setFound({ userId, suite: result.suite }); // null = not in one (any more)
        // Failed (offline)? Keep whatever the copy said, or "none" if there wasn't one.
        else setFound((prev) => (prev?.userId === userId ? prev : { userId, suite: null }));
      });
    });

    return () => {
      current = false;
    };
  }, [userId]);

  // Each time the suite changes (app opens, create, join): the members' device copy, then the database.
  useEffect(() => {
    if (!userId || !suiteId) return;
    let current = true;

    readCachedMembers(userId, suiteId).then((cached) => {
      if (!current) return;
      if (cached) setMembersFound({ userId, suiteId, members: cached, failed: false });
      loadMembers(userId, suiteId);
    });

    return () => {
      current = false;
    };
  }, [userId, suiteId]);

  return (
    <SuiteContext
      value={{
        suite,
        savedSuite,
        suiteChecked,
        members,
        membersFailed,
        refreshMembers,
        createSuite,
        joinSuite,
        leaveSuite,
        removeMember,
        resetCode,
        setHome,
        renameSuite,
        farewells,
        endFarewell,
        removedFrom,
        applyLiveStatus,
        applyRemoval,
        applyLiveProfile,
        applyMembersChanged,
        recheckSuite,
      }}
    >
      {children}
    </SuiteContext>
  );
}

export function useSuite() {
  const value = useContext(SuiteContext);
  if (!value) throw new Error('useSuite must be used inside <SuiteProvider>');
  return value;
}
