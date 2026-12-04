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

import { MyStatusProvider } from '../state/MyStatus';
import { ShoppingListProvider } from '../state/ShoppingList';
import { colors } from '../theme';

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
      {/* Shared state (my status, the shopping list), readable from every screen below. */}
      <MyStatusProvider>
        <ShoppingListProvider>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.background },
            }}
          >
            <Stack.Screen name="(tabs)" />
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
            <Stack.Screen name="invite" options={{ presentation: 'modal' }} />
          </Stack>
        </ShoppingListProvider>
      </MyStatusProvider>
      <StatusBar style="dark" />
    </GestureHandlerRootView>
  );
}
