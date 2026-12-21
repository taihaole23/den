// Settings → Profile: "you." (design/Settings — your profile@2x.png)
//
//   - Big avatar: your photo, emoji or initial in your colour (the same one onboarding uses).
//     It and its camera badge open "your avatar." (src/components/profile/AvatarSheet.tsx):
//     take or choose a photo, pick an emoji, or go back to your initial. It saves straight
//     away, like a colour.
//   - A photo: picked → made a clean 512 × 512 JPEG with no location in it → shown at once
//     (from the phone's copy) while it uploads → saved as your photo → your old photo's file
//     is deleted. One photo at a time: the badge shows a spinner until it's done.
//     (choosePhoto below; the parts are in src/lib/avatarPhoto.ts.)
//   - "how your roommates see you": your row exactly as it looks on their Home, with your
//     real status. It changes as you type or pick a colour.
//   - Name: tap it and type. It saves by itself a moment after you stop typing, or when you
//     leave the box (Done, tapping elsewhere, going back). An empty name never saves: leave
//     the box empty and your old name comes back.
//   - Email: who you're signed in as.
//   - Your colour: 7 swatches. Tapping one saves straight away.
//   - calendar: a "Calendar" row (Off / 2 shared) into "your calendar." (src/app/calendar.tsx).
//     The count loads again each time this page comes back into view. (The preview of my week
//     lives at the bottom of Home.)
//   - account: "Delete account", hold to confirm (HoldToConfirmRow, like Leave suite). It asks
//     our delete-account Edge Function to delete me (src/lib/account.ts), then signs out here;
//     the Redirect below then sends me to Welcome.
//
// Saving works like a status change (editProfile in src/state/MyStatus.tsx): the change shows
// everywhere at once, saves in the background, and if the save fails it's put back, with an
// error buzz and a toast. The little "saving… / saved" pill by the title says how it went.
// Roommates get the change live (0012_live_profiles.sql).
//
// Like the roommate page, this screen is see-through (src/app/_layout.tsx) and draws its own
// grey background, which fades in and out, so Settings underneath never has to re-draw.

import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from '../lib/haptics';
import { Camera, ChevronLeft } from 'lucide-react-native';

