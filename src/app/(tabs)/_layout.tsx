// The four main tabs, drawn with our own floating island tab bar.

import { Tabs } from 'expo-router/js-tabs';

import { IslandTabBar } from '../../components/IslandTabBar';
import { colors } from '../../theme';

export default function TabsLayout() {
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
