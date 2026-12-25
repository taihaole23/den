// Root layout: the first thing Expo Router renders.
// It loads our fonts, then shows a Stack so screens (like "change status")
// can slide up on top of the tabs.
//
// Desktop board (web, 768px+ wide): screens outside the tabs (onboarding, the join card,
// Profile and the other Settings pages) would stretch a phone layout across a laptop. There they
// sit in a centred column up to COLUMN_WIDTH wide on the app's grey instead. The see-through
// pages get a solid grey behind them on the board, so the board doesn't show down the sides.
// Sheets (Change status, Invite) keep their full-window dim; Sheet.tsx narrows the sheet itself.

import '../lib/webPointerFix'; // must run before any gestures do
import { useEffect } from 'react';
import { AppState, Platform, useWindowDimensions } from 'react-native';
import type { ViewStyle } from 'react-native';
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
import { PlansToast } from '../components/plans/PlansToast';
import { WebSplash } from '../components/WebSplash';
import { LiveUpdates } from '../state/LiveUpdates';
import { MyLocationProvider } from '../state/MyLocation';
import { MyStatusProvider } from '../state/MyStatus';
import { NotificationPrefsProvider } from '../state/NotificationPrefs';
import { PlansProvider } from '../state/Plans';
import { RoommateSpotsProvider } from '../state/RoommateSpots';
import { SessionProvider, useSession } from '../state/Session';
import { ShoppingListProvider } from '../state/ShoppingList';
import { SuiteProvider } from '../state/Suite';
import { maybeAutoImport } from '../lib/calendar/sync';
import { startPush } from '../lib/push';
import { useIsBoard } from '../lib/useIsBoard';
import { colors } from '../theme';

// Once, as den. opens (outside the component, so it doesn't wait for fonts or sign-in):
// creates the Android "status" channel, shows pings while the app is open, and listens for taps.
// Does nothing on web.
startPush();

const COLUMN_WIDTH = 520;
const seeThrough: ViewStyle = { backgroundColor: 'transparent' };

export default function RootLayout() {
  const isBoard = useIsBoard();
  const { width } = useWindowDimensions();
  // Board: equal space each side, so the screen inside is at most COLUMN_WIDTH wide.
  const column: ViewStyle | null = isBoard
    ? { backgroundColor: colors.background, paddingHorizontal: Math.max(0, (width - COLUMN_WIDTH) / 2) }
    : null;
  // Full screens (onboarding, join): grey either way, in the column on the board.
  const fullScreen: ViewStyle = column ?? { backgroundColor: colors.background };
  // See-through pages (Profile, Notifications…): see-through on a phone, the column on the board.
  const page: ViewStyle = column ?? seeThrough;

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
                  {/* Plans I'm in, and when suitemates are busy with others. */}
                  <PlansProvider>
                  {/* Draws nothing: keeps all of the above in step with roommates' changes (Realtime). */}
                  <LiveUpdates />
                  {/* Draws nothing: on the website, fades the "den." splash once a screen is up. */}
                  <WebSplash />
                  {/* Draws nothing: copies my phone calendar in when den. opens (calendar/sync.ts). */}
                  <CalendarAutoImport />
                  <Stack
                    screenOptions={{
                      headerShown: false,
                      contentStyle: { backgroundColor: colors.background },
                    }}
                  >
                    {/* The tabs send you to onboarding first if you're signed out or not set up yet. */}
                    <Stack.Screen name="(tabs)" />
                    {/* Swapped in for the tabs (router.replace), so there's no "back" into the app. */}
                    <Stack.Screen name="onboarding" options={{ animation: 'fade', contentStyle: fullScreen }} />
                    {/* Tapped an invite link (https://den.ericzhong.ca/join/CODE): "Join Suite 4B?".
                    Fades in like onboarding; you always leave it with router.replace. */}
                    <Stack.Screen name="join/[code]" options={{ animation: 'fade', contentStyle: fullScreen }} />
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
                        contentStyle: page,
                      }}
                    />
                    {/* Profile → Email → Change. See-through too, on top of Profile. */}
                    <Stack.Screen
                      name="change-email"
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        contentStyle: page,
                      }}
                    />
                    {/* Settings → Location sharing. See-through like profile. */}
                    <Stack.Screen
                      name="location-sharing"
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        contentStyle: page,
                      }}
                    />
                    {/* Settings → Help and feedback, and Settings → Open source. See-through like profile. */}
                    <Stack.Screen
                      name="help"
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        contentStyle: page,
                      }}
                    />
                    <Stack.Screen
                      name="licenses"
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        contentStyle: page,
                      }}
                    />
                    {/* Settings → Notifications, and its Quiet hours page on top. See-through
                    like profile: each fades its own background in, so the page underneath stays put. */}
                    <Stack.Screen
                      name="notifications"
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        contentStyle: page,
                      }}
                    />
                    {/* Profile → Calendar ("your calendar."), also opened from my own roommate page.
                    See-through like profile; its sheets are drawn inside it. */}
                    <Stack.Screen
                      name="calendar"
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        contentStyle: page,
                      }}
                    />
                    {/* "Free this week" → "See exact times": the detailed week, a sheet over
                    whichever page opened it (roommate page, Profile, calendar). */}
                    <Stack.Screen
                      name="week/[id]"
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        contentStyle: { backgroundColor: 'transparent' },
                      }}
                    />
                    {/* A ticket on Home, tapped: everyone's answer. Its own sheet, like the week. */}
                    <Stack.Screen
                      name="plan/[id]"
                      options={{
                        presentation: 'transparentModal',
                        animation: 'none',
                        contentStyle: { backgroundColor: 'transparent' },
                      }}
                    />
                    {/* Making or changing a plan: "what's the plan?" then "when's good?". */}
                    <Stack.Screen
                      name="plan/new"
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
                        contentStyle: page,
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
                  {/* "You're in. Eric will know": above every screen, so it outlives the sheet it's about. */}
                  <PlansToast />
                  </PlansProvider>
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

// Keeps my week up to date: imports my calendars when den. opens, each time it comes back to the
// front, and every 30 seconds while it's open on a phone (the website only has pasted links, which
// are checked every 10 minutes at most). Never shows a popup.
const CALENDAR_CHECK_MS = 30_000;
function CalendarAutoImport() {
  const { userId } = useSession();
  useEffect(() => {
    if (!userId) return;
    maybeAutoImport(userId, true); // den. just opened (or the page was refreshed): check everything
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') maybeAutoImport(userId);
    });
    const timer =
      Platform.OS === 'web'
        ? undefined
        : setInterval(() => {
            if (AppState.currentState === 'active') maybeAutoImport(userId);
          }, CALENDAR_CHECK_MS);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [userId]);
  return null;
}
