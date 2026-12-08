// Settings:
//   - Profile: your avatar and name; opens Settings → Profile ("you.", src/app/profile.tsx).
//   - Account: who you're signed in as, and "Sign out" (tap twice: ConfirmRow), so a stray
//     tap doesn't cost you a new email code.
//   - Suite: "Hold to leave" (press and hold ~3 s: HoldToConfirmRow), so leaving is never an accident.
//     Neither navigates anywhere itself: the tabs notice you're signed out (→ Welcome) or
//     in no suite (→ Find your suite) and go there (src/app/(tabs)/_layout.tsx).
//   - For development: shortcuts that are handy while building the app, including
//     "Pretend I'm offline" (only shown in development: never in a release build).

import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ChevronRight, DoorOpen, LogOut, RotateCcw, WifiOff } from 'lucide-react-native';

import { ConfirmRow } from '../../components/ConfirmRow';
import { HoldToConfirmRow } from '../../components/HoldToConfirmRow';
import { PressableScale } from '../../components/PressableScale';
import { Toggle } from '../../components/Toggle';
import { setFakeOffline, useFakeOffline } from '../../lib/devNetwork';
import { leaveCopy, leaveWarning } from '../../lib/suiteCopy';
import { useMyProfile } from '../../state/MyStatus';
import { useSession } from '../../state/Session';
import { useSuite } from '../../state/Suite';
import { avatarColors, colors, fonts, motion, radius, shadow, space, touchTarget, type } from '../../theme';

const enter = (delay: number) => FadeInDown.duration(motion.slow).delay(delay);

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.xxl }]}>
      <Animated.View entering={enter(0)}>
        <Text style={type.title}>settings.</Text>
      </Animated.View>

      <Animated.View entering={enter(60)}>
        <ProfileRow onPress={() => router.push('/profile')} />
      </Animated.View>

      <Animated.View entering={enter(120)} style={styles.section}>
        <Text style={styles.sectionLabel}>Account</Text>
        <SignOutRow />
      </Animated.View>

      <Animated.View entering={enter(180)} style={styles.section}>
        <Text style={styles.sectionLabel}>Suite</Text>
        <LeaveSuiteRow />
      </Animated.View>

      <Animated.View entering={enter(240)} style={styles.section}>
        <Text style={styles.sectionLabel}>For development</Text>
        <PressableScale
          style={[styles.card, styles.row]}
          // Replace (not push): onboarding takes over the whole app, like it will for a new user.
          onPress={() => router.replace('/onboarding')}
          accessibilityRole="button"
          accessibilityLabel="Restart onboarding"
        >
          <View style={styles.rowIcon}>
            <RotateCcw size={20} color={colors.text} strokeWidth={2.2} />
          </View>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>Restart onboarding</Text>
            <Text style={styles.rowSubtitle}>See the welcome screens again</Text>
          </View>
          <ChevronRight size={20} color={colors.textMuted} strokeWidth={2.2} />
        </PressableScale>
        {/* __DEV__ is false in a real release build, so this row never ships. */}
        {__DEV__ && <FakeOfflineRow />}
      </Animated.View>
    </View>
  );
}

// Me, as roommates see me: tap to change name and colour.
function ProfileRow({ onPress }: { onPress: () => void }) {
  const { me } = useMyProfile();
  const avatar = avatarColors[me.color];
  return (
    <PressableScale
      style={[styles.card, styles.row]}
      scaleTo={0.97}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Profile, ${me.name}`}
    >
      <View style={[styles.rowIcon, { backgroundColor: avatar.bg }]}>
        <Text style={[styles.initial, { color: avatar.text }]}>{Array.from(me.name)[0]?.toUpperCase() ?? '?'}</Text>
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {me.name}
        </Text>
        <Text style={styles.rowSubtitle}>Profile · name, colour, email</Text>
      </View>
      <ChevronRight size={20} color={colors.textMuted} strokeWidth={2.2} />
    </PressableScale>
  );
}

function SignOutRow() {
  const { email, signOut } = useSession();
  return (
    <ConfirmRow
      icon={LogOut}
      title="Sign out"
      confirmTitle="Tap again to sign out"
      busyTitle="Signing out…"
      subtitle={`Signed in as ${email ?? 'you'}`}
      warning={() => "You'll need a new code to get back in."}
      onConfirm={signOut} // the tabs then swap themselves for Welcome
    />
  );
}

// Makes every Supabase request fail like there's no signal (src/lib/devNetwork.ts),
// so the error states can be tried on purpose. Turns itself off on reload.
function FakeOfflineRow() {
  const offline = useFakeOffline();
  return (
    <View style={[styles.card, styles.row]}>
      <View style={styles.rowIcon}>
        <WifiOff size={20} color={colors.text} strokeWidth={2.2} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{"Pretend I'm offline"}</Text>
        <Text style={styles.rowSubtitle}>
          {offline ? 'Every request fails. Reload to reset.' : 'Make every request fail'}
        </Text>
      </View>
      <Toggle value={offline} onChange={setFakeOffline} label="Pretend I'm offline" />
    </View>
  );
}

// The warning depends on who's left (see leaveWarning in src/lib/suiteCopy.ts).
function LeaveSuiteRow() {
  const { userId } = useSession();
  const { suite, members, leaveSuite } = useSuite();

  const leave = async () => {
    const result = await leaveSuite(); // worked → the tabs swap themselves for Find your suite
    if (!result.ok) return leaveCopy.problems[result.reason];
  };

  return (
    <HoldToConfirmRow
      icon={DoorOpen}
      title={leaveCopy.title}
      screenReaderTitle={leaveCopy.screenReaderTitle}
      screenReaderConfirmTitle={leaveCopy.confirmTitle}
      busyTitle={leaveCopy.busyTitle}
      subtitle={leaveCopy.subtitle(suite.name)}
      warning={() => leaveWarning(members, userId, suite.name)}
      onConfirm={leave}
    />
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: space.xl,
    gap: space.xl,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: space.xl,
    ...shadow.card,
  },
  section: {
    gap: space.sm,
  },
  sectionLabel: {
    ...type.label,
    marginLeft: space.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
  },
  rowIcon: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.pill,
    backgroundColor: colors.subtleFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  rowSubtitle: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textMuted,
  },
});