import { RoommateRow } from '../components/home/RoommateRow';
import { HoldToConfirmRow } from '../components/HoldToConfirmRow';
import { ColourSwatches } from '../components/onboarding/ColourSwatches';
import { ProfileAvatar } from '../components/onboarding/ProfileAvatar';
import { PressableScale } from '../components/PressableScale';
import { Group, Row } from '../components/settings/SettingsList';
import { AvatarSheet } from '../components/profile/AvatarSheet';
import { SaveIndicator } from '../components/profile/SaveIndicator';
import type { SheetHandle } from '../components/Sheet';
import type { SaveState } from '../components/profile/SaveIndicator';
import { Toast, useToast } from '../components/Toast';
import { deleteMyAccount } from '../lib/account';
import { loadSources } from '../lib/calendar/sync';
import { calendarCopy, settingsRowValue } from '../lib/calendarCopy';
import { deletePhotoFile, newPhotoPath, pickPhoto, preparePhoto, tidyMyPhotos, uploadMyPhoto } from '../lib/avatarPhoto';
import type { PhotoProblem } from '../lib/avatarPhoto';
import { primePhoto } from '../lib/photoLinks';
import type { Profile } from '../lib/profile';
import { deleteCopy, deleteWarning, editCopy, photoCopy } from '../lib/profileCopy';
import { useMyStatus } from '../state/MyStatus';
import { useSession } from '../state/Session';
import { useSuite } from '../state/Suite';
import { useScreenFade } from '../lib/useScreenFade';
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
  // The latest name, colour, emoji and photo on screen, for saves that start later (after a typing pause).
  const latest = useRef<Profile>({ name: me.name, color: me.color, emoji: me.emoji ?? null, photo: me.photo ?? null });
  useEffect(() => {
    draftRef.current = draft;
    latest.current = { name: me.name, color: me.color, emoji: me.emoji ?? null, photo: me.photo ?? null };
  });

  // ─── Saving ───
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveCount, setSaveCount] = useState(0);

  // Hands back whether it saved (the photo code needs to know which file to delete).
  const save = useCallback(
    async (next: Profile, what: 'name' | 'colour' | 'avatar') => {
      setSaveState('saving');
      setSaveCount((n) => n + 1);
      const result = await editProfile(next);
      if (!result.latest) return result.ok; // a newer change is saving: that one gets the say
      if (result.ok) {
        setSaveState('saved');
        return true;
      }
      setSaveState('idle');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      toast.show(editCopy.failed(result.reason, what, result.kept));
      // The name went back to the old one: if the box still has the one that failed, show the old one too.
      if (what === 'name' && draftRef.current?.trim() === next.name) setDraft(null);
      return false;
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

  // The name, as it should be saved along with an avatar change: a name still waiting to save
  // goes along with it (same as a colour).
  const nameToSave = () => {
    const typed = draftRef.current?.trim();
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = null;
    return typed || latest.current.name;
  };

  // An emoji (or null = my initial). A photo beats an emoji, so this takes the photo away too,
  // and once that's saved, its file is deleted.
  const pickEmoji = async (emoji: string | null) => {
    const oldPhoto = latest.current.photo;
    const saved = await save({ ...latest.current, name: nameToSave(), emoji, photo: null }, 'avatar');
    if (saved && oldPhoto) deletePhotoFile(oldPhoto);
  };

  // ─── A photo ───
  const [photoBusy, setPhotoBusy] = useState(false); // one photo at a time
  const photoBusyRef = useRef(false);
  const [uploading, setUploading] = useState<string | null>(null); // the new photo's path, shown while it uploads
  const shownPhoto = uploading ?? me.photo ?? null;

  const photoFailed = (reason: PhotoProblem | 'pickFailed') => {
    setSaveState('idle');
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    toast.show(photoCopy[reason]);
  };

  const choosePhoto = async (from: 'camera' | 'library') => {
    if (photoBusyRef.current) return;
    photoBusyRef.current = true;
    try {
      // 1. The camera or the photo picker. Backing out is fine: nothing happens.
      const picked = await pickPhoto(from);
      if (!picked.ok) {
        if (picked.reason !== 'cancelled') photoFailed(picked.reason === 'denied' ? 'denied' : 'pickFailed');
        return;
      }
      setPhotoBusy(true);
      setSaveState('saving');
      setSaveCount((n) => n + 1);

      // 2. A clean 512 × 512 JPEG, checked for location data.
      const prepared = await preparePhoto(picked.uri);
      if (!prepared.ok) return photoFailed(prepared.reason);

      // 3. On screen right away, from the phone's own copy, while it uploads.
      const path = newPhotoPath(userId);
      primePhoto(path, prepared.photo.previewUri);
      setUploading(path);

      // 4. Upload. Folder full (old files a failed delete left behind)? Clear them out, try once more.
      let upload = await uploadMyPhoto(path, prepared.photo);
      if (!upload.ok && upload.reason === 'full' && (await tidyMyPhotos(userId, latest.current.photo))) {
        upload = await uploadMyPhoto(path, prepared.photo);
      }
      if (!upload.ok) {
        setUploading(null);
        return photoFailed(upload.reason);
      }

      // 5. Save it as my photo (shows everywhere at once, rolls back if it fails, like an emoji).
      const oldPhoto = latest.current.photo;
      const saving = save({ ...latest.current, name: nameToSave(), photo: path }, 'avatar');
      setUploading(null); // the save's own "on screen right away" has taken over
      // 6. Tidy up: saved → the old photo's file goes. Not saved → the new one does.
      if (await saving) {
        if (oldPhoto) deletePhotoFile(oldPhoto);
      } else {
        deletePhotoFile(path);
      }
    } finally {
      photoBusyRef.current = false;
      setPhotoBusy(false);
    }
  };

  // Leaving with a name still waiting to save: save it on the way out (only when the page
  // really closes, hence the ref and the empty list).
  const saveNameRef = useRef(saveName);
  useEffect(() => {
    saveNameRef.current = saveName;
  });
  useEffect(() => () => saveNameRef.current(), []);

  // ─── Back from changing my email ───
  // The new email shows by itself (it comes from the session). When I come back to this page
  // and it's different from the last one I saw here, say so.
  const seenEmail = useRef(email);
  useFocusEffect(
    useCallback(() => {
      if (email && seenEmail.current && email !== seenEmail.current) toast.show(editCopy.emailChanged(email));
      seenEmail.current = email;
    }, [email, toast])
  );

  // ─── Opening and closing ───
  const fade = useScreenFade();

  const closing = useRef(false);
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    saveName();
    fade.fadeOut(() => (router.canGoBack() ? router.back() : router.replace('/settings')));
  }, [router, saveName, fade]);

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


  // Seven swatches across, as big as fit (48 at most).
  const swatch = Math.min(48, Math.floor((width - SCREEN_PADDING * 2 - 4 - SWATCH_GAP * 6) / 7));

  return (
    <View style={styles.screen}>
      <Animated.View pointerEvents="none" style={[styles.backdrop, fade.backdropStyle]} />

      <Animated.View style={[styles.fill, fade.contentStyle]}>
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
              disabled={photoBusy}
              accessibilityRole="button"
              accessibilityLabel={photoBusy ? 'Uploading your photo' : 'Change your avatar'}
              accessibilityState={{ busy: photoBusy }}
            >
              <ProfileAvatar name={shownName} color={me.color} emoji={me.emoji} photo={shownPhoto} />
              <View style={styles.badge}>
                {photoBusy ? (
                  <ActivityIndicator size="small" color={colors.card} />
                ) : (
                  <Camera size={20} color={colors.card} strokeWidth={2.2} />
                )}
              </View>
            </PressableScale>
          </Animated.View>

          <Animated.View entering={enter(120)} style={styles.section}>
            <Text style={styles.sectionLabel}>how your roommates see you</Text>
            <RoommateRow
              person={{ id: userId, name: shownName, color: me.color, emoji: me.emoji, photo: shownPhoto }}
              view={myView}
            />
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
              <PressableScale
                onPress={() => {
                  saveName(); // a name still waiting to save goes first
                  router.push('/change-email');
                }}
                hitSlop={8}
                style={styles.changeButton}
                accessibilityRole="button"
                accessibilityLabel="Change your email"
              >
                <Text style={styles.changeText}>Change</Text>
              </PressableScale>
            </View>
          </Animated.View>

          <Animated.View entering={enter(240)} style={styles.section}>
            <Text style={styles.sectionLabel}>your colour</Text>
            <ColourSwatches options={allAvatarColors} value={me.color} onChange={pickColour} size={swatch} />
          </Animated.View>

          <Animated.View entering={enter(300)} style={styles.section}>
            <Text style={styles.sectionLabel}>{calendarCopy.profileLabel}</Text>
            <CalendarRow
              userId={userId}
              onOpen={() => {
                saveName(); // a name still waiting to save goes first
                router.push('/calendar');
              }}
            />
          </Animated.View>

          <Animated.View entering={enter(360)} style={[styles.section, styles.accountSection]}>
            <Text style={styles.sectionLabel}>account</Text>
            <DeleteAccountRow userId={userId} />
          </Animated.View>
        </ScrollView>
      </Animated.View>

      {picking && (
        <View style={StyleSheet.absoluteFill}>
          <AvatarSheet
            ref={avatarSheet}
            person={{ name: shownName, color: me.color, emoji: me.emoji, photo: shownPhoto }}
            onPick={pickEmoji}
            onPhoto={choosePhoto}
            onClosed={() => setPicking(false)}
          />
        </View>
      )}

      <Toast toast={toast.current} bottom={insets.bottom + space.lg} />
    </View>
  );
}

