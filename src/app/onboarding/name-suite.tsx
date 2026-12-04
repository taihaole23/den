// Onboarding, after "Start a new suite": "name your suite."
// One text box. The button turns black once there's a name, then the name is
// saved into shared state (src/state/Suite.tsx) and the Invite screen uses it.

import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { OnboardingHeader } from '../../components/onboarding/OnboardingHeader';
import { ReadyButton } from '../../components/onboarding/ReadyButton';
import { useSuite } from '../../state/Suite';
import { colors, fonts, motion, radius, shadow, space, type } from '../../theme';

const SCREEN_PADDING = 20;
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

export default function NameSuiteScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { startSuite } = useSuite();
  const [name, setName] = useState('');
  const ready = name.trim().length > 0;

  const create = () => {
    if (!ready) return; // the keyboard's "done" can get here with an empty box
    startSuite(name);
    router.push('/onboarding/invite');
  };

  return (
    <ScrollView
      style={styles.screen}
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
        <ReadyButton label="Create suite" enabled={ready} onPress={create} />
      </Animated.View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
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
