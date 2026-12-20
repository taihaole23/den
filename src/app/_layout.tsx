// Root layout: the first thing Expo Router renders.
// It loads our fonts, then shows a Stack so screens (like "change status")
// can slide up on top of the tabs.

import '../lib/webPointerFix'; // must run before any gestures do
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { Stack } from 'expo-router/stack';
import {
  useFonts,
  Figtree_500Medium,
  Figtree_600SemiBold,
  Figtree_700Bold,
  Figtree_800ExtraBold,
} from '@expo-google-fonts/figtree';

import { FakeOfflineBadge } from '../components/FakeOfflineBadge';
import { LiveUpdates } from '../state/LiveUpdates';
import { MyLocationProvider } from '../state/MyLocation';
import { MyStatusProvider } from '../state/MyStatus';
import { NotificationPrefsProvider } from '../state/NotificationPrefs';
import { RoommateSpotsProvider } from '../state/RoommateSpots';
import { SessionProvider } from '../state/Session';
import { ShoppingListProvider } from '../state/ShoppingList';
import { SuiteProvider } from '../state/Suite';
import { startPush } from '../lib/push';
import { colors } from '../theme';

// Once, as den. opens (outside the component, so it doesn't wait for fonts or sign-in):
// creates the Android "status" channel, shows pings while the app is open, and listens for taps.
// Does nothing on web.
startPush();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
    Figtree_800ExtraBold,
  });

  // Wait for Figtree so text never flashes in the default font.
  if (!fontsLoaded) return null;

  return (
    // Needed once at the root so gestures (like pull-to-refresh) work anywhere.
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* Shared state, readable from every screen below. Session (who's signed in) comes
          first, because the suite and my profile load for whoever that is. */}
      <SessionProvider>
        <SuiteProvider>
          <MyStatusProvider>
            {/* My spot on the Map: followed only while den. is open, and only if I've switched it on. */}
            <MyLocationProvider>
              {/* Suitemates' spots on the Map (from the database, kept up to date live). */}
              <RoommateSpotsProvider>
                <ShoppingListProvider>
                  {/* My notification switches and mutes (Settings → Notifications). */}
                  <NotificationPrefsProvider>
                  {/* Draws nothing: keeps all of the above in step with roommates' changes (Realtime). */}
                  <LiveUpdates />
                  <Stack
                    screenOptions={{
                      headerShown: false,
                      contentStyle: { backgroundColor: colors.background },
                    }}
                  >
                    {/* The tabs send you to onboarding first if you're signed out or not set up yet. */}
                    <Stack.Screen name="(tabs)" />
                    {/* Swapped in for the tabs (router.replace), so there's no "back" into the app. */}
                    <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
                    {/* Tapped an invite link (https://den.ericzhong.ca/join/CODE): "Join Suite 4B?".
                    Fades in like onboarding; you always leave it with router.replace. */}
                    <Stack.Screen name="join/[code]" options={{ animation: 'fade' }} />
                    {/* See-through, with no built-in animation: the screen draws its own
                    sheet that slides up over the tabs (and can be swiped down). */}
                    <Stack.Screen
                      name="status"
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        contentStyle: { backgroundColor: 'transparent' },
                      }}
                    />
                    {/* Settings → Profile. See-through too: it fades its own background in and
                    out, so Settings underneath stays put (and doesn't replay its entrance on web). */}
                    <Stack.Screen
                      name="profile"
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        contentStyle: { backgroundColor: 'transparent' },
                      }}
                    />
                    {/* Profile → Email → Change. See-through too, on top of Profile. */}
                    <Stack.Screen
                      name="change-email"
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        contentStyle: { backgroundColor: 'transparent' },
                      }}
                    />
                    {/* Settings → Location sharing (a stand-in for now). See-through like profile. */}
                    <Stack.Screen
                      name="location-sharing"
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        contentStyle: { backgroundColor: 'transparent' },
                      }}
                    />
                    {/* Settings → Notifications, and its Quiet hours page on top. See-through
                    like profile: each fades its own background in, so the page underneath stays put. */}
                    <Stack.Screen
                      name="notifications"
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        contentStyle: { backgroundColor: 'transparent' },
                      }}
                    />
                    <Stack.Screen
                      name="quiet-hours"
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        contentStyle: { backgroundColor: 'transparent' },
                      }}
                    />
                    {/* "find your suite." → ⌗: the QR scanner (phones only). See-through, fades
                    its own background in, so "find your suite." underneath stays put. */}
                    <Stack.Screen
                      name="scan"
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        contentStyle: { backgroundColor: 'transparent' },
                      }}
                    />
                    {/* Same as status: a see-through screen that draws its own sheet. */}
                    <Stack.Screen
                      name="invite"
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        contentStyle: { backgroundColor: 'transparent' },
                      }}
                    />
                  </Stack>
                  </NotificationPrefsProvider>
                </ShoppingListProvider>
              </RoommateSpotsProvider>
            </MyLocationProvider>
          </MyStatusProvider>
        </SuiteProvider>
      </SessionProvider>
      {/* Development only: shows on top of every screen while "Pretend I'm offline" is on. */}
      <FakeOfflineBadge />
      <StatusBar style="dark" />
    </GestureHandlerRootView>
  );
}
