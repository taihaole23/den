// Settings → Location sharing: "location."
//
// The one place where you choose who sees your spot, and how exactly (src/state/MyLocation.tsx
// does the work; the Map just follows whatever is chosen here).
//
// Top to bottom:
//   - share my location: a little picture of how roommates see you, the line your own card on the
//     Map shows ("at home · just now"), then Precise / Approximate / Off.
//   - A card when the phone or browser is in the way, with the button that helps.
//   - who can see you: your real roommates, and whether they're on the map too. Only to look at:
//     sharing is with the whole suite.
//   - Three plain facts, on the grey.

import { useEffect } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Redirect } from 'expo-router';
import * as Linking from 'expo-linking';
import { Check, Clock, Eraser, Smartphone } from 'lucide-react-native';

import { AutoHeight } from '../components/AutoHeight';
import { Avatar } from '../components/Avatar';
import { PressableScale } from '../components/PressableScale';
import { SpotPreview } from '../components/settings/SpotPreview';
import { Group, Row, SectionLabel } from '../components/settings/SettingsList';
import { SubPage, enterAt } from '../components/settings/SubPage';
import { SwapText } from '../components/SwapText';
import * as Haptics from '../lib/haptics';
import { locationCopy as copy } from '../lib/locationCopy';
import { locationProblemLine, whereLine } from '../lib/mapCopy';
import { useNow } from '../lib/useNow';
import { useMyLocation } from '../state/MyLocation';
import type { LocationMode } from '../state/MyLocation';
import { useMyStatus } from '../state/MyStatus';
import { useRoommateSpots } from '../state/RoommateSpots';
import { useSession } from '../state/Session';
import { useSuite } from '../state/Suite';
import { colors, motion, radius, shadow, space, statusColors, type } from '../theme';

const MODES: LocationMode[] = ['precise', 'approx', 'off'];

export default function LocationSharingScreen() {
  const { userId } = useSession();
  if (!userId) return <Redirect href="/" />; // signed out (say, an old browser tab)
  return <LocationPage userId={userId} />;
}

function LocationPage({ userId }: { userId: string }) {
  const now = useNow().getTime();
  const location = useMyLocation();
  const { me, myView } = useMyStatus();
  const { suite, savedSuite, members } = useSuite();
  const { spots } = useRoommateSpots();

  const status = myView.kind === 'none' ? me.status : myView.key;
  const homeAt = savedSuite?.home ?? null;
  const line = whereLine(
    {
      id: 'me',
      name: me.name,
      color: me.color,
      status,
      isMe: true,
      sharing: location.sharing || location.asking,
      rough: location.rough,
      at: location.spot?.at,
      updatedAt: location.spot ? now : undefined,
    },
    homeAt ? { name: suite.name, at: homeAt } : null,
    now,
  );

  const pick = (next: LocationMode) => {
    if (next === location.mode && (next === 'off' || location.sharing)) return;
    Haptics.selectionAsync().catch(() => {});
    location.choose(next);
  };

  const roommates = (members ?? []).filter((m) => m.id !== userId);

  return (
    <SubPage title={copy.title} fallback="/settings">
      <Animated.View entering={enterAt(60)}>
        <SectionLabel>{copy.chooseLabel}</SectionLabel>
        <Group>
          <View>
            <SpotPreview mode={location.mode} person={me} color={status ? statusColors[status].dot : colors.textMuted} />
            <View style={styles.lineBox}>
              <SwapText style={styles.line}>{line}</SwapText>
            </View>
          </View>
          {MODES.map((mode) => (
            <Row
              key={mode}
              title={copy.modes[mode].title}
              subtitle={copy.modes[mode].subtitle}
              onPress={() => pick(mode)}
              chevron={false}
              accessibilityLabel={`${copy.modes[mode].title}${location.mode === mode ? ', selected' : ''}`}
              right={<Tick on={location.mode === mode} />}
            />
          ))}
        </Group>
        <HelpCard location={location} />
      </Animated.View>

      <Animated.View entering={enterAt(120)}>
        <SectionLabel note={location.mode === 'off' ? copy.seenOffNote : copy.seenNote}>{copy.seenLabel}</SectionLabel>
        <Group>
          {roommates.length === 0 ? (
            <Text style={styles.alone}>{copy.alone}</Text>
          ) : (
            roommates.map((m) => {
              const sharing = !!spots.get(m.id)?.at;
              return (
                <Row
                  key={m.id}
                  title={m.name}
                  leading={<Avatar person={m} size={40} letterSize={16} />}
                  value={sharing ? copy.onMap : copy.notOnMap}
                />
              );
            })
          )}
        </Group>
      </Animated.View>

      <Animated.View entering={enterAt(180)} style={styles.facts}>
        <Fact Icon={Smartphone}>{copy.facts.open}</Fact>
        <Fact Icon={Clock}>{copy.facts.last}</Fact>
        <Fact Icon={Eraser}>{copy.facts.off}</Fact>
      </Animated.View>
    </SubPage>
  );
}

