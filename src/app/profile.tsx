// Settings → Profile: "you." (design/Settings — your profile@2x.png)
//
//   - Big avatar: your emoji or initial in your colour (the same one onboarding uses). It and
//     its camera badge open "your avatar." (src/components/profile/AvatarSheet.tsx): pick an
//     emoji, or go back to your initial. It saves straight away, like a colour.
//   - "how your roommates see you": your row exactly as it looks on their Home, with your
//     real status. It changes as you type or pick a colour.
//   - Name: tap it and type. It saves by itself a moment after you stop typing, or when you
//     leave the box (Done, tapping elsewhere, going back). An empty name never saves: leave
//     the box empty and your old name comes back.
//   - Email: who you're signed in as.
//   - Your colour: 7 swatches. Tapping one saves straight away.
//
// Saving works like a status change (editProfile in src/state/MyStatus.tsx): the change shows
// everywhere at once, saves in the background, and if the save fails it's put back, with an
// error buzz and a toast. The little "saving… / saved" pill by the title says how it went.
// Roommates get the change live (0012_live_profiles.sql).
//
// Like the roommate page, this screen is see-through (src/app/_layout.tsx) and draws its own
// grey background, which fades in and out, so Settings underneath never has to re-draw.

import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from '../lib/haptics';
import { scheduleOnRN } from 'react-native-worklets';
import { Camera, ChevronLeft } from 'lucide-react-native';

import { RoommateRow } from '../components/home/RoommateRow';
import { ColourSwatches } from '../components/onboarding/ColourSwatches';
import { ProfileAvatar } from '../components/onboarding/ProfileAvatar';
import { PressableScale } from '../components/PressableScale';
import { AvatarSheet } from '../components/profile/AvatarSheet';
import { SaveIndicator } from '../components/profile/SaveIndicator';
import type { SheetHandle } from '../components/Sheet';
import type { SaveState } from '../components/profile/SaveIndicator';
import { Toast, useToast } from '../components/Toast';
import type { Profile } from '../lib/profile';
import { editCopy } from '../lib/profileCopy';
import { useMyStatus } from '../state/MyStatus';
import { useSession } from '../state/Session';
import { allAvatarColors, colors, fonts, motion, radius, shadow, space, type } from '../theme';
import type { AvatarColorKey } from '../theme';

const SCREEN_PADDING = 20;
const NAME_MAX = 24; // same as onboarding (the database allows 30)
const SAVE_AFTER_TYPING_MS = 900; // a pause this long in typing saves the name
const SWATCH_GAP = 8;

const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

export default function ProfileScreen() {
  const { userId } = useSession();
  // Signed out (say, this page was open in a browser tab): the tabs know where to go.
  if (!userId) return <Redirect href="/" />;
  return <ProfilePage userId={userId} />;
}

