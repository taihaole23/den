// The Map tab: "where's everyone."
//
// Map steps 1–5 (see ROADMAP.md): everything is real now. Browser only for now (phones: step 6).
//   - you: your name, colour, status and, if you switch sharing on, your spot (src/state/MyLocation.tsx)
//   - your suitemates: from the suite's member list (src/state/Suite.tsx), with their latest
//     spots from the database, kept up to date live (src/state/RoommateSpots.tsx)
//   - the home pin: the suite's home spot, set by the owner (useSuite().savedSuite.home).
//     No spot yet → no home pin.
//   - people who aren't sharing have no pin: they're only in the avatar row, greyed out.
// Layers, bottom to top:
//   1. the map itself (DenMap: real map on web, a stand-in on phones for now)
//   2. the "where's everyone." pill, top left
//   3. the card for whoever you picked, above…
//   4. the avatar row, floating just above the island tab bar
// Tap an avatar or a pin → the map flies there and their card shows.
// Tap empty map → the card goes away.
// Your own card has a button to Settings → Location sharing, where you choose Precise, Approximate
// or Off. This tab just follows that choice. Once den. finds you, the map flies to your pin.
// Someone sharing approximately gets a wide circle under their pin (src/lib/roughCircles.ts).
//
// The home spot (owner only):
//   - no spot yet → a "no home spot yet. [Set it]" card where the person card goes
//   - tap the home pin → its card, with a [Move] button
//   - either button opens the picker (MapHomePicker.tsx): the avatar row and cards step
//     aside, a home mark sits in the middle, and you drag the map under it.
//     "Jump to me" flies to where you are (once: it doesn't turn sharing on).
//     "Set here" saves the spot under the mark; everyone's map moves the pin live.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';

import { useIslandClearance } from '../../components/IslandTabBar';
import { DenMap } from '../../components/map/DenMap';
import { AVATAR_ROW_HEIGHT, MapAvatarRow } from '../../components/map/MapAvatarRow';
import { MapHomeCard } from '../../components/map/MapHomeCard';
import { MapHomePicker } from '../../components/map/MapHomePicker';
import { MapPersonCard } from '../../components/map/MapPersonCard';
import type { MapPinData } from '../../components/map/types';
import { SwapText } from '../../components/SwapText';
import { Toast, useToast } from '../../components/Toast';
import type { LngLat, MapPerson, SuiteHome } from '../../data/mockMap';
import { findMeOnce } from '../../lib/findMeOnce';
import { locationCopy } from '../../lib/locationCopy';
import { agoShort, freshness, homeCopy, locationProblemLine, pinSpot, whereLine } from '../../lib/mapCopy';
import { describeStatus } from '../../lib/statusCopy';
import { useNow } from '../../lib/useNow';
import { useMyLocation } from '../../state/MyLocation';
import { useMyStatus } from '../../state/MyStatus';
import { useRoommateSpots } from '../../state/RoommateSpots';
import { useSession } from '../../state/Session';
import { useSuite } from '../../state/Suite';
import { colors, fonts, motion, radius, shadow, space } from '../../theme';

const CARD_ROOM = 96; // roughly how tall the person card is, for keeping pins clear of it
const PICKER_ROOM = 136; // roughly how tall the picker's panel is

