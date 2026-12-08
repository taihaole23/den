// Onboarding, after "Start a new suite": "name your suite."
// One text box. The button turns black once there's a name. Tapping it creates the
// suite for real (create_suite in the database, via src/state/Suite.tsx):
//   creating → the label fades into a spinner
//   created  → success buzz, on to the Invite screen with the real code + QR
//   failed   → a friendly toast, and the name you typed stays put
//   already in a suite → "Taking you there…", then Home

import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from '../../lib/haptics';

import { OnboardingHeader } from '../../components/onboarding/OnboardingHeader';
import { ReadyButton } from '../../components/onboarding/ReadyButton';
import { Toast, useToast } from '../../components/Toast';
import { suiteErrorCopy } from '../../lib/suiteCopy';
import { useSuite } from '../../state/Suite';
import { colors, fonts, motion, radius, shadow, space, type } from '../../theme';

const SCREEN_PADDING = 20;
const BUTTON_HEIGHT = 56;
const MIN_SPINNER_MS = 500; // so a fast reply doesn't just flicker the spinner
const TAKE_YOU_THERE_MS = 1400; // time to read "Taking you there…"
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

export default function NameSuiteScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { createSuite } = useSuite();
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const toast = useToast();
  const ready = name.trim().length > 0;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const create = async () => {
    if (!ready || creating) return; // the keyboard's "done" can get here with an empty box
    setCreating(true);
    toast.hide();

    const [result] = await Promise.all([createSuite(name), wait(MIN_SPINNER_MS)]);

    if (result.ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      // replace, so "back" can't bring you to this form for a suite that now exists.
      router.replace('/onboarding/invite');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    if (result.reason === 'alreadyInSuite') {
      toast.show(suiteErrorCopy.alreadyInSuite(result.suite?.name ?? null));
      timer.current = setTimeout(() => router.replace('/'), TAKE_YOU_THERE_MS);
      return; // keep the spinner: we're on our way
    }
    toast.show(suiteErrorCopy[result.reason]);
    setCreating(false);
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.lg },
        ]}
        keyboardShouldPersistTaps="handled" // so the button works on the first tap with the keyboard up
        showsVerticalScrollIndicator={false}
      >
        <OnboardingHeader />

        <Animated.View entering={enter(0)} style={styles.titleBlock}>
          <Text style={type.title}>name your suite.</Text>
          <Text style={styles.subtitle}>Room number, nickname, whatever sticks. You can change it later.</Text>
        </Animated.View>

        <Animated.View entering={enter(60)} style={styles.field}>
          <Text style={styles.label}>Suite name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            onSubmitEditing={create}
            placeholder="Suite 4B"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            autoCapitalize="words"
            autoCorrect={false}
            maxLength={24}
            returnKeyType="done"
            accessibilityLabel="Suite name"
          />
        </Animated.View>

        <View style={styles.spacer} />

        <Animated.View entering={enter(120)}>
          <ReadyButton label="Create suite" enabled={ready} busy={creating} onPress={create} />
        </Animated.View>
      </ScrollView>

      {/* Floats just above the button. */}
      <Toast toast={toast.current} bottom={insets.bottom + space.lg + BUTTON_HEIGHT + space.md} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: SCREEN_PADDING,
  },
  titleBlock: {
    marginTop: space.xl + 4,
    gap: space.sm,
  },
  subtitle: {
    ...type.bodyLarge,
    color: colors.textMuted,
  },
  // Same look as the name field on the profile step.
  field: {
    marginTop: space.xxl,
    gap: space.md,
  },
  label: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
    marginLeft: 2,
  },
  input: {
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    paddingHorizontal: space.xl - 4,
    fontFamily: fonts.semiBold,
    fontSize: 17,
    color: colors.text,
    ...shadow.card,
  },
  spacer: {
    flexGrow: 1,
    minHeight: space.xxl,
  },
});
