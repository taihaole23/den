// Onboarding step 1 of 2: "what should your roommates call you?"
// Name + colour. Continue saves them to Supabase (via src/state/MyStatus.tsx):
//   saving → the button's label fades into a spinner
//   saved  → success buzz, on to "find your suite" (or Home, if you're already in one)
//   failed → a friendly toast, and everything you typed stays put
// If you already have a saved profile, the boxes start out filled in with it.
// New and signed in with Google? The name box starts with your Google first name (change it
// freely; it's only a suggestion). Your Google photo is never used.

import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from '../../lib/haptics';

import { ColourSwatches } from '../../components/onboarding/ColourSwatches';
import { OnboardingHeader } from '../../components/onboarding/OnboardingHeader';
import { ProfileAvatar } from '../../components/onboarding/ProfileAvatar';
import { ReadyButton } from '../../components/onboarding/ReadyButton';
import { Toast, useToast } from '../../components/Toast';
import { suggestedFirstName } from '../../lib/auth';
import { usePendingInvite } from '../../lib/pendingInvite';
import { saveErrorCopy } from '../../lib/profileCopy';
import { useMyProfile } from '../../state/MyStatus';
import { useSuite } from '../../state/Suite';
import { colors, fonts, motion, pickableAvatarColors, radius, shadow, space, type } from '../../theme';
import type { AvatarColorKey } from '../../theme';

const SCREEN_PADDING = 20;
const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);
const BUTTON_HEIGHT = 56;
// Keep the spinner up at least this long, so a fast save doesn't just flicker.
const MIN_SPINNER_MS = 500;
const NAME_MAX = 24; // the name box's limit
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { me, savedProfile, updateProfile } = useMyProfile();
  const { savedSuite } = useSuite();
  const pendingInvite = usePendingInvite();
  const [name, setName] = useState(savedProfile?.name ?? '');
  const [color, setColor] = useState<AvatarColorKey>(savedProfile?.color ?? me.color);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const ready = name.trim().length > 0;

  // If the saved profile shows up a moment after this screen opens (it's fetched
  // when the app starts), fill it in, unless you've already started typing.
  const touched = useRef(false);
  useEffect(() => {
    if (savedProfile && !touched.current) {
      setName(savedProfile.name);
      setColor(savedProfile.color);
    }
  }, [savedProfile]);

  // Google's first name, if there is one. Only fills an empty, untouched box, so a saved
  // profile (above) or anything you've typed always wins.
  useEffect(() => {
    let alive = true;
    suggestedFirstName().then((first) => {
      if (!alive || !first || touched.current) return;
      setName((current) => (current === '' ? first.slice(0, NAME_MAX) : current));
    });
    return () => {
      alive = false;
    };
  }, []);

  const saveAndContinue = async () => {
    if (saving) return;
    setSaving(true);
    toast.hide();

    const [result] = await Promise.all([updateProfile({ name, color }), wait(MIN_SPINNER_MS)]);

    if (result.ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      // Already in a suite (e.g. signed back in on a new phone)? Nothing left to set up.
      if (savedSuite) router.replace('/');
      // Came from an invite link? Skip "find your suite." and go straight to its card.
      else if (pendingInvite) router.replace(`/join/${pendingInvite}`);
      else router.push('/onboarding/suite');
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      toast.show(saveErrorCopy[result.reason]);
    }
    setSaving(false); // (on success the next screen is already sliding over this one)
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + space.md,
            paddingBottom: insets.bottom + space.lg,
          },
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
            onChangeText={(text) => {
              touched.current = true;
              setName(text);
            }}
            placeholder="First name or nickname"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            autoCapitalize="words"
            autoComplete="given-name"
            autoCorrect={false}
            maxLength={NAME_MAX}
            returnKeyType="done"
            accessibilityLabel="Your name"
          />
        </Animated.View>

        <Animated.View entering={enter(180)} style={styles.field}>
          <Text style={styles.label}>Pick your colour</Text>
          <ColourSwatches
            options={pickableAvatarColors}
            value={color}
            onChange={(next) => {
              touched.current = true;
              setColor(next);
            }}
          />
        </Animated.View>

        <View style={styles.spacer} />

        <Animated.View entering={enter(240)}>
          <ReadyButton label="Continue" enabled={ready} busy={saving} onPress={saveAndContinue} />
        </Animated.View>
      </ScrollView>

      {/* Floats just above the Continue button. */}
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
