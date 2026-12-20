// The four main tabs, drawn with our own floating island tab bar.
// Before drawing anything, they check you belong here (src/state/startRoute.ts):
// signed out, no profile or no suite yet? Off to the right onboarding screen instead.
// This also covers signing out from Settings: you're signed out, so off to Welcome.
//
// The toast for "your status didn't save" lives here, above the island, because by the
// time a save fails the status sheet has closed and you could be on any tab.
//
// Desktop board (web, 768px+ wide; src/lib/boardLayout.ts): the same tabs, with no island.
// Who's home sits in a column on the left (GlanceColumn), and the tabs show in a panel on the
// right with a List / Map / Settings switcher (BoardPanel). It's the same navigator at every
// width, in the same place in the tree, so resizing across 768px keeps you on the same page.

import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';

import { BoardPanel } from '../../components/board/BoardPanel';
import { GlanceColumn } from '../../components/board/GlanceColumn';
import { IslandTabBar, useIslandClearance } from '../../components/IslandTabBar';
import { PingTapOpener } from '../../components/PingTapOpener';
import { Toast } from '../../components/Toast';
import { dropPingTap } from '../../lib/push';
import { READING_WIDTH } from '../../lib/boardLayout';
import { useIsBoard } from '../../lib/useIsBoard';
import { useMyStatus } from '../../state/MyStatus';
import { useStartRoute } from '../../state/startRoute';
import { colors, space } from '../../theme';

export default function TabsLayout() {
  const start = useStartRoute();
  const { statusToast, hideStatusToast } = useMyStatus();
  const islandClearance = useIslandClearance();
  const isBoard = useIsBoard();
  const sentAway = !start.loading && start.href !== '/';
  // Signed out or not set up: forget any tapped ping, so it never opens a page after you sign in.
  useEffect(() => {
    if (sentAway) dropPingTap();
  }, [sentAway]);
  if (start.loading) return null; // still checking: a blank moment beats a flash of the wrong screen
  if (start.href !== '/') return <Redirect href={start.href} />;

  // Board: pages that read like a column (List, Settings, a roommate) stop growing at
  // READING_WIDTH and sit centred in the panel ('auto' side margins); the Map fills the whole panel.
  const sceneStyle = { backgroundColor: colors.background };
  const columnScene = isBoard
    ? { ...sceneStyle, width: '100%' as const, maxWidth: READING_WIDTH, marginHorizontal: 'auto' as const }
    : sceneStyle;

  const tabs = (
    <Tabs
      tabBar={(props) => (isBoard ? null : <IslandTabBar {...props} />)}
      screenOptions={{
        headerShown: false,
        animation: 'shift', // cross-fade between tabs instead of snapping
        // Build all tab screens at startup, not on first visit. Otherwise the
        // first switch to a tab is busy building it and the icon bounce gets skipped.
        lazy: false,
        sceneStyle,
      }}
    >
      {/* The order here is the order in the tab bar. */}
      <Tabs.Screen name="(home)" options={{ title: 'Home', sceneStyle: columnScene }} />
      <Tabs.Screen name="map" options={{ title: 'Map' }} />
      <Tabs.Screen name="list" options={{ title: 'List', sceneStyle: columnScene }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', sceneStyle: columnScene }} />
    </Tabs>
  );

  const overlay = (
    <>
      {/* Sits just above the island (on the board: at the bottom of the panel), on whichever tab you're on. */}
      <Toast toast={statusToast} bottom={islandClearance + space.sm} onDismiss={hideStatusToast} />
      {/* Tapped a ping? Opens that roommate's page (src/lib/push.ts remembers the tap). */}
      <PingTapOpener />
    </>
  );

  const panel = (
    <BoardPanel board={isBoard} overlay={overlay}>
      {tabs}
    </BoardPanel>
  );
  if (Platform.OS !== 'web') return panel; // phones: exactly the tabs + overlay, as always

  return (
    <View style={[styles.root, isBoard && styles.board]}>
      {isBoard && <GlanceColumn />}
      {panel}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  board: {
    flexDirection: 'row',
    backgroundColor: colors.subtleFill,
  },
});
