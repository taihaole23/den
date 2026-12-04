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

import { useEffect } from 'react';

import { checkSupabaseConnection } from '../lib/supabase';
import { MyStatusProvider } from '../state/MyStatus';
import { ShoppingListProvider } from '../state/ShoppingList';
import { SuiteProvider } from '../state/Suite';
import { colors } from '../theme';

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
    Figtree_800ExtraBold,
  });

  // Step 3 check: is the app talking to Supabase? Dev builds only; removed in Step 4.
  useEffect(() => {
    if (__DEV__) checkSupabaseConnection();
  }, []);

  // Wait for Figtree so text never flashes in the default font.
  if (!fontsLoaded) return null;

  return (
    // Needed once at the root so gestures (like pull-to-refresh) work anywhere.
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* Shared state (the suite, my status, the shopping list), readable from every screen below. */}
      <SuiteProvider>
        <MyStatusProvider>
          <ShoppingListProvider>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.background },
              }}
            >
              <Stack.Screen name="(tabs)" />
              {/* Swapped in for the tabs (router.replace), so there's no "back" into the app. */}
              <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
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
          </ShoppingListProvider>
        </MyStatusProvider>
      </SuiteProvider>
      <StatusBar style="dark" />
    </GestureHandlerRootView>
  );
}
