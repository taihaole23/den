// Onboarding: Welcome → Email → Code → Profile → Find your suite → (Start a new suite:) Name your suite → Invite.
// Its own little stack, so each step slides in over the last and "back" works.
// The app gets here from Settings → "Restart onboarding" (for now, during development).

import { Stack } from 'expo-router/stack';

import { colors } from '../../theme';

const stepOptions = {
  presentation: 'transparentModal',
  animation: 'slide_from_right',
} as const;

export default function OnboardingLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" />
      {/* transparentModal keeps the step underneath on screen. With a normal push,
          the web hides it, and its entrance animations replay when you come back. */}
      <Stack.Screen name="email" options={stepOptions} />
      <Stack.Screen name="code" options={stepOptions} />
      <Stack.Screen name="profile" options={stepOptions} />
      <Stack.Screen name="suite" options={stepOptions} />
      <Stack.Screen name="name-suite" options={stepOptions} />
      <Stack.Screen name="invite" options={stepOptions} />
    </Stack>
  );
}
