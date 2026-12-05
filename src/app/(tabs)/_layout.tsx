// The four main tabs, drawn with our own floating island tab bar.
// Before drawing anything, they check you belong here (src/state/startRoute.ts):
// signed out, no profile or no suite yet? Off to the right onboarding screen instead.
// This also covers signing out from Settings: you're signed out, so off to Welcome.

import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';

import { IslandTabBar } from '../../components/IslandTabBar';
import { useStartRoute } from '../../state/startRoute';
import { colors } from '../../theme';

export default function TabsLayout() {
  const start = useStartRoute();
  if (start.loading) return null; // still checking: a blank moment beats a flash of the wrong screen
  if (start.href !== '/') return <Redirect href={start.href} />;

  return (
    <Tabs
      tabBar={(props) => <IslandTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        animation: 'fade', // cross-fade between tabs instead of snapping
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
  );
}
