// The Map tab: "where's everyone."
//
// Map step 1 (see ROADMAP.md): fake people from src/data/mockMap.ts, browser only.
// Layers, bottom to top:
//   1. the map itself (DenMap: real map on web, a stand-in on phones for now)
//   2. the "where's everyone." pill, top left
//   3. the card for whoever you picked, above…
//   4. the avatar row, floating just above the island tab bar
// Tap an avatar or a pin → the map flies there and their card shows.
// Tap empty map → the card goes away.

import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useIslandClearance } from '../../components/IslandTabBar';
import { DenMap } from '../../components/map/DenMap';
import { AVATAR_ROW_HEIGHT, MapAvatarRow } from '../../components/map/MapAvatarRow';
import { MapPersonCard } from '../../components/map/MapPersonCard';
import type { MapPinData } from '../../components/map/types';
import type { LngLat } from '../../data/mockMap';
import { mapPeople, suiteHome } from '../../data/mockMap';
import { agoShort, freshness, pinSpot, whereLine } from '../../lib/mapCopy';
import { useNow } from '../../lib/useNow';
import { colors, fonts, motion, radius, shadow, space } from '../../theme';

const CARD_ROOM = 96; // roughly how tall the person card is, for keeping pins clear of it

export default function MapScreen() {
  const insets = useSafeAreaInsets();
  const islandClearance = useIslandClearance();
  const now = useNow().getTime();

  const [selectedId, setSelectedId] = useState<string | null>(null); // a person's id, 'home', or nothing
  const [flyTo, setFlyTo] = useState<{ at: LngLat; seq: number } | null>(null);

  // Work out each person's pin: where it goes, how fresh it is, and its little tag.
  const pins = useMemo(() => {
    let notSharing = 0;
    const out: MapPinData[] = [];
    for (const person of mapPeople) {
      const at = pinSpot(person, person.sharing ? 0 : notSharing++, suiteHome);
      if (!at) continue;
      const fresh = freshness(person, now);
      const showAgo = (fresh === 'recent' || fresh === 'idle') && person.updatedAt !== undefined;
      out.push({ person, at, fresh, ago: showAgo ? agoShort(person.updatedAt!, now) : null });
    }
    return out;
  }, [now]);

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

  const selected = mapPeople.find((p) => p.id === selectedId);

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
        <MapPersonCard key={selected.id} person={selected} line={whereLine(selected, suiteHome, now)} bottom={cardBottom} />
      )}

      <Animated.View
        entering={FadeInDown.duration(motion.slow).delay(60)}
        style={[styles.rowWrap, { bottom: rowBottom }]}
      >
        <MapAvatarRow
          people={mapPeople.map((person) => ({ person, fresh: freshness(person, now) }))}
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
