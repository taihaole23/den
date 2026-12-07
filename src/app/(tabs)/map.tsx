// The Map tab: "where's everyone."
//
// Map steps 1–4 (see ROADMAP.md): everyone is real now.
//   - you: your name, colour, status and, if you switch sharing on, your spot (src/state/MyLocation.tsx)
//   - your suitemates: from the suite's member list (src/state/Suite.tsx), with their latest
//     spots from the database, kept up to date live (src/state/RoommateSpots.tsx)
// Still fake: the suite's home spot (src/data/mockMap.ts), until Map step 5. Browser only for now.
// Layers, bottom to top:
//   1. the map itself (DenMap: real map on web, a stand-in on phones for now)
//   2. the "where's everyone." pill, top left
//   3. the card for whoever you picked, above…
//   4. the avatar row, floating just above the island tab bar
// Tap an avatar or a pin → the map flies there and their card shows.
// Tap empty map → the card goes away.
// Your own card has the "share my location" switch. Switch it on and, once den. finds
// you, the map flies to your pin.

import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useIslandClearance } from '../../components/IslandTabBar';
import { DenMap } from '../../components/map/DenMap';
import { AVATAR_ROW_HEIGHT, MapAvatarRow } from '../../components/map/MapAvatarRow';
import { MapPersonCard } from '../../components/map/MapPersonCard';
import type { MapPinData } from '../../components/map/types';
import type { LngLat, MapPerson } from '../../data/mockMap';
import { suiteHome } from '../../data/mockMap';
import { agoShort, freshness, locationProblemLine, pinSpot, whereLine } from '../../lib/mapCopy';
import { describeStatus } from '../../lib/statusCopy';
import { useNow } from '../../lib/useNow';
import { useMyLocation } from '../../state/MyLocation';
import { useMyStatus } from '../../state/MyStatus';
import { useRoommateSpots } from '../../state/RoommateSpots';
import { useSession } from '../../state/Session';
import { useSuite } from '../../state/Suite';
import { colors, fonts, motion, radius, shadow, space } from '../../theme';

const CARD_ROOM = 96; // roughly how tall the person card is, for keeping pins clear of it

export default function MapScreen() {
  const insets = useSafeAreaInsets();
  const islandClearance = useIslandClearance();
  const now = useNow().getTime();

  const [selectedId, setSelectedId] = useState<string | null>(null); // a person's id, 'home', or nothing
  const [flyTo, setFlyTo] = useState<{ at: LngLat; seq: number } | null>(null);

  // Me first in the row, then my suitemates in the order Home has them.
  const { userId } = useSession();
  const { members } = useSuite();
  const { spots } = useRoommateSpots();
  const { me, myView } = useMyStatus();
  const location = useMyLocation();
  const myStatus = myView.kind === 'none' ? me.status : myView.key;
  const people = useMemo<MapPerson[]>(() => {
    const meOnMap: MapPerson = {
      id: 'me',
      name: me.name,
      color: me.color,
      status: myStatus,
      isMe: true,
      sharing: location.sharing,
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
          status: view.kind === 'current' ? view.key : null, // no status, or it ran out: no colour
          sharing: !!spot?.at,
          at: spot?.at ?? undefined,
          updatedAt: spot?.at ? spot.updatedAt : undefined,
        };
      });
    return [meOnMap, ...roommates];
  }, [me.name, me.color, myStatus, location.sharing, location.spot, members, userId, spots, now]);

  // Work out each person's pin: where it goes, how fresh it is, and its little tag.
  const pins = useMemo(() => {
    let notSharing = 0;
    const out: MapPinData[] = [];
    for (const person of people) {
      const at = pinSpot(person, person.sharing ? 0 : notSharing++, suiteHome);
      if (!at) continue;
      const fresh = freshness(person, now);
      const showAgo = (fresh === 'recent' || fresh === 'idle') && person.updatedAt !== undefined;
      out.push({ person, at, fresh, ago: showAgo ? agoShort(person.updatedAt!, now) : null });
    }
    return out;
  }, [people, now]);

  const rowBottom = islandClearance + space.sm;
  const cardBottom = rowBottom + AVATAR_ROW_HEIGHT + space.sm;
  const padding = useMemo(
    () => ({ top: insets.top + 90, bottom: cardBottom + CARD_ROOM, left: space.xl, right: space.xl }),
    [insets.top, cardBottom],
  );

  const show = (id: string) => {
    const at = id === 'home' ? suiteHome.at : pins.find((p) => p.person.id === id)?.at;
    setSelectedId(id);
    if (at) setFlyTo((prev) => ({ at, seq: (prev?.seq ?? 0) + 1 }));
  };

  const selected = people.find((p) => p.id === selectedId);

  // Just switched sharing on? Fly to you as soon as den. finds you (the first fix
  // can take a second or two). After that the map leaves the camera alone.
  const flyToMeWhenFound = useRef(false);
  const mySpot = location.spot?.at;
  useEffect(() => {
    if (!mySpot || !flyToMeWhenFound.current) return;
    flyToMeWhenFound.current = false;
    setSelectedId('me');
    setFlyTo((prev) => ({ at: mySpot, seq: (prev?.seq ?? 0) + 1 }));
  }, [mySpot]);

  const setSharing = (next: boolean) => {
    if (next) {
      flyToMeWhenFound.current = true;
      location.turnOn();
    } else {
      flyToMeWhenFound.current = false;
      location.turnOff();
    }
  };

  const lineFor = (person: MapPerson) =>
    person.isMe && location.problem ? locationProblemLine(location.problem) : whereLine(person, suiteHome, now);

  return (
    <View style={styles.screen}>
      <DenMap
        pins={pins}
        home={suiteHome}
        selectedId={selectedId}
        flyTo={flyTo}
        padding={padding}
        onPinPress={show}
        onHomePress={() => show('home')}
        onMapPress={() => setSelectedId(null)}
      />

      <Animated.View
        entering={FadeInDown.duration(motion.slow)}
        pointerEvents="none"
        style={[styles.titlePill, { top: insets.top + space.lg }]}
      >
        <Text style={styles.title}>where&apos;s everyone.</Text>
      </Animated.View>

      {selected && (
        <MapPersonCard
          key={selected.id}
          person={selected}
          line={lineFor(selected)}
          bottom={cardBottom}
          sharingSwitch={
            selected.isMe ? { value: location.sharing || location.asking, onChange: setSharing } : undefined
          }
        />
      )}

      <Animated.View
        entering={FadeInDown.duration(motion.slow).delay(60)}
        style={[styles.rowWrap, { bottom: rowBottom }]}
      >
        <MapAvatarRow
          people={people.map((person) => ({ person, fresh: freshness(person, now) }))}
          selectedId={selectedId}
          onPress={show}
        />
      </Animated.View>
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