function ProfilePage({ userId }: { userId: string }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { email } = useSession();
  const { me, myView, editProfile } = useMyStatus(); // `me` = what's showing, including a save on its way
  const toast = useToast();

  // ─── The name box ───
  // null = not being edited: the box just shows my name. A string = what's typed so far.
  const [draft, setDraft] = useState<string | null>(null);
  const draftRef = useRef(draft);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shownName = draft?.trim() || me.name; // what the avatar and preview show
  // The latest name, colour and emoji on screen, for saves that start later (after a typing pause).
  const latest = useRef<Profile>({ name: me.name, color: me.color, emoji: me.emoji ?? null });
  useEffect(() => {
    draftRef.current = draft;
    latest.current = { name: me.name, color: me.color, emoji: me.emoji ?? null };
  });

  // ─── Saving ───
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveCount, setSaveCount] = useState(0);

  const save = useCallback(
    async (next: Profile, what: 'name' | 'colour' | 'avatar') => {
      setSaveState('saving');
      setSaveCount((n) => n + 1);
      const result = await editProfile(next);
      if (!result.latest) return; // a newer change is saving: that one gets the say
      if (result.ok) {
        setSaveState('saved');
        return;
      }
      setSaveState('idle');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      toast.show(editCopy.failed(result.reason, what, result.kept));
      // The name went back to the old one: if the box still has the one that failed, show the old one too.
      if (what === 'name' && draftRef.current?.trim() === next.name) setDraft(null);
    },
    [editProfile, toast]
  );

  // Save what's typed, if it's a real change. Empty → nothing saved (the old name comes back on blur).
  const saveName = useCallback(() => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = null;
    const name = draftRef.current?.trim();
    if (!name || name === latest.current.name) return;
    save({ ...latest.current, name }, 'name');
  }, [save]);

  const onChangeName = (text: string) => {
    setDraft(text);
    draftRef.current = text;
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(saveName, SAVE_AFTER_TYPING_MS);
  };

  const onNameDone = () => {
    saveName();
    setDraft(null); // back to showing my name (the new one, if it saved; the old one if it was empty)
  };

  const pickColour = (color: AvatarColorKey) => {
    // A name still waiting to save goes along with it.
    const typed = draftRef.current?.trim();
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = null;
    save({ ...latest.current, name: typed || latest.current.name, color }, 'colour');
  };

  // ─── The avatar sheet ───
  const [picking, setPicking] = useState(false);
  const avatarSheet = useRef<SheetHandle>(null);

  const pickEmoji = (emoji: string | null) => {
    // Same as a colour: a name still waiting to save goes along with it.
    const typed = draftRef.current?.trim();
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = null;
    save({ ...latest.current, name: typed || latest.current.name, emoji }, 'avatar');
  };

  // Leaving with a name still waiting to save: save it on the way out (only when the page
  // really closes, hence the ref and the empty list).
  const saveNameRef = useRef(saveName);
  useEffect(() => {
    saveNameRef.current = saveName;
  });
  useEffect(() => () => saveNameRef.current(), []);

  // ─── Opening and closing ───
  const backdrop = useSharedValue(0);
  const content = useSharedValue(1);
  useEffect(() => {
    backdrop.set(withTiming(1, { duration: motion.fast }));
  }, [backdrop]);

  const closing = useRef(false);
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    saveName();
    const go = () => (router.canGoBack() ? router.back() : router.replace('/settings'));
    content.set(withTiming(0, { duration: motion.fast }));
    backdrop.set(
      withTiming(0, { duration: motion.normal }, (finished) => {
        if (finished) scheduleOnRN(go);
      })
    );
  }, [router, saveName, content, backdrop]);

  // Android's back button, while this page is the one on screen.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (picking) avatarSheet.current?.close(); // the sheet first, then the page
        else close();
        return true;
      });
      return () => sub.remove();
    }, [close, picking])
  );

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));
  const contentStyle = useAnimatedStyle(() => ({ opacity: content.value }));

  // Seven swatches across, as big as fit (48 at most).
  const swatch = Math.min(48, Math.floor((width - SCREEN_PADDING * 2 - 4 - SWATCH_GAP * 6) / 7));

  return (
    <View style={styles.screen}>
      <Animated.View pointerEvents="none" style={[styles.backdrop, backdropStyle]} />

      <Animated.View style={[styles.fill, contentStyle]}>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xxl },
          ]}
          keyboardShouldPersistTaps="handled" // a swatch or Back works on the first tap, keyboard up or not
          showsVerticalScrollIndicator={false}
        >
          <Animated.View entering={enter(0)} style={styles.header}>
            <PressableScale onPress={close} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
              <ChevronLeft size={26} color={colors.text} strokeWidth={2.2} />
            </PressableScale>
            <Text style={[type.title, styles.title]}>you.</Text>
            <SaveIndicator state={saveState} count={saveCount} />
          </Animated.View>

          <Animated.View entering={enter(60)} style={styles.avatarBlock}>
            <PressableScale
              onPress={() => setPicking(true)}
              accessibilityRole="button"
              accessibilityLabel="Change your avatar"
            >
              <ProfileAvatar name={shownName} color={me.color} emoji={me.emoji} />
              <View style={styles.badge}>
                <Camera size={20} color={colors.card} strokeWidth={2.2} />
              </View>
            </PressableScale>
          </Animated.View>

          <Animated.View entering={enter(120)} style={styles.section}>
            <Text style={styles.sectionLabel}>how your roommates see you</Text>
            <RoommateRow person={{ id: userId, name: shownName, color: me.color, emoji: me.emoji }} view={myView} />
          </Animated.View>

          <Animated.View entering={enter(180)} style={styles.card}>
            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>Name</Text>
              <TextInput
                value={draft ?? me.name}
                onChangeText={onChangeName}
                onBlur={onNameDone}
                onSubmitEditing={onNameDone}
                style={[styles.fieldValue, styles.nameInput]}
                placeholder="Your name"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoComplete="given-name"
                autoCorrect={false}
                maxLength={NAME_MAX}
                returnKeyType="done"
                accessibilityLabel="Your name"
              />
            </View>
            <View style={styles.divider} />
            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>Email</Text>
              <Text style={[styles.fieldValue, styles.email]} numberOfLines={1}>
                {email ?? ''}
              </Text>
            </View>
          </Animated.View>

          <Animated.View entering={enter(240)} style={styles.section}>
            <Text style={styles.sectionLabel}>your colour</Text>
            <ColourSwatches options={allAvatarColors} value={me.color} onChange={pickColour} size={swatch} />
          </Animated.View>
        </ScrollView>
      </Animated.View>

      {picking && (
        <View style={StyleSheet.absoluteFill}>
          <AvatarSheet
            ref={avatarSheet}
            person={{ name: shownName, color: me.color, emoji: me.emoji }}
            onPick={pickEmoji}
            onClosed={() => setPicking(false)}
          />
        </View>
      )}

      <Toast toast={toast.current} bottom={insets.bottom + space.lg} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1, // no background of its own: see `backdrop`
  },
  fill: {
    flex: 1,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.background,
  },
  content: {
    paddingHorizontal: SCREEN_PADDING,
    gap: space.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
  },
  title: {
    flex: 1,
  },
  backButton: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  avatarBlock: {
    alignItems: 'center',
    marginVertical: space.sm,
  },
  // The camera badge, tucked onto the avatar's bottom-right edge (design).
  badge: {
    position: 'absolute',
    right: -6,
    bottom: -2,
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: colors.primary,
    borderWidth: 3,
    borderColor: colors.background, // the page colour, so it looks cut out of the circle
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    gap: space.md,
  },
  sectionLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
    marginLeft: 2,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.cardLg,
    ...shadow.card,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    paddingHorizontal: space.lg,
    gap: space.md,
  },
  fieldLabel: {
    width: 64,
    fontFamily: fonts.semiBold,
    fontSize: 16,
    color: colors.textMuted,
  },
  fieldValue: {
    flex: 1,
    fontSize: 17,
    color: colors.text,
  },
  nameInput: {
    fontFamily: fonts.bold,
    height: 60, // the whole row is the tap target
  },
  email: {
    fontFamily: fonts.medium,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.hairline,
    marginLeft: space.lg,
  },
});
