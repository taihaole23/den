// The four main tabs, drawn with our own floating island tab bar.
// Before drawing anything, they check you belong here (src/state/startRoute.ts):
// signed out, no profile or no suite yet? Off to the right onboarding screen instead.
// This also covers signing out from Settings: you're signed out, so off to Welcome.
//
// The toast for "your status didn't save" lives here, above the island, because by the
// time a save fails the status sheet has closed and you could be on any tab.

import { useEffect } from 'react';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';

import { IslandTabBar, useIslandClearance } from '../../components/IslandTabBar';
import { PingTapOpener } from '../../components/PingTapOpener';
import { Toast } from '../../components/Toast';
import { dropPingTap } from '../../lib/push';
import { useMyStatus } from '../../state/MyStatus';
import { useStartRoute } from '../../state/startRoute';
import { colors, space } from '../../theme';

export default function TabsLayout() {
  const start = useStartRoute();
  const { statusToast, hideStatusToast } = useMyStatus();
  const islandClearance = useIslandClearance();
  const sentAway = !start.loading && start.href !== '/';
  // Signed out or not set up: forget any tapped ping, so it never opens a page after you sign in.
  useEffect(() => {
    if (sentAway) dropPingTap();
  }, [sentAway]);
  if (start.loading) return null; // still checking: a blank moment beats a flash of the wrong screen
  if (start.href !== '/') return <Redirect href={start.href} />;

  return (
    <>
      <Tabs
        tabBar={(props) => <IslandTabBar {...props} />}
        screenOptions={{
          headerShown: false,
          animation: 'shift', // cross-fade between tabs instead of snapping
          // Build all tab screens at startup, not on first visit. Otherwise the
          // first switch to a tab is busy building it and the icon bounce gets skipped.
          lazy: false,
          sceneStyle: { backgroundColor: colors.background },
        }}
      >
        {/* The order here is the order in the tab bar. */}
        <Tabs.Screen name="(home)" options={{ title: 'Home' }} />
        <Tabs.Screen name="map" options={{ title: 'Map' }} />
        <Tabs.Screen name="list" options={{ title: 'List' }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
      </Tabs>

      {/* Sits just above the island, on whichever tab you're on. */}
      <Toast toast={statusToast} bottom={islandClearance + space.sm} onDismiss={hideStatusToast} />
      {/* Tapped a ping? Opens that roommate's page (src/lib/push.ts remembers the tap). */}
      <PingTapOpener />
    </>
  );
}