export default function MapScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const islandClearance = useIslandClearance();
  const now = useNow().getTime();

  const [selectedId, setSelectedId] = useState<string | null>(null); // a person's id, 'home', or nothing
  const [flyTo, setFlyTo] = useState<{ at: LngLat; seq: number; rough?: boolean } | null>(null);
  const flyToSpot = (at: LngLat, rough = false) => setFlyTo((prev) => ({ at, rough, seq: (prev?.seq ?? 0) + 1 }));

  // The home picker: open or not, saving, looking for you ("jump to me").
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [finding, setFinding] = useState(false);
  const centerRef = useRef<LngLat | null>(null); // the spot under the picker's mark
  const toast = useToast();

  // Me first in the row, then my suitemates in the order Home has them.
  const { userId } = useSession();
  const { suite, savedSuite, members, setHome } = useSuite();
  const isOwner = members?.find((m) => m.id === userId)?.role === 'owner';
  const homeAt = savedSuite?.home ?? null;
  const home = useMemo<SuiteHome | null>(() => (homeAt ? { name: suite.name, at: homeAt } : null), [homeAt, suite.name]);
  const { spots } = useRoommateSpots();
  const { me, myView } = useMyStatus();
  const location = useMyLocation();
  const myStatus = myView.kind === 'none' ? me.status : myView.key;
  const people = useMemo<MapPerson[]>(() => {
    const meOnMap: MapPerson = {
      id: 'me',
      name: me.name,
      color: me.color,
      emoji: me.emoji,
      photo: me.photo,
      status: myStatus,
      isMe: true,
      sharing: location.sharing,
      rough: location.rough,
      at: location.spot?.at,
      // While sharing, den. is following you right now, so you always count as "live"
      // (standing still doesn't send new fixes, but you're still exactly there).
      updatedAt: location.spot ? now : undefined,
    };
    const roommates = (members ?? [])
      .filter((member) => member.id !== userId)
      .map((member): MapPerson => {
        const view = describeStatus(member.status, new Date(now));
        const spot = spots.get(member.id); // undefined = never shared; at null = paused
        return {
          id: member.id,
          name: member.name,
          color: member.color,
          emoji: member.emoji,
          photo: member.photo,
          status: view.kind === 'current' ? view.key : null, // no status, or it ran out: no colour
          sharing: !!spot?.at,
          at: spot?.at ?? undefined,
          rough: spot?.rough,
          updatedAt: spot?.at ? spot.updatedAt : undefined,
        };
      });
    return [meOnMap, ...roommates];
  }, [me.name, me.color, me.emoji, me.photo, myStatus, location.sharing, location.rough, location.spot, members, userId, spots, now]);

  // Work out each person's pin: where it goes, how fresh it is, and its little tag.
  const pins = useMemo(() => {
    const out: MapPinData[] = [];
    for (const person of people) {
      const at = pinSpot(person);
      if (!at) continue;
      const fresh = freshness(person, now);
      const showAgo = (fresh === 'recent' || fresh === 'idle') && person.updatedAt !== undefined;
      out.push({ person, at, fresh, ago: showAgo ? agoShort(person.updatedAt!, now) : null });
    }
    return out;
  }, [people, now]);

  const rowBottom = islandClearance + space.sm;
  const cardBottom = rowBottom + AVATAR_ROW_HEIGHT + space.sm;
  // While picking, the avatar row steps aside and the picker's panel sits where it was.
  // The picker's mark is drawn in the middle of this same padded space (that's the map's centre).
  const padBottom = picking ? rowBottom + PICKER_ROOM : cardBottom + CARD_ROOM;
  const padding = useMemo(
    () => ({ top: insets.top + 90, bottom: padBottom, left: space.xl, right: space.xl }),
    [insets.top, padBottom],
  );

  const show = (id: string) => {
    const pin = pins.find((p) => p.person.id === id);
    const at = id === 'home' ? home?.at : pin?.at;
    setSelectedId(id);
    if (at) flyToSpot(at, pin?.person.rough);
  };

  // ─── The home picker ───
  // Starts on the current home spot, or on you if you're sharing; otherwise right where you are.
  const startPicking = () => {
    setSelectedId(null);
    setPicking(true);
    const start = home?.at ?? location.spot?.at;
    if (start) flyToSpot(start);
  };

  const jumpToMe = async () => {
    if (location.spot && !location.rough) {
      flyToSpot(location.spot.at); // sharing already: we know where you are
      return;
    }
    setFinding(true);
    const result = await findMeOnce();
    setFinding(false);
    if (result.ok) flyToSpot(result.at);
    else toast.show(locationProblemLine(result.problem));
  };

  const saveHome = async () => {
    const at = centerRef.current;
    if (!at || saving) return;
    setSaving(true);
    const result = await setHome(at);
    setSaving(false);
    if (!result.ok) {
      toast.show(homeCopy.problems[result.reason]);
      return;
    }
    setPicking(false);
    setSelectedId('home');
    toast.show(homeCopy.saved);
  };

  const selected = people.find((p) => p.id === selectedId);

  // Just switched sharing on? Fly to you as soon as den. finds you (the first fix
  // can take a second or two). After that the map leaves the camera alone.
  const flyToMeWhenFound = useRef(false);
  const mySpot = location.spot?.at;
  const myRough = location.rough;
  useEffect(() => {
    if (!mySpot || !flyToMeWhenFound.current) return;
    flyToMeWhenFound.current = false;
    setSelectedId('me');
    setFlyTo((prev) => ({ at: mySpot, rough: myRough, seq: (prev?.seq ?? 0) + 1 }));
  }, [mySpot, myRough]);

  // Sharing is chosen in one place, Settings → Location sharing; your card just opens it.
  const openLocationSettings = () => {
    flyToMeWhenFound.current = !location.sharing;
    router.push('/location-sharing');
  };

  // You chose to share, but the browser forgot it's allowed (Safari does after every visit):
  // ask once when you open the Map, then carry on with your choice. Say no and it stops asking.
  const { needsAsk, resume } = location;
  useFocusEffect(
    useCallback(() => {
      if (needsAsk) resume();
    }, [needsAsk, resume]),
  );

  const lineFor = (person: MapPerson) =>
    person.isMe && location.problem ? locationProblemLine(location.problem) : whereLine(person, home, now);

  return (
    <View style={styles.screen}>
      <DenMap
        pins={pins}
        home={picking ? null : home} // while picking, the mark in the middle stands in for it
        selectedId={selectedId}
        flyTo={flyTo}
        padding={padding}
        onPinPress={show}
        onHomePress={() => show('home')}
        onMapPress={() => setSelectedId(null)}
        onCenterChange={(at) => {
          centerRef.current = at;
        }}
      />

      <Animated.View
        entering={FadeInDown.duration(motion.slow)}
        pointerEvents="none"
        style={[styles.titlePill, { top: insets.top + space.lg }]}
      >
        <SwapText style={styles.title}>{picking ? homeCopy.pickTitle : "where's everyone."}</SwapText>
      </Animated.View>

      {picking && (
        <MapHomePicker
          padding={padding}
          bottom={rowBottom}
          line={homeCopy.pickLine}
          saving={saving}
          finding={finding}
          labels={homeCopy}
          onJumpToMe={jumpToMe}
          onCancel={() => setPicking(false)}
          onSave={saveHome}
        />
      )}

      {!picking && selectedId === 'home' && home && (
        <MapHomeCard
          key="home"
          title={home.name}
          line={homeCopy.line}
          bottom={cardBottom}
          action={isOwner ? { label: homeCopy.move, onPress: startPicking } : undefined}
        />
      )}

      {!picking && !selectedId && !home && isOwner && (
        <MapHomeCard
          key="prompt"
          title={homeCopy.promptTitle}
          line={homeCopy.promptLine}
          bottom={cardBottom}
          action={{ label: homeCopy.promptButton, onPress: startPicking }}
        />
      )}

      {!picking && selected && (
        <MapPersonCard
          key={selected.id}
          person={selected}
          line={lineFor(selected)}
          bottom={cardBottom}
          action={
            selected.isMe
              ? {
                  label: location.mode === 'off' ? locationCopy.mapTurnOn : locationCopy.mapChange,
                  main: location.mode === 'off',
                  onPress: openLocationSettings,
                }
              : undefined
          }
        />
      )}

      {!picking && (
        <Animated.View
          entering={FadeInDown.duration(motion.slow).delay(60)}
          style={[styles.rowWrap, { bottom: rowBottom }]}
        >
          <MapAvatarRow
            people={people.map((person) => ({ person, fresh: freshness(person, now) }))}
            selectedId={selectedId}
            onPress={show}
            showHome={!!home}
          />
        </Animated.View>
      )}

      <Toast toast={toast.current} bottom={padBottom + space.sm} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  titlePill: {
    position: 'absolute',
    left: space.lg,
    paddingVertical: space.md,
    paddingHorizontal: space.lg + 2,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    ...shadow.floating,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 21,
    letterSpacing: -0.5,
    color: colors.text,
  },
  rowWrap: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
  },
});
