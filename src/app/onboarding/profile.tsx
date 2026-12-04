// Onboarding step 1 of 2: "what should your roommates call you?"
// Name + colour. Continue saves them into shared state (src/state/MyStatus.tsx),
// so Home shows your name and colour straight away.

import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';

import { ColourSwatches } from '../../components/onboarding/ColourSwatches';
import { OnboardingHeader } from '../../components/onboarding/OnboardingHeader';
import { ProfileAvatar } from '../../components/onboarding/ProfileAvatar';
import { ReadyButton } from '../../components/onboarding/ReadyButton';
import { useMyStatus } from '../../state/MyStatus';
import { colors, fonts, motion, pickableAvatarColors, radius, shadow, space, type } from '../../theme';
import type { AvatarColorKey } from '../../theme';

const SCREEN_PADDING = 20;
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { me, updateProfile } = useMyStatus();
  const [name, setName] = useState('');
  const [color, setColor] = useState<AvatarColorKey>(me.color);
  const ready = name.trim().length > 0;

  const saveAndContinue = () => {
    updateProfile({ name, color });
    router.push('/onboarding/suite');
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.lg },
      ]}
      // Lets you tap a swatch or Continue while the keyboard is up (first tap counts).
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <OnboardingHeader step={0} count={2} />

      <Animated.View entering={enter(0)} style={styles.titleBlock}>
        <Text style={type.title}>what should your roommates call you?</Text>
      </Animated.View>

      <Animated.View entering={enter(60)} style={styles.avatarBlock}>
        <ProfileAvatar name={name} color={color} />
      </Animated.View>

      <Animated.View entering={enter(120)} style={styles.field}>
        <Text style={styles.label}>Your name</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="First name or nickname"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          autoCapitalize="words"
          autoComplete="given-name"
          autoCorrect={false}
          maxLength={24}
          returnKeyType="done"
          accessibilityLabel="Your name"
        />
      </Animated.View>

      <Animated.View entering={enter(180)} style={styles.field}>
        <Text style={styles.label}>Pick your colour</Text>
        <ColourSwatches options={pickableAvatarColors} value={color} onChange={setColor} />
      </Animated.View>

      <View style={styles.spacer} />

      <Animated.View entering={enter(240)}>
        <ReadyButton label="Continue" enabled={ready} onPress={saveAndContinue} />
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
  },
  avatarBlock: {
    alignItems: 'center',
    marginTop: space.xxl,
    marginBottom: space.xl,
  },
  field: {
    marginTop: space.xl,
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
