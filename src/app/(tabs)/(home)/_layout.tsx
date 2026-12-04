// The Home tab is a little stack of its own: the "who's home." list, with
// roommate pages pushed on top. Living inside the tab keeps the island tab bar
// on screen (with Home still highlighted), and tapping Home pops back to the list.

import { Stack } from 'expo-router/stack';

import { colors } from '../../../theme';

export default function HomeStackLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" />
      {/* See-through, with no built-in animation: the roommate screen draws its
          own background and fades it in and out while the avatar flies (see
          roommate/[id].tsx). Being see-through also keeps the list underneath
          on screen; on web a hidden screen replays all its entrance animations
          when it comes back. */}
      <Stack.Screen
        name="roommate/[id]"
        options={{
          presentation: 'transparentModal',
          animation: 'none',
          contentStyle: { backgroundColor: 'transparent' },
        }}
      />
    </Stack>
  );
}