// ─── the tick on the chosen row ───────────────────────────────────────────────
function Tick({ on }: { on: boolean }) {
  const shown = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    shown.set(withTiming(on ? 1 : 0, { duration: motion.normal, easing: Easing.out(Easing.cubic) }));
  }, [on, shown]);
  const fill = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ scale: 0.6 + shown.value * 0.4 }] }));
  return (
    <View style={styles.tick}>
      <Animated.View style={[styles.tickFill, fill]}>
        <Check size={16} color={colors.onPrimary} strokeWidth={3} />
      </Animated.View>
    </View>
  );
}

// ─── when the phone or browser is in the way ──────────────────────────────────
// Its space glides open and shut, so allowing location makes it fold away.
function HelpCard({ location }: { location: ReturnType<typeof useMyLocation> }) {
  const { needsAsk, asking, problem, phoneOnlyRough, resume } = location;
  const openSettings = () => Linking.openSettings().catch(() => {});

  const help = asking
    ? null
    : needsAsk
      ? { title: copy.askTitle, line: copy.askLine, button: copy.allow, onPress: resume }
      : problem
        ? {
            title: copy.stuckTitle,
            line: locationProblemLine(problem),
            ...(problem === 'blocked' && Platform.OS !== 'web'
              ? { button: copy.openSettings, onPress: openSettings }
              : { button: copy.tryAgain, onPress: resume }),
          }
        : phoneOnlyRough
          ? { title: copy.roughTitle, line: copy.roughLine, button: copy.openSettings, onPress: openSettings }
          : null;

  return (
    <AutoHeight style={[styles.helpBox, !!help && styles.helpBoxOpen]} contentStyle={help ? styles.helpBoxInside : undefined}>
      {help && (
        <View style={styles.help}>
          <Text style={type.heading}>{help.title}</Text>
          <Text style={styles.helpLine}>{help.line}</Text>
          <PressableScale style={styles.button} onPress={help.onPress} accessibilityRole="button" accessibilityLabel={help.button}>
            <Text style={type.button}>{help.button}</Text>
          </PressableScale>
        </View>
      )}
    </AutoHeight>
  );
}

function Fact({ Icon, children }: { Icon: typeof Clock; children: string }) {
  return (
    <View style={styles.fact}>
      <Icon size={18} color={colors.textMuted} strokeWidth={2.2} />
      <Text style={styles.factText}>{children}</Text>
    </View>
  );
}

const SHADOW_ROOM = 16; // AutoHeight clips: room around the card for its soft shadow

const styles = StyleSheet.create({
  lineBox: {
    alignItems: 'center',
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
  },
  line: {
    ...type.body,
    color: colors.textMuted,
    textAlign: 'center',
  },
  tick: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.hairline,
  },
  tickFill: {
    position: 'absolute',
    top: -2,
    left: -2,
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helpBox: {
    marginHorizontal: -SHADOW_ROOM,
  },
  helpBoxOpen: {
    marginBottom: -SHADOW_ROOM,
  },
  helpBoxInside: {
    paddingHorizontal: SHADOW_ROOM,
    paddingTop: space.md,
    paddingBottom: SHADOW_ROOM,
  },
  help: {
    padding: space.xl,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    ...shadow.card,
  },
  helpLine: {
    ...type.body,
    color: colors.textMuted,
    marginTop: space.xs,
    marginBottom: space.lg,
  },
  button: {
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alone: {
    ...type.body,
    color: colors.textMuted,
    padding: space.xl,
  },
  facts: {
    gap: space.md,
    paddingHorizontal: space.sm,
  },
  fact: {
    flexDirection: 'row',
    gap: space.md,
    alignItems: 'flex-start',
  },
  factText: {
    ...type.body,
    flex: 1,
    color: colors.textMuted,
  },
});