// The row into "your calendar.", with how many calendars are shared.
function CalendarRow({ userId, onOpen }: { userId: string; onOpen: () => void }) {
  const shared = useSharedCalendarCount(userId);
  return (
    <Group>
      <Row title={calendarCopy.rowTitle} subtitle={calendarCopy.rowSubtitle} value={settingsRowValue(shared)} onPress={onOpen} />
    </Group>
  );
}

// How many of my calendars are shared (null until known). Checks again each time this page
// comes back into view (after the calendar page, say).
function useSharedCalendarCount(userId: string): number | null {
  const [count, setCount] = useState<number | null>(null);
  useFocusEffect(
    useCallback(() => {
      let current = true;
      void loadSources(userId).then((sources) => {
        if (current && sources) setCount(sources.filter((s) => s.mode !== 'off').length);
      });
      return () => {
        current = false;
      };
    }, [userId])
  );
  return count;
}

// "Delete account", hold to confirm. Worked → signed out, and the page goes away by itself.
function DeleteAccountRow({ userId }: { userId: string }) {
  const { suite, members } = useSuite();
  const remove = async () => {
    const result = await deleteMyAccount();
    if (!result.ok) return deleteCopy.problems[result.reason];
  };
  return (
    <HoldToConfirmRow
      danger
      title={deleteCopy.title}
      hint={deleteCopy.hint}
      subtitle={deleteCopy.subtitle}
      screenReaderTitle={deleteCopy.screenReaderTitle}
      screenReaderConfirmTitle={deleteCopy.confirmTitle}
      busyTitle={deleteCopy.busyTitle}
      warning={() => deleteWarning(members, userId, suite.name)}
      onConfirm={remove}
    />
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
  accountSection: {
    marginTop: space.xl, // set apart from the rest, like the design: it's the one you can't undo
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
  changeButton: {
    minHeight: 44,
    justifyContent: 'center',
  },
  changeText: {
    fontFamily: fonts.semiBold,
    fontSize: 16,
    color: colors.textMuted,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.hairline,
    marginLeft: space.lg,
  },
});
